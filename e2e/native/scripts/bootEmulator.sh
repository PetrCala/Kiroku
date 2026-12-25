#!/bin/bash
#
# Creates and boots an Android emulator on a GitHub runner, and leaves it running.
#
#   bootEmulator.sh <API level> <device profile> [buttons]
#
# `buttons` switches from the gesture bar to the three navigation buttons, whose bar is twice as high.
#
# Every wait has an end, and a boot that hangs is tried once more.

set -euo pipefail

readonly API_LEVEL="$1"
readonly PROFILE="$2"
readonly NAVIGATION="${3:-default}"
readonly IMAGE="system-images;android-$API_LEVEL;google_apis;x86_64"
readonly TOOLS="$ANDROID_HOME/cmdline-tools/latest/bin"
readonly EMULATOR_LOG="${RUNNER_TEMP:-/tmp}/emulator.log"
readonly BOOT_SECONDS=240
# The runner image doesn't have adb on its PATH.
export PATH="$ANDROID_HOME/platform-tools:$PATH"
# With 4 GB, Android 7 hangs somewhere between the boot and the first commands.
if [[ "$API_LEVEL" == '24' ]]; then
    readonly MEMORY=2048M
else
    readonly MEMORY=4096M
fi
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

# The bar's place on the screen, such as [0,2274][1080,2400].
function navigation_bar_frame {
    timeout 20 adb -s emulator-5554 shell dumpsys window displays 2> /dev/null |
        grep -oE 'type=navigationBars frame=\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]' | head -1 | sed 's/.*frame=//' || true
}

# The system's own interface has to start again after the switch. Until then the buttons sit in a bar
# that is still as low as the gesture bar, and the app gets the wrong height too.
function use_navigation_buttons {
    local overlay=com.android.internal.systemui.navbar.threebutton end=$((SECONDS + 120))
    local density frame top bottom
    density="$(timeout 10 adb -s emulator-5554 shell wm density | tr -dc '0-9')"
    while ((SECONDS < end)); do
        timeout 10 adb -s emulator-5554 shell cmd overlay enable-exclusive --category "$overlay" > /dev/null 2>&1 || true
        sleep 5
        timeout 10 adb -s emulator-5554 shell su root pkill -f com.android.systemui > /dev/null 2>&1 || true
        sleep 15
        frame="$(navigation_bar_frame)"
        echo "The navigation bar is at ${frame:-an unknown place}, with $density dpi."
        if [[ "$frame" =~ ^\[[0-9]+,([0-9]+)\]\[[0-9]+,([0-9]+)\]$ ]]; then
            top="${BASH_REMATCH[1]}"
            bottom="${BASH_REMATCH[2]}"
            # 48 dp with buttons, 24 dp with the gesture bar.
            if (((bottom - top) * 160 / density >= 40)); then
                return 0
            fi
        fi
    done
    echo "::error::Could not switch to the navigation buttons."
    return 1
}

echo "::group::Install $IMAGE"
# `yes` ends with a broken pipe, which isn't a failure.
(yes 2> /dev/null || true) | "$TOOLS/sdkmanager" --licenses > /dev/null
"$TOOLS/sdkmanager" --install "$IMAGE" emulator platform-tools > /dev/null
mkdir -p "$ANDROID_AVD_HOME"
echo no | "$TOOLS/avdmanager" --silent create avd --force --name test --package "$IMAGE" --device "$PROFILE"
cat >> "$ANDROID_AVD_HOME/test.avd/config.ini" << CONFIG
hw.cpu.ncore=4
hw.ramSize=$MEMORY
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
if [[ "$NAVIGATION" == 'buttons' ]]; then
    use_navigation_buttons
fi
echo "Booted in ${SECONDS}s."
if [[ -n "${GITHUB_PATH:-}" ]]; then
    echo "$ANDROID_HOME/platform-tools" >> "$GITHUB_PATH"
fi
