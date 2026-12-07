#!/bin/bash
#
# Native E2E on the iOS simulator in one command: fetch the simulator app CI
# built for this checkout's native fingerprint, boot the dedicated simulator,
# install the app, serve this checkout's JS and run the Maestro flows in
# e2e/native. Exits non-zero when a flow fails and shuts the simulator down on
# the way out.
#
# It never builds anything: no `pod install`, no native compile. With no
# prebuilt app for the fingerprint it stops and prints the command that starts
# the CI build (exit 3). On a Mac with less than 16 GB of memory it refuses to
# start (exit 4): use the web suite there.
#
#   npm run test:e2e:native                              # every flow
#   npm run test:e2e:native -- flows/cold_boot_home.yaml # one flow
#   npm run test:e2e:native -- --hold      # set up, then leave simulator and Metro up
#   npm run test:e2e:native -- --release   # give a held simulator back
#   npm run test:e2e:native -- --refetch   # download the app again
#
# See e2e/native/README.md for how the pieces fit together.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
cd "$ROOT"

# shellcheck disable=SC1091
source e2e/native/build.conf

# --- Settings -----------------------------------------------------------------
DEVICE_NAME="${KIROKU_E2E_DEVICE:-Kiroku E2E}"
DEVICE_TYPE="${KIROKU_E2E_DEVICE_TYPE:-iPhone 17}"
CACHE="${KIROKU_E2E_CACHE:-$HOME/Library/Caches/kiroku-e2e}"
LOCK="$CACHE/lock"
LOCK_WAIT="${KIROKU_E2E_LOCK_WAIT:-1200}"
HOLD_MINUTES="${KIROKU_E2E_HOLD_MINUTES:-20}"
WORKFLOW="iosSimulatorBuild.yml"
# Metro's transform workers take about 0.45 GB each while the first bundle is
# built. Two keeps that bounded; more is faster on a machine with room.
METRO_WORKERS="${KIROKU_E2E_METRO_WORKERS:-2}"
MIN_RAM_GB=16
KEEP_APPS=2
EXIT_NO_APP=3
EXIT_LOW_MEMORY=4

MODE="test"
REFETCH=false
FLOWS=()
for arg in "$@"; do
    case "$arg" in
        --hold) MODE=hold ;;
        --release) MODE=release ;;
        --refetch) REFETCH=true ;;
        -h | --help)
            sed -n '3,20p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
            exit 0
            ;;
        -*)
            echo "Unknown option: $arg" >&2
            exit 2
            ;;
        *) FLOWS+=("$arg") ;;
    esac
done

log() {
    echo "[e2e-native] $*"
}

fail() {
    echo "[e2e-native] ERROR: $*" >&2
    exit 1
}

elapsed() {
    echo "$((SECONDS - $1))s"
}

if [ "$MODE" = release ]; then
    exec "$ROOT/scripts/e2e-native-held.sh" release
fi

# A booted simulator, Metro and Maestro don't fit in 8 GB next to anything else.
# Measured on an 8 GB MacBook Air: swap went from 1 GB to 7 GB in nine minutes and
# the first bundle never finished. Refuse instead of freezing the machine.
ram_gb=$(($(sysctl -n hw.memsize 2>/dev/null || echo 0) / 1073741824))
if [ "$ram_gb" -gt 0 ] && [ "$ram_gb" -lt "$MIN_RAM_GB" ] && [ "${KIROKU_E2E_ALLOW_LOW_MEMORY:-}" != 1 ]; then
    {
        echo "[e2e-native] This Mac has $ram_gb GB of memory. The simulator, Metro and Maestro together need a machine with $MIN_RAM_GB GB or more."
        echo "[e2e-native] Use the web suite here: npm run test:e2e:web"
        echo "[e2e-native] To run anyway: KIROKU_E2E_ALLOW_LOW_MEMORY=1 npm run test:e2e:native"
    } >&2
    exit "$EXIT_LOW_MEMORY"
fi

# --- The lock -----------------------------------------------------------------
# One simulator for the whole machine, so one checkout at a time. The lock is a
# directory holding the owner's checkout and a pid. During a run the pid is this
# script; after --hold it is the Metro the run left behind. A lock whose pid is
# gone is stale and gets taken over.
LOCK_IS_OURS=false
RESUMED_HOLD=false

