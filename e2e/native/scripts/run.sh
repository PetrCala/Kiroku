#!/bin/bash
#
# Drives an installed Android test build through the flows in e2e/native/flows on the one emulator
# that is running, and watches for crashes and ANRs. Started by androidEmulatorTests.yml.
#
#   run.sh <app.apk> <output dir> [flow name ...]
#
# Needs MAESTRO_E2E_EMAIL and MAESTRO_E2E_PASSWORD (a dev test account) and Maestro on the PATH.
#
# The output directory is uploaded from a public repository, so it only gets pictures and videos of
# the screens, and never those of a flow marked `private`, where an email address is on the screen.
# Maestro writes everything it types to its own logs, passwords too, and logcat can hold tokens.
# Both stay in PRIVATE_DIR, which must never be uploaded.

set -uo pipefail

readonly APK="$1"
readonly OUT_DIR="$2"
shift 2
readonly ONLY_FLOWS=("$@")

FLOWS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../flows" && pwd)"
readonly FLOWS_DIR
readonly PRIVATE_DIR="${PRIVATE_DIR:-${RUNNER_TEMP:-/tmp}/android-private}"
readonly LOGCAT="$PRIVATE_DIR/logcat.txt"
readonly RESULTS="$OUT_DIR/results.tsv"

export MAESTRO_APP_ID="${MAESTRO_APP_ID:-com.alcohol_tracker.adhoc}"
export MAESTRO_CLI_NO_ANALYTICS=1
export MAESTRO_DISABLE_UPDATE_CHECK=true
export MAESTRO_DRIVER_STARTUP_TIMEOUT=180000

API_LEVEL="$(adb shell getprop ro.build.version.sdk | tr -d '\r')"
readonly API_LEVEL

mkdir -p "$OUT_DIR" "$PRIVATE_DIR"

# --- Helpers ------------------------------------------------------------------

function is_private {
    grep -q '^# private' "$FLOWS_DIR/$1.yaml"
}

# The texts and ids on the screen, one per line. GitHub masks the account's secrets in the log.
function print_screen {
    maestro hierarchy 2> /dev/null |
        grep -E '"(text|accessibilityText|resource-id|hintText)" : "[^"]+"' | grep -v 'com.android.systemui' |
        sed 's/^ *//; s/,$//' | awk '!seen[$0]++' | head -120
}

# screenrecord stops after three minutes on most versions, so a flow is recorded in parts.
function record {
    local name="$1" part=1
    trap 'exit 0' TERM
    while true; do
        adb shell screenrecord --time-limit 170 --bit-rate 2000000 "/sdcard/rec-$name-$part.mp4" > /dev/null 2>&1
        part=$((part + 1))
        sleep 0.5
    done
}

RECORDER=''
function start_recording {
    record "$1" &
    RECORDER=$!
}

function stop_recording {
    local name="$1"
    [[ -z "$RECORDER" ]] && return
    kill "$RECORDER" 2> /dev/null
    wait "$RECORDER" 2> /dev/null
    RECORDER=''
    # An interrupt makes screenrecord finish the file. Killed outright, it leaves one that won't play.
    adb shell 'kill -2 $(pidof screenrecord)' > /dev/null 2>&1
    sleep 2
    mkdir -p "$OUT_DIR/$name"
    for file in $(adb shell "ls /sdcard/rec-$name-*.mp4" 2> /dev/null | tr -d '\r'); do
        adb pull "$file" "$OUT_DIR/$name/" > /dev/null 2>&1
        adb shell rm -f "$file"
    done
}

# Prints what went wrong in the app since line $1 of the log: crashes, ANRs and JavaScript errors.
# Exit code 1 means a crash or an ANR. Log lines can carry a request with its token after the
# message, so only the part before the first brace is printed.
function check_log {
    local from="$1" new="$PRIVATE_DIR/new.txt" bad=0
    tail -n "+$from" "$LOGCAT" > "$new"

    if grep -E "am_crash.*$MAESTRO_APP_ID|am_anr.*$MAESTRO_APP_ID|>>> $MAESTRO_APP_ID" "$new" > /dev/null; then
        bad=1
        echo "--- Crash or ANR ---"
        grep -E "am_crash.*$MAESTRO_APP_ID|am_anr.*$MAESTRO_APP_ID|>>> $MAESTRO_APP_ID" "$new" | cut -c1-600
        grep -E ' (E|F) (AndroidRuntime|DEBUG|libc) *:' "$new" | cut -c32- | head -80
        grep -A 12 "ANR in $MAESTRO_APP_ID" "$new" | cut -c32-300 | head -40
    fi

    local errors
    errors="$(grep -E ' (E|W) ReactNativeJS' "$new" | sed -E 's/^.*ReactNativeJS *: *//; s/[{].*$//' | cut -c1-200 | sort | uniq -c | sort -rn | head -15)"
    if [[ -n "$errors" ]]; then
        echo "--- JavaScript errors and warnings ---"
        echo "$errors"
    fi
    # The React Native patches of Kiroku#2170 skip an update for a missing view and log it here.
    grep -E 'MissingViewState|ReactNoCrashSoftException' "$new" | cut -c32-260 | sort | uniq -c | head -10
    return "$bad"
}

