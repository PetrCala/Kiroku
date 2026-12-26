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
# The slowest flow takes about four minutes.
readonly FLOW_TIME_LIMIT=480
# Longer than MAESTRO_DRIVER_STARTUP_TIMEOUT.
readonly CONNECT_TIME_LIMIT=200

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

# The texts and ids on the screen, one per line. Only the ids for a private flow: GitHub masks the
# email address in the log, but only when the app shows it exactly as the secret has it.
function print_screen {
    local keys='text|accessibilityText|resource-id|hintText'
    if is_private "$1"; then
        keys='resource-id'
    fi
    maestro hierarchy 2> /dev/null |
        grep -E "\"($keys)\" : \"[^\"]+\"" | grep -v 'com.android.systemui' |
        sed 's/^ *//; s/,$//' | awk '!seen[$0]++' | head -120
}

# For lines of the app's own log, which can hold a request with its token. Takes out quoted text,
# anything after a brace, email addresses, and long words with a digit in them (tokens and ids).
function redact {
    # A native stack trace holds only function names, which look like tokens to the last rule.
    perl -pe 'next if /#\d\d pc [0-9a-f]+/; s/\{.*$/{.../; s/"[^"\n]*("|$)/"..."/g; s/\S+@\S+/.../g; s/[\w-]{20,}/$& =~ m{\d} ? "..." : $&/ge'
}

# screenrecord stops after three minutes on most versions, so a flow is recorded in parts.
function record {
    local name="$1" part=1
    # The recorder ends at once when it can't record, such as with the screen off.
    while [[ ! -e "$PRIVATE_DIR/stop-recording" ]] && ((part <= 8)); do
        adb shell screenrecord --time-limit 170 --bit-rate 2000000 "/sdcard/rec-$name-$part.mp4" > /dev/null 2>&1
        part=$((part + 1))
        sleep 0.5
    done
}

RECORDER=''
function start_recording {
    rm -f "$PRIVATE_DIR/stop-recording"
    record "$1" &
    RECORDER=$!
}

function stop_recording {
    local name="$1"
    [[ -z "$RECORDER" ]] && return
    touch "$PRIVATE_DIR/stop-recording"
    # An interrupt makes screenrecord finish the file. Killed outright, it leaves one that won't play.
    adb shell 'kill -2 $(pidof screenrecord)' > /dev/null 2>&1
    wait "$RECORDER" 2> /dev/null
    RECORDER=''
    sleep 1
    mkdir -p "$OUT_DIR/$name"
    for file in $(adb shell "ls /sdcard/rec-$name-*.mp4" 2> /dev/null | tr -d '\r'); do
        adb pull "$file" "$OUT_DIR/$name/" > /dev/null 2>&1
        adb shell rm -f "$file"
    done
}

# Prints what went wrong in the app since line $1 of the log: crashes, ANRs and JavaScript errors.
# Exit code 1 means a crash or an ANR, and 2 that there is no log to tell from.
function check_log {
    local from="$1" new="$PRIVATE_DIR/new.txt" bad=0
    tail -n "+$from" "$LOGCAT" > "$new"

    if ! grep -aqE '^[0-9]{2}-[0-9]{2} [0-9:]{8}' "$new"; then
        echo "::error::The device's log has nothing from this flow, so a crash could have been missed."
        return 2
    fi

    if grep -aE "am_crash.*$MAESTRO_APP_ID|am_anr.*$MAESTRO_APP_ID|>>> $MAESTRO_APP_ID" "$new" > /dev/null; then
        bad=1
        echo "--- Crash or ANR ---"
        {
            grep -aE "am_crash.*$MAESTRO_APP_ID|am_anr.*$MAESTRO_APP_ID|>>> $MAESTRO_APP_ID" "$new" | cut -c1-600
            grep -aE ' (E|F) (AndroidRuntime|DEBUG|libc) *:' "$new" | cut -c32- | head -80
            grep -a -A 12 "ANR in $MAESTRO_APP_ID" "$new" | cut -c32-300 | head -40
        } | redact
    fi

    local errors
    errors="$(grep -aE ' (E|W) ReactNativeJS' "$new" | sed -E 's/^.*ReactNativeJS *: *//' | grep -vE "'Timing:|Billing is not available" | redact | cut -c1-200 | sort | uniq -c | sort -rn | head -30)"
    if [[ -n "$errors" ]]; then
        echo "--- JavaScript errors and warnings ---"
        echo "$errors"
    fi
    # The React Native patches of Kiroku#2170 skip an update for a missing view and log it here.
    grep -aE 'MissingViewState|ReactNoCrashSoftException' "$new" | cut -c32-260 | redact | sort | uniq -c | head -10
    return "$bad"
}

