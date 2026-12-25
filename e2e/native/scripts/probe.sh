#!/bin/bash
# Temporary: finds out what works on the runner's emulators.
set -u
APK="$1" MAESTRO="$2" OUT="$3"
export MAESTRO_APP_ID=com.alcohol_tracker.adhoc MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_DISABLE_UPDATE_CHECK=true MAESTRO_DRIVER_STARTUP_TIMEOUT=120000
APP=$MAESTRO_APP_ID
mkdir -p "$OUT"
step() { echo "=== $(date +%T) $*"; }
shot() { adb exec-out screencap -p > "$OUT/$1.png"; }
dump() {
  "$MAESTRO" hierarchy 2> /dev/null | grep -E '"(text|accessibilityText|resource-id|hintText)" : "[^"]+"' | sed 's/^ *//' | uniq | head -90
}

step device
adb shell getprop ro.build.version.release
adb shell wm size; adb shell wm density
adb shell settings put system show_password 0
adb shell settings put global hide_error_dialogs 1
adb logcat -G 16M
step install
time adb install -r "$APK"

step sign-in
adb logcat -c
time "$MAESTRO" test --test-output-dir "$RUNNER_TEMP/private" e2e/native/flows/sign-in.yaml || { step SIGN-IN FAILED; dump; }
if ! dump | grep -q "Auth Screen"; then
  for flow in e2e/native/probe/*.yaml; do
    name="$(basename "$flow" .yaml)"
    step "$name"
    "$MAESTRO" test --test-output-dir "$RUNNER_TEMP/private" "$flow" 2>&1 | tail -12
    shot "$name"
    dump
  done
fi

step crash
adb logcat -d -b crash | head -60
adb logcat -d | grep -E "ANR in|FATAL|ReactNativeJS" | cut -c1-240 | sort | uniq -c | sort -rn | head -40
exit 0