function run_flow {
    local name="$1" from started status='passed' crash='no' seconds
    from="$(($(wc -l < "$LOGCAT") + 1))"
    started="$(date +%s)"
    echo "::group::$name"

    if ! is_private "$name"; then
        start_recording "$name"
    fi

    if ! maestro test --test-output-dir "$PRIVATE_DIR/$name" "$FLOWS_DIR/$name.yaml"; then
        status='failed'
        if ! is_private "$name"; then
            mkdir -p "$OUT_DIR/$name"
            adb exec-out screencap -p > "$OUT_DIR/$name/failed.png"
        fi
        echo "--- On the screen when it failed ---"
        print_screen
    fi

    if ! is_private "$name"; then
        stop_recording "$name"
        mkdir -p "$OUT_DIR/$name"
        find "$PRIVATE_DIR/$name" -path '*takeScreenshot*' -name '*.png' -exec cp {} "$OUT_DIR/$name/" \;
    fi

    if ! check_log "$from"; then
        crash='yes'
    fi
    echo "::endgroup::"

    seconds=$(($(date +%s) - started))
    printf '%s\t%s\t%s\t%s\n' "$name" "$status" "$crash" "$seconds" >> "$RESULTS"
    echo "$name: $status, crash or ANR: $crash, ${seconds}s"
}

# --- The device ---------------------------------------------------------------

echo "Android $(adb shell getprop ro.build.version.release | tr -d '\r') (API $API_LEVEL), $(adb shell wm size | tr -d '\r'), $(adb shell wm density | tr -d '\r')"

# Don't show the last typed character of a password.
adb shell settings put system show_password 0
# Show the on-screen keyboard even if the emulator counts as having a real one.
adb shell settings put secure show_ime_with_hard_keyboard 1
# The emulator is slow enough for the launcher to stop responding, and its dialog covers the app.
# The app's own crashes and ANRs are read from the log.
adb shell settings put global hide_error_dialogs 1
adb logcat -G 16M
adb logcat -c
adb logcat -b main,system,crash,events -v threadtime > "$LOGCAT" 2>&1 &
LOGCAT_PID=$!
trap 'kill "$LOGCAT_PID" 2> /dev/null' EXIT

: > "$RESULTS"
# On API 37 the system's package service starts over shortly after the boot, and an install that
# runs into that fails with a broken pipe.
for attempt in 1 2 3 4; do
    if timeout 180 adb install -r "$APK"; then
        break
    fi
    if [[ "$attempt" == 4 ]]; then
        echo "::error::The APK doesn't install on API $API_LEVEL."
        exit 1
    fi
    sleep 15
done

# --- The flows ----------------------------------------------------------------

run_flow sign-in
if ! grep -q $'^sign-in\tpassed' "$RESULTS"; then
    echo "::error::Signing in failed, so nothing else could run."
    exit 1
fi

for file in "$FLOWS_DIR"/[0-9]*.yaml; do
    name="$(basename "$file" .yaml)"
    if [[ ${#ONLY_FLOWS[@]} -gt 0 ]] && [[ ! " ${ONLY_FLOWS[*]} " == *" $name "* ]]; then
        continue
    fi
    run_flow "$name"
done

run_flow sign-out

# --- The result ---------------------------------------------------------------

if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
    {
        echo "### Android API $API_LEVEL, ${DEVICE_NAME:-emulator}"
        echo
        echo '| Flow | Result | Crash or ANR | Seconds |'
        echo '| --- | --- | --- | --- |'
        awk -F'\t' '{printf "| %s | %s | %s | %s |\n", $1, $2, $3, $4}' "$RESULTS"
        echo
    } >> "$GITHUB_STEP_SUMMARY"
fi

if grep -qE $'\t(failed|yes)\t' "$RESULTS"; then
    exit 1
fi
