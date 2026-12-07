#!/bin/bash
#
# The part of the native E2E loop that works on a simulator that is already up:
# run flows against it, or give it back. It never boots anything, so it is the
# way to iterate on flows after `npm run test:e2e:native -- --hold`.
#
#   scripts/e2e-native-held.sh run                          # every flow
#   scripts/e2e-native-held.sh run flows/cold_boot_home.yaml
#   scripts/e2e-native-held.sh release                      # shut down, stop Metro, unlock
#
# See e2e/native/README.md.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
cd "$ROOT"

# shellcheck disable=SC1091
source e2e/native/build.conf

DEVICE_NAME="${KIROKU_E2E_DEVICE:-Kiroku E2E}"
CACHE="${KIROKU_E2E_CACHE:-$HOME/Library/Caches/kiroku-e2e}"
LOCK="$CACHE/lock"

log() {
    echo "[e2e-native] $*"
}

fail() {
    echo "[e2e-native] ERROR: $*" >&2
    exit 1
}

device_udid() {
    xcrun simctl list devices -j | node -e '
        const {devices} = JSON.parse(require("fs").readFileSync(0, "utf8"));
        const match = Object.values(devices).flat().find(d => d.name === process.argv[1] && d.isAvailable && (!process.argv[2] || d.state === process.argv[2]));
        process.stdout.write(match ? match.udid : "");
    ' "$DEVICE_NAME" "${1:-}"
}

metro_pid() {
    lsof -nP -tiTCP:"$METRO_PORT" -sTCP:LISTEN 2>/dev/null | head -1 || true
}

release() {
    local owner udid pid
    owner=$(cat "$LOCK/owner" 2>/dev/null || true)
    if [ -n "$owner" ] && [ "$owner" != "$ROOT" ] && [ "${1:-}" != "--force" ]; then
        fail "The simulator is held by $owner, not by this checkout. Pass --force to release it anyway."
    fi
    pid=$(metro_pid)
    if [ -n "$pid" ]; then
        kill "$pid" 2>/dev/null || true
        log "Stopped Metro on port $METRO_PORT."
    fi
    udid=$(device_udid Booted)
    if [ -n "$udid" ]; then
        xcrun simctl shutdown "$udid" 2>/dev/null || true
        log "Shut down simulator \"$DEVICE_NAME\"."
    fi
    rm -rf "$LOCK"
}

run() {
    local udid app_id metro metro_cwd artifacts status=0 started=$SECONDS flow
    local -a targets=()

    command -v maestro >/dev/null || fail "Maestro is not installed. See e2e/native/README.md."
    [ -f e2e/web/.env.e2e ] || fail "e2e/web/.env.e2e is missing (the dev test account, see e2e/web/README.md)."

    udid=$(device_udid Booted)
    [ -n "$udid" ] || fail "Simulator \"$DEVICE_NAME\" is not booted. Start it with: npm run test:e2e:native -- --hold"
    app_id=$(cat "$LOCK/app_id" 2>/dev/null || true)
    if [ -z "$app_id" ] || ! xcrun simctl get_app_container "$udid" "$app_id" >/dev/null 2>&1; then
        fail "The app is not installed on \"$DEVICE_NAME\". Set it up with: npm run test:e2e:native -- --hold"
    fi
    # The flows have to exercise this checkout's JS, not another worktree's.
    metro=$(metro_pid)
    [ -n "$metro" ] || fail "Metro is not running on port $METRO_PORT. Start it with: npm run test:e2e:native -- --hold"
    metro_cwd=$(lsof -a -p "$metro" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p')
    [ "$metro_cwd" = "$ROOT" ] || fail "Metro on port $METRO_PORT serves $metro_cwd, not this checkout."

    artifacts="${KIROKU_E2E_ARTIFACTS:-$ROOT/e2e/native/.artifacts/$(date +%Y%m%d-%H%M%S)}"
    mkdir -p "$artifacts"

    # Absolute paths: Maestro runs from the artifacts folder (below).
    if [ $# -eq 0 ]; then
        targets=("$ROOT/e2e/native")
    else
        for flow in "$@"; do
            if [ -e "$ROOT/e2e/native/$flow" ]; then
                targets+=("$ROOT/e2e/native/$flow")
            elif [ -e "$flow" ]; then
                targets+=("$(cd "$(dirname "$flow")" && pwd -P)/$(basename "$flow")")
            else
                fail "No such flow: $flow"
            fi
        done
    fi

    set -a
    # shellcheck disable=SC1091
    source e2e/web/.env.e2e
    set +a
    [ -n "${E2E_TEST_EMAIL:-}" ] && [ -n "${E2E_TEST_PASSWORD:-}" ] ||
        fail "E2E_TEST_EMAIL and E2E_TEST_PASSWORD must be set in e2e/web/.env.e2e."
    # Maestro hands MAESTRO_-prefixed shell variables to the flows, which keeps
    # the password off the command line.
    export MAESTRO_APP_ID="$app_id"
    export MAESTRO_E2E_EMAIL="$E2E_TEST_EMAIL"
    export MAESTRO_E2E_PASSWORD="$E2E_TEST_PASSWORD"
    export MAESTRO_CLI_NO_ANALYTICS=1
    export MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true

    # The account's email and password are masked in everything this prints.
    # Maestro's own files under the artifacts folder are not masked; the folder
    # is gitignored. Maestro runs from that folder so that whatever it writes
    # relative to its working directory (takeScreenshot) lands there too.
    (
        cd "$artifacts"
        maestro --device "$udid" test \
            --test-output-dir "$artifacts" \
            --debug-output "$artifacts/debug" --flatten-debug-output \
            "${targets[@]}" 2>&1
    ) |
        perl -pe 'BEGIN { $| = 1; $e = quotemeta($ENV{MAESTRO_E2E_EMAIL}); $p = quotemeta($ENV{MAESTRO_E2E_PASSWORD}); } s/$p/<password>/g; s/$e/<email>/g' ||
        status=${PIPESTATUS[0]}

    xcrun simctl io "$udid" screenshot "$artifacts/final.png" >/dev/null 2>&1 || true
    log "Flows took $((SECONDS - started))s. Artifacts: ${artifacts#"$ROOT"/}"
    if [ "$status" -ne 0 ]; then
        log "FAILED (maestro exit $status). Screen at the end: ${artifacts#"$ROOT"/}/final.png"
        return "$status"
    fi
    log "PASSED. Screen at the end: ${artifacts#"$ROOT"/}/final.png"
}

case "${1:-}" in
    run)
        shift
        run "$@"
        ;;
    release)
        shift
        release "$@"
        ;;
    *)
        sed -n '3,11p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
        exit 2
        ;;
esac