acquire_lock() {
    mkdir -p "$CACHE"
    local waited=0 announced=false pid owner
    while ! mkdir "$LOCK" 2>/dev/null; do
        pid=$(cat "$LOCK/pid" 2>/dev/null || true)
        owner=$(cat "$LOCK/owner" 2>/dev/null || true)
        if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
            if [ "$owner" = "$ROOT" ] && [ -f "$LOCK/held" ]; then
                # Our own --hold: keep using its simulator and Metro.
                LOCK_IS_OURS=true
                RESUMED_HOLD=true
                return
            fi
        elif [ -n "$pid" ] || [ -n "$(find "$LOCK" -maxdepth 0 -mmin +1 2>/dev/null)" ]; then
            log "Taking over a stale lock left by ${owner:-an unknown checkout}."
            rm -rf "$LOCK"
            continue
        fi
        if ! $announced; then
            log "The simulator is in use by ${owner:-another run} (pid ${pid:-?}). Waiting up to $((LOCK_WAIT / 60)) min."
            announced=true
        fi
        sleep 5
        waited=$((waited + 5))
        if [ "$waited" -ge "$LOCK_WAIT" ]; then
            fail "Timed out waiting for the simulator. Holder: $owner (pid $pid)."
        fi
    done
    echo "$ROOT" >"$LOCK/owner"
    echo $$ >"$LOCK/pid"
    LOCK_IS_OURS=true
}

KEEP_UP=false

# shellcheck disable=SC2329 # invoked by the EXIT trap
on_exit() {
    local status=$?
    trap - EXIT
    if $LOCK_IS_OURS && ! $KEEP_UP; then
        "$ROOT/scripts/e2e-native-held.sh" release || true
    fi
    exit "$status"
}

# --- Preconditions ------------------------------------------------------------
command -v xcrun >/dev/null || fail "Xcode command line tools are not installed."
command -v maestro >/dev/null || fail "Maestro is not installed. See e2e/native/README.md."
[ -d node_modules ] || fail "node_modules is missing. Run npm ci."
[ ! -L node_modules ] || fail "node_modules is a symlink, which Metro can't resolve through. Give this checkout its own node_modules."
[ -f e2e/web/.env.e2e ] || fail "e2e/web/.env.e2e is missing (the dev test account, see e2e/web/README.md)."

trap on_exit EXIT
acquire_lock
if $RESUMED_HOLD; then
    # Running inside our own --hold: leave it up for the holder to release.
    KEEP_UP=true
fi
RUN_STARTED=$SECONDS
STAMP=$(date +%Y%m%d-%H%M%S)
ARTIFACTS="$ROOT/e2e/native/.artifacts/$STAMP"
mkdir -p "$ARTIFACTS"