# A flow that stopped halfway can leave the device offline, asleep or on its side.
function reset_device {
    adb shell input keyevent KEYCODE_WAKEUP
    # On Android 7 the dialog after a crash stays up and covers the next flow too.
    adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS > /dev/null
    if ((API_LEVEL >= 28)); then
        adb shell cmd connectivity airplane-mode disable
    elif [[ "$(adb shell settings get global airplane_mode_on | tr -d '\r')" == '1' ]]; then
        adb shell settings put global airplane_mode_on 0
        adb shell su root am broadcast -a android.intent.action.AIRPLANE_MODE --ez state false > /dev/null
    fi
    adb shell settings put system accelerometer_rotation 0
    adb shell settings put system user_rotation 0
}

# On Android 7 Maestro's airplane mode turns the switch, but the emulator stays connected. Cut the
# connection by hand for as long as the switch is on.
function follow_airplane_mode {
    local before='0' now
    while true; do
        now="$(adb shell settings get global airplane_mode_on < /dev/null | tr -d '\r')"
        if [[ "$now" =~ ^[01]$ && "$now" != "$before" ]]; then
            adb shell svc wifi "$([[ "$now" == '1' ]] && echo disable || echo enable)" < /dev/null
            adb shell svc data "$([[ "$now" == '1' ]] && echo disable || echo enable)" < /dev/null
            before="$now"
        fi
        sleep 1
    done
}

# Copies the device's log to $LOGCAT for as long as the script runs. The reader stops by itself when it
# falls behind, which happens on Android 7, and then goes on from the last line it got.
function follow_log {
    local from=() last
    # One -b for each buffer: Android 7 doesn't take a list.
    while true; do
        adb logcat -b main -b system -b crash -b events -v threadtime "${from[@]}" >> "$LOGCAT" 2>&1
        last="$(tail -n 200 "$LOGCAT" | grep -aoE '^[0-9]{2}-[0-9]{2} [0-9:]{8}\.[0-9]{3}' | tail -1)"
        from=(-T "${last:-1}")
        sleep 0.5
    done
}

# Closes the app and waits until it is off the screen. The screen a private flow ended on would open
# the next flow's video otherwise: Android 16 takes about a second to fade out an app that was closed.
function close_app {
    adb shell am force-stop "$MAESTRO_APP_ID"
    for _ in {1..10}; do
        adb shell dumpsys window windows | grep -q "$MAESTRO_APP_ID" || break
        sleep 0.5
    done
    sleep 3
}

# Runs one flow with a time limit. On Android 7 Maestro sometimes hangs while it installs its helper
# on the device, or gives up right after. The app isn't started until the first step of a flow, so a
# flow that got nowhere is started again. Once a step has run, a hang or an error can be the app's
# fault and counts as a failure. A crash in any attempt still counts: run_flow reads the whole log.
function run_maestro {
    local name="$1" output="$PRIVATE_DIR/$1.maestro.txt" attempt code watcher
    for attempt in 1 2 3; do
        : > "$output"
        (
            sleep "$CONNECT_TIME_LIMIT"
            grep -q '^Running on' "$output" || pkill -f 'maestro.cli.AppKt'
        ) > /dev/null 2>&1 &
        watcher="$!"
        timeout --kill-after=20 "$FLOW_TIME_LIMIT" maestro test --test-output-dir "$PRIVATE_DIR/$name" "$FLOWS_DIR/$name.yaml" 2>&1 | tee "$output"
        code="${PIPESTATUS[0]}"
        kill "$watcher" 2> /dev/null

        if [[ "$code" == 0 ]]; then
            return 0
        fi
        # 124 when the time ran out, 137 when it also had to be killed.
        if [[ "$code" == 124 || "$code" == 137 ]] && grep -q '^Running on' "$output"; then
            echo "::error::$name didn't finish in $FLOW_TIME_LIMIT seconds."
            return 1
        fi
        if grep -qE '(COMPLETED|FAILED)' "$output"; then
            return 1
        fi
        echo "::warning::Maestro stopped before the first step ($name, attempt $attempt of 3, exit $code)."
        pkill -9 -f 'maestro.cli.AppKt'
        timeout 40 adb forward --remove-all
        sleep 10
    done
    echo "::error::Maestro never got to the first step, so $name didn't run."
    return 1
}

