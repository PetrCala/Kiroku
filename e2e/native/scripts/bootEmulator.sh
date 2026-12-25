#!/bin/bash
#
# Creates and boots an Android emulator on a GitHub runner, and leaves it running.
#
#   bootEmulator.sh <API level> <device profile>
#
# Not reactivecircus/android-emulator-runner: it presses a key the moment the system says it has
# booted, and on API 24 that call never came back. Here every wait has an end, and a boot that hangs
# is tried once more.

set -euo pipefail

readonly API_LEVEL="$1"
readonly PROFILE="$2"
readonly IMAGE="system-images;android-$API_LEVEL;google_apis;x86_64"
readonly TOOLS="$ANDROID_HOME/cmdline-tools/latest/bin"
readonly EMULATOR_LOG="${RUNNER_TEMP:-/tmp}/emulator.log"
readonly BOOT_SECONDS=240
# The runner image doesn't have adb on its PATH.
export PATH="$ANDROID_HOME/platform-tools:$PATH"
# Said out loud, because the tools don't agree on a default on the runners.
export ANDROID_AVD_HOME="$HOME/.android/avd"

function boot {
    "$ANDROID_HOME/emulator/emulator" -avd test -port 5554 \
        -no-window -gpu swiftshader_indirect -no-snapshot -noaudio -no-boot-anim \
        -camera-back none > "$EMULATOR_LOG" 2>&1 &

    local emulator=$! end=$((SECONDS + BOOT_SECONDS))
    while ((SECONDS < end)); do
        if ! kill -0 "$emulator" 2> /dev/null; then
            echo "The emulator stopped."
            return 1
        fi
        if [[ "$(timeout 10 adb -s emulator-5554 shell getprop sys.boot_completed 2> /dev/null | tr -d '\r')" == '1' ]] &&
            timeout 10 adb -s emulator-5554 shell pm path android > /dev/null 2>&1 &&
            timeout 10 adb -s emulator-5554 shell input keyevent 82 > /dev/null 2>&1; then
            return 0
        fi
        sleep 3
    done
    return 1
}

# The gesture bar takes its colour from what is behind it, and reading that crashes the graphics of the
# newer images on a machine without a GPU, every half minute, with the whole system. The bar with three
# buttons doesn't do that. The first crash can come before this runs, so it waits for the system again.
function use_navigation_buttons {
    local overlay=com.android.internal.systemui.navbar.threebutton end=$((SECONDS + 90))
    while ((SECONDS < end)); do
        timeout 10 adb -s emulator-5554 shell cmd overlay enable-exclusive --category "$overlay" > /dev/null 2>&1 || true
        sleep 15
        if timeout 10 adb -s emulator-5554 shell cmd overlay list 2> /dev/null | grep -qF "[x] $overlay" &&
            timeout 10 adb -s emulator-5554 shell pm path android > /dev/null 2>&1; then
            return 0
        fi
    done
    echo "::warning::Could not switch to navigation buttons, so the system may restart during the run."
}

echo "::group::Install $IMAGE"
# `yes` ends with a broken pipe, which isn't a failure.
(yes 2> /dev/null || true) | "$TOOLS/sdkmanager" --licenses > /dev/null
"$TOOLS/sdkmanager" --install "$IMAGE" emulator platform-tools > /dev/null
mkdir -p "$ANDROID_AVD_HOME"
echo no | "$TOOLS/avdmanager" --silent create avd --force --name test --package "$IMAGE" --device "$PROFILE"
cat >> "$ANDROID_AVD_HOME/test.avd/config.ini" << CONFIG
hw.cpu.ncore=4
hw.ramSize=4096M
hw.keyboard=no
disk.dataPartition.size=6000M
CONFIG
echo "::endgroup::"

if ! boot; then
    echo "::warning::The emulator didn't boot, trying once more."
    adb devices
    tail -20 "$EMULATOR_LOG"
    pkill -9 -f qemu-system || true
    adb kill-server || true
    sleep 5
    if ! boot; then
        tail -40 "$EMULATOR_LOG"
        echo "::error::The emulator didn't boot."
        exit 1
    fi
fi
case "$API_LEVEL" in
    36.* | 37*) use_navigation_buttons ;;
esac
echo "Booted in ${SECONDS}s."
if [[ -n "${GITHUB_PATH:-}" ]]; then
    echo "$ANDROID_HOME/platform-tools" >> "$GITHUB_PATH"
fi
