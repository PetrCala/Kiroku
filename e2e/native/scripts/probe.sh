#!/bin/bash
# Temporary: finds out what works on the runner's emulators.
set -u
APK="$1" MAESTRO="$2" OUT="$3"
APP=com.alcohol_tracker.adhoc
export MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true
mkdir -p "$OUT"
step() { echo "=== $(date +%T) $*"; }
shot() { adb exec-out screencap -p > "$OUT/$1.png"; }

step device
adb shell getprop ro.build.version.release
adb shell wm size; adb shell wm density
adb shell settings put system show_password 0
adb shell settings put global hide_error_dialogs 1

step install
time adb install -r "$APK"

step launch
adb logcat -c
adb shell am start -W -n "$APP/com.alcohol_tracker.MainActivity"
for i in 1 2 3 4 5 6; do sleep 5; shot "launch-$i"; done
adb shell dumpsys activity activities | grep -E -i "resumed" | head -3

step hierarchy
time "$MAESTRO" hierarchy > "$OUT/hierarchy.json" 2> "$OUT/hierarchy.err"
grep -E '"(text|accessibilityText|resource-id|hintText)" : "[^"]+"' "$OUT/hierarchy.json" | sort | uniq -c | head -60

step crash
adb logcat -d -b crash | head -60
adb logcat -d | grep -E "ANR in|FATAL|ReactNativeJS" | cut -c1-300 | head -60

step record
time adb shell screenrecord --time-limit 8 /sdcard/r.mp4; adb pull /sdcard/r.mp4 "$OUT/r.mp4"

step airplane
adb shell cmd connectivity airplane-mode enable; sleep 5; shot airplane
adb shell settings get global airplane_mode_on
adb shell cmd connectivity airplane-mode disable
step rotate
adb shell settings put system accelerometer_rotation 0
adb shell settings put system user_rotation 1; sleep 4; shot landscape
adb shell settings put system user_rotation 0; sleep 3; shot portrait
exit 0