# --- The app ------------------------------------------------------------------
# Looks up the newest unexpired artifact for the fingerprint that this
# repository's own build workflow produced. Artifacts are matched by name, and a
# pull request from a fork can upload one under any name, so the run that made
# it is checked too. Prints "<artifact id> <run id>".
find_artifact() {
    local repo=$1 name=$2 candidates artifact run path
    candidates=$(gh api "repos/$repo/actions/artifacts?name=$name&per_page=100" --jq '
        [.artifacts[] | select(.expired == false and .workflow_run.head_repository_id == .workflow_run.repository_id)]
        | sort_by(.created_at) | reverse | .[] | "\(.id) \(.workflow_run.id)"') ||
        fail "Could not list the artifacts of $repo. Is gh signed in (gh auth status)?"
    while read -r artifact run; do
        [ -n "$artifact" ] || continue
        path=$(gh api "repos/$repo/actions/runs/$run" --jq '.path' 2>/dev/null || true)
        if [ "$path" = ".github/workflows/$WORKFLOW" ]; then
            echo "$artifact $run"
            return 0
        fi
    done <<<"$candidates"
    return 1
}

explain_missing_app() {
    local repo=$1 branch dirty running
    branch=$(git rev-parse --abbrev-ref HEAD)
    echo >&2
    echo "[e2e-native] No prebuilt simulator app for native fingerprint $FINGERPRINT." >&2
    running=$(gh run list --repo "$repo" --workflow "$WORKFLOW" --branch "$branch" --status in_progress --json url --jq '.[0].url' 2>/dev/null || true)
    if [ -n "$running" ]; then
        echo "A build for this branch is already running: $running" >&2
        echo "Run this command again when it has finished." >&2
    else
        echo "Build it in CI, then run this command again. The branch has to be pushed first:" >&2
        echo >&2
        echo "  gh workflow run $WORKFLOW --ref $branch" >&2
    fi
    dirty=$(node scripts/e2e-native-fingerprint.mjs --paths | tr '\n' '\0' | xargs -0 git status --porcelain -- | head -5)
    if [ -n "$dirty" ]; then
        echo >&2
        echo "Uncommitted changes to native inputs are not part of the fingerprint or of a CI build:" >&2
        echo "$dirty" >&2
    fi
    echo >&2
}

fetch_app() {
    local destination=$1 repo name found artifact run tmp
    command -v gh >/dev/null || fail "The GitHub CLI (gh) is needed to download the app."
    repo="${KIROKU_E2E_REPO:-$(gh repo view --json nameWithOwner --jq .nameWithOwner)}"
    name="kiroku-ios-sim-$FINGERPRINT"
    if ! found=$(find_artifact "$repo" "$name"); then
        explain_missing_app "$repo"
        exit "$EXIT_NO_APP"
    fi
    read -r artifact run <<<"$found"
    tmp=$(mktemp -d "$CACHE/download.XXXXXX")
    log "Downloading $name (artifact $artifact from run $run)."
    gh run download "$run" --repo "$repo" --name "$name" --dir "$tmp" >/dev/null
    [ -f "$tmp/kiroku-ios-sim.zip" ] || fail "The artifact has no kiroku-ios-sim.zip."
    rm -rf "$destination"
    mkdir -p "$destination"
    ditto -x -k "$tmp/kiroku-ios-sim.zip" "$destination"
    [ -f "$tmp/build-info.json" ] && cp "$tmp/build-info.json" "$destination/"
    rm -rf "$tmp"
    [ -f "$destination/kiroku.app/Info.plist" ] || fail "The downloaded archive has no kiroku.app."
    # Keep the newest few apps.
    find "$CACHE/apps" -mindepth 1 -maxdepth 1 -type d -print0 | xargs -0 ls -dt | tail -n +$((KEEP_APPS + 1)) |
        while IFS= read -r old; do rm -rf "$old"; done
}

step=$SECONDS
FINGERPRINT=$(node scripts/e2e-native-fingerprint.mjs)
APP_DIR="$CACHE/apps/$FINGERPRINT"
APP="$APP_DIR/kiroku.app"
if $REFETCH || [ ! -f "$APP/Info.plist" ]; then
    fetch_app "$APP_DIR"
    log "Fetched the app for fingerprint $FINGERPRINT ($(elapsed $step))."
else
    log "Using the cached app for fingerprint $FINGERPRINT."
fi
APP_ID=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$APP/Info.plist")
# shellcheck disable=SC2016 # the backticks are JavaScript
APP_BUILD=$(node -p 'try { const info = require(process.argv[1]); `${info.builtAt} ${info.commit.slice(0, 9)}` } catch { "unknown" }' "$APP_DIR/build-info.json")
echo "$APP_ID" >"$LOCK/app_id"

# --- Simulator ----------------------------------------------------------------
step=$SECONDS
UDID=$(xcrun simctl list devices -j | node -e '
    const {devices} = JSON.parse(require("fs").readFileSync(0, "utf8"));
    const match = Object.values(devices).flat().find(d => d.name === process.argv[1] && d.isAvailable);
    process.stdout.write(match ? match.udid : "");
' "$DEVICE_NAME")
if [ -z "$UDID" ]; then
    UDID=$(xcrun simctl create "$DEVICE_NAME" "$DEVICE_TYPE") ||
        fail "Could not create a \"$DEVICE_TYPE\" simulator. Is an iOS simulator runtime installed (Xcode > Settings > Components)?"
    log "Created simulator \"$DEVICE_NAME\" ($DEVICE_TYPE)."
fi
xcrun simctl bootstatus "$UDID" -b >/dev/null
log "Simulator \"$DEVICE_NAME\" is booted ($UDID, $(elapsed $step))."

step=$SECONDS
INSTALLED_MARK="$CACHE/installed-$UDID"
if [ "$(cat "$INSTALLED_MARK" 2>/dev/null || true)" != "$FINGERPRINT $APP_BUILD" ] ||
    ! xcrun simctl get_app_container "$UDID" "$APP_ID" >/dev/null 2>&1; then
    xcrun simctl install "$UDID" "$APP"
    echo "$FINGERPRINT $APP_BUILD" >"$INSTALLED_MARK"
    log "Installed $APP_ID, built $APP_BUILD ($(elapsed $step))."
fi

# --- Metro --------------------------------------------------------------------
# The flows must exercise this checkout's JS. A Metro on the port that serves
# another checkout is a leftover (we hold the lock), so it is replaced.
step=$SECONDS
metro_listener=$(lsof -nP -tiTCP:"$METRO_PORT" -sTCP:LISTEN 2>/dev/null | head -1 || true)
if [ -n "$metro_listener" ]; then
    metro_cwd=$(lsof -a -p "$metro_listener" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p')
    if [ "$metro_cwd" != "$ROOT" ]; then
        curl -s --max-time 5 "http://localhost:$METRO_PORT/status" | grep -q "packager-status:running" ||
            fail "Port $METRO_PORT is taken by something that is not Metro (pid $metro_listener)."
        log "Stopping a leftover Metro from $metro_cwd on port $METRO_PORT."
        kill "$metro_listener" 2>/dev/null || true
        sleep 2
        metro_listener=""
    fi
fi
if [ -z "$metro_listener" ]; then
    # E2E_TESTING makes Metro resolve *.e2e.ts files (see metro.config.js).
    E2E_TESTING=true NODE_OPTIONS=--max_old_space_size=8192 nohup npx react-native start --port "$METRO_PORT" --max-workers "$METRO_WORKERS" --no-interactive >"$ARTIFACTS/metro.log" 2>&1 &
fi
curl -s -o /dev/null --retry 90 --retry-delay 2 --retry-connrefused "http://localhost:$METRO_PORT/status" ||
    fail "Metro did not start. See ${ARTIFACTS#"$ROOT"/}/metro.log"
# Build the bundle before the app asks for it, so the first launch isn't racing
# a cold transform. Same query the app sends. -f: a bundle that fails to build
# comes back as an HTTP error, and that has to stop the run here.
curl -sf -o /dev/null --max-time 900 "http://localhost:$METRO_PORT/index.bundle?platform=ios&dev=true&lazy=true&minify=false&inlineSourceMap=false&modulesOnly=false&runModule=true&app=$APP_ID" ||
    fail "Metro could not build the bundle. See ${ARTIFACTS#"$ROOT"/}/metro.log"
log "Metro is serving $ROOT on port $METRO_PORT ($(elapsed $step))."

if [ "$MODE" = hold ]; then
    # Hand the lock to Metro, and give the simulator back by itself after a
    # while: an idle booted simulator holds about 2 GB of memory.
    lsof -nP -tiTCP:"$METRO_PORT" -sTCP:LISTEN 2>/dev/null | head -1 >"$LOCK/pid"
    token="$STAMP-$$"
    echo "$token" >"$LOCK/held"
    (
        sleep $((HOLD_MINUTES * 60))
        if [ "$(cat "$LOCK/held" 2>/dev/null || true)" = "$token" ]; then
            "$ROOT/scripts/e2e-native-held.sh" release
        fi
    ) >/dev/null 2>&1 &
    disown
    KEEP_UP=true
    log "Holding the simulator for this checkout for up to $HOLD_MINUTES min (set up in $(elapsed $RUN_STARTED))."
    log "  run flows:  scripts/e2e-native-held.sh run [flows/<name>.yaml]"
    log "  give back:  scripts/e2e-native-held.sh release"
    exit 0
fi

# --- Flows --------------------------------------------------------------------
status=0
KIROKU_E2E_ARTIFACTS="$ARTIFACTS" "$ROOT/scripts/e2e-native-held.sh" run ${FLOWS[@]+"${FLOWS[@]}"} || status=$?
log "Total: $(elapsed $RUN_STARTED)."
exit "$status"