function run_flow {
    local name="$1" from started status='passed' crash='no' seconds
    from="$(($(wc -l < "$LOGCAT") + 1))"
    started="$(date +%s)"
    echo "::group::$name"

    reset_device
    close_app
    if ! is_private "$name"; then
        start_recording "$name"
    fi

    if ! run_maestro "$name"; then
        status='failed'
        if ! is_private "$name"; then
            mkdir -p "$OUT_DIR/$name"
            adb exec-out screencap -p > "$OUT_DIR/$name/failed.png"
        fi
        echo "--- On the screen when it failed ---"
        print_screen "$name"
    fi

    if ! is_private "$name"; then
        stop_recording "$name"
        mkdir -p "$OUT_DIR/$name"
        find "$PRIVATE_DIR/$name" -path '*takeScreenshot*' -name '*.png' -exec cp {} "$OUT_DIR/$name/" \;
    fi

    # A flow in which the system has to kill the app says so with "# starts: 2" in its first line.
    # Android 7 keeps the app running there, so it isn't checked.
    local expected starts
    expected="$(head -1 "$FLOWS_DIR/$name.yaml" | sed -nE 's/^# starts: ([0-9]+)$/\1/p')"
    starts="$(tail -n "+$from" "$LOGCAT" | grep -acE "am_proc_start.*[,:]$MAESTRO_APP_ID,")"
    if [[ -n "$expected" ]] && ((API_LEVEL >= 28 && starts < expected)); then
        status='failed'
        echo "::error::The app was started $starts times and not $expected, so the system never killed it."
    fi

    check_log "$from" || crash="$([[ $? == 2 ]] && echo unknown || echo yes)"
    echo "::endgroup::"

    seconds=$(($(date +%s) - started))
    printf '%s\t%s\t%s\t%s\n' "$name" "$status" "$crash" "$seconds" >> "$RESULTS"
    echo "$name: $status, crash or ANR: $crash, ${seconds}s"
}

for name in "${ONLY_FLOWS[@]}"; do
    if [[ ! -e "$FLOWS_DIR/$name.yaml" ]]; then
        echo "::error::There is no flow $name."
        exit 1
    fi
done

# --- The device ---------------------------------------------------------------

echo "Android $(adb shell getprop ro.build.version.release | tr -d '\r') (API $API_LEVEL), $(adb shell wm size | tr -d '\r'), $(adb shell wm density | tr -d '\r')"

# An emulator in a bad state can leave a command hanging for good.
function setup {
    timeout 40 adb "$@" > /dev/null 2>&1 || echo "Didn't work: adb $*"
}
# Don't show the last typed character of a password.
setup shell settings put system show_password 0
# Show the on-screen keyboard even if the emulator counts as having a real one.
setup shell settings put secure show_ime_with_hard_keyboard 1
# No lock screen, and no going to sleep: a test that wakes the device then lands in the app again.
if ((API_LEVEL >= 26)); then
    setup shell locksettings set-disabled true
fi
setup shell svc power stayon true
# The emulator is slow enough for the launcher to stop responding, and its dialog covers the app.
# The app's own crashes and ANRs are read from the log.
setup shell settings put global hide_error_dialogs 1
: > "$LOGCAT"
setup logcat -G 16M
setup logcat -c
follow_log &
FOLLOWERS=("$!")
if ((API_LEVEL < 28)); then
    follow_airplane_mode &
    FOLLOWERS+=("$!")
fi
trap 'kill "${FOLLOWERS[@]}" 2> /dev/null; pkill -f "adb logcat" 2> /dev/null' EXIT

: > "$RESULTS"
echo "Installing the app at $(date +%T)."
# An install fails with a broken pipe if the system restarts in the middle.
for attempt in 1 2 3 4; do
    if ((attempt % 2)); then
        timeout 180 adb install -r "$APK" && break
    else
        timeout 180 adb install -r --no-streaming "$APK" && break
    fi
    echo "system_server was started $(adb shell getprop sys.system_server.start_count | tr -d '\r') times."
    grep -E ' (E|F|W) (AndroidRuntime|DEBUG|PackageManager|PackageInstaller|PackageInstallerSession|installd|system_server|System|Watchdog) *:|am_crash|am_proc_died.*system' "$LOGCAT" | cut -c32-330 | redact | tail -60
    if [[ "$attempt" == 4 ]]; then
        echo "::error::The APK doesn't install on API $API_LEVEL."
        exit 1
    fi
    sleep 10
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

if grep -qE $'\t(failed|yes|unknown)\t' "$RESULTS"; then
    exit 1
fi
