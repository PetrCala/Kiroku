#!/bin/bash
#
# Stop hook: checks the source files a turn leaves changed and sends failures
# back to Claude, so they get fixed before the turn ends.
#
# "Changed" means JS/TS files that differ from the merge base with origin/master,
# in commits or in the working tree, plus untracked ones. That is the set
# `npm run lint-changed` looks at, extended to work that isn't committed yet. It
# reads the local origin/master ref, so a stop never touches the network.
#
#   1. Nothing changed, or the changed files are exactly what they were the last
#      time the checks ran here: exit 0 after a few git calls.
#   2. Otherwise run, one after the other:
#        - bun lint on the changed files (scripts/lint.sh), the linter `lint.yml`
#          gates on, or ESLint where Bun is missing or older than 1.5.0
#        - bun check, the type checker `typecheck.yml` gates on, or
#          `npm run typecheck-tsgo` where Bun is missing or older than 1.5.0
#        - npm run react-compiler-compliance-check check-changed --offline,
#          and `check` on untracked files, which check-changed can't see
#   3. All passed: remember this state and exit 0.
#      Something failed: print the output to stderr and exit 2, which keeps the
#      turn going.
#
# Loop guard: a turn is sent back at most once. When Claude is already continuing
# because of this hook (stop_hook_active), or the files haven't changed since the
# last failure, a failure only shows the user a warning.
#
# One run at a time across the worktrees of this repository (a kernel file lock,
# so there is never a stale one), and none while macOS reports memory pressure.
# The checks peak near 0.4 GB (1 GB and more without Bun 1.5), and sessions often
# stop together.
#
# Turn it off for a session or a machine with SKIP_STOP_CHECKS=1, for example in
# the "env" block of .claude/settings.local.json.
#
# Wired as the Stop hook in .claude/settings.json. To try it by hand:
#   echo '{}' | .claude/scripts/stop-checks.sh; echo "exit $?"

set -u

MAX_LINES=${STOP_CHECKS_MAX_LINES:-60}    # lines per failed check that Claude gets back
QUEUE_WAIT=${STOP_CHECKS_QUEUE_WAIT:-120} # seconds to wait for another worktree's run
LOCK_BUSY=75                              # lockf's EX_TEMPFAIL; flock is told to use the same code
SHORT_ON_MEMORY=76

# shellcheck source=bun-version.sh
. "$(dirname "${BASH_SOURCE[0]}")/bun-version.sh"

# --- Second half, run under the lock: stop-checks.sh --run <work dir> ---------
# Exits 0 when every check passed and 1 otherwise, leaving the names of the
# failed checks, their output and how long each check took in the work dir.
if [ "${1:-}" = "--run" ]; then
    out=$2
    names=""
    timing=""

    # 1 is normal, 2 is warn, 4 is critical. Starting these checks on a Mac that
    # is already short on memory is how it ends up swapping.
    pressure=$(/usr/sbin/sysctl -n kern.memorystatus_vm_pressure_level 2>/dev/null || echo 1)
    [ "$pressure" -ge 2 ] && exit "$SHORT_ON_MEMORY"

    # check <label> <how to rerun it> <command...>
    check() {
        local label=$1 hint=$2 lines status started=$SECONDS
        shift 2
        "$@" >"$out/check.out" 2>&1
        status=$?
        timing="${timing:+$timing, }$label $((SECONDS - started))s"
        [ "$status" -eq 0 ] && return 0
        lines=$(wc -l <"$out/check.out" | tr -d ' ')
        {
            echo
            echo "=== $label failed ($hint) ==="
            cat "$out/check.out"
        } >>"$out/full"
        {
            echo
            echo "=== $label failed ($hint) ==="
            head -n "$MAX_LINES" "$out/check.out"
            if [ "$lines" -gt "$MAX_LINES" ]; then
                echo "... $((lines - MAX_LINES)) more lines in the full output"
            fi
        } >>"$out/report"
        names="${names:+$names, }$label"
    }

    files=()
    while IFS= read -r file; do
        [ -n "$file" ] && files+=("$file")
    done <"$out/files"
    new_files=()
    while IFS= read -r file; do
        case "$file" in
            *.ts | *.tsx) new_files+=("$file") ;;
        esac
    done <"$out/untracked"

    if [ ${#files[@]} -gt 0 ]; then
        check "Lint" "./scripts/lint.sh <changed files>" ./scripts/lint.sh "${files[@]}"
    fi
    # Called directly, not through the package.json script: the worktree may be on
    # an older branch, where `typecheck` is still tsc and needs over 1.5 GB.
    if bun_has_own_tools; then
        check "Type check" "bun check --no-script" bun check --no-script
    elif [ -x node_modules/.bin/tsgo ]; then
        check "Type check" "npm run typecheck-tsgo" npm run -s typecheck-tsgo
    else
        echo "The type check was skipped: it needs Bun 1.5.0 or later on PATH, or tsgo in node_modules." >"$out/skipped"
    fi
    # A worktree on an older branch may not know --offline yet. Without it the
    # check fetches, so it is left to CI there.
    if grep -q "offline" scripts/react-compiler-compliance-check.ts 2>/dev/null; then
        check "React Compiler" "npm run react-compiler-compliance-check check-changed" \
            npm run -s react-compiler-compliance-check -- check-changed --offline
    fi
    if [ ${#new_files[@]} -gt 0 ]; then
        check "React Compiler on new files" "npm run react-compiler-compliance-check check <new files>" \
            npm run -s react-compiler-compliance-check -- check "${new_files[@]}"
    fi

    printf '%s' "$names" >"$out/names"
    printf '%s' "$timing" >"$out/timing"
    [ -z "$names" ]
    exit
fi

# --- First half: is there anything to check? ----------------------------------
[ "${SKIP_STOP_CHECKS:-}" = 1 ] && exit 0
# Without jq there is no reading stop_hook_active, so no guard against loops.
command -v jq >/dev/null 2>&1 || exit 0

INPUT='{}'
[ -t 0 ] || INPUT=$(cat)
ACTIVE=$(jq -r '.stop_hook_active // false' <<<"$INPUT" 2>/dev/null)
HOOK_CWD=$(jq -r '.cwd // empty' <<<"$INPUT" 2>/dev/null)

# Shows the user a warning without sending the turn back.
warn_user() {
    jq -cn --arg message "stop-checks: $1" '{systemMessage: $message}'
}

# The worktree to check is the one the session is in, as long as it belongs to
# the same repository as this script. Otherwise it is the one this script lives in.
common_dir() {
    git -C "$1" rev-parse --path-format=absolute --git-common-dir 2>/dev/null
}
SELF_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)
SELF=$SELF_DIR/$(basename "${BASH_SOURCE[0]}")
SCRIPT_ROOT=$(cd "$SELF_DIR/../.." && pwd -P)
ROOT=$(git -C "${HOOK_CWD:-$PWD}" rev-parse --show-toplevel 2>/dev/null)
if [ -z "$ROOT" ] || [ "$(common_dir "$ROOT")" != "$(common_dir "$SCRIPT_ROOT")" ]; then
    ROOT=$SCRIPT_ROOT
fi
cd "$ROOT" || exit 0
STATE_DIR=$(git rev-parse --absolute-git-dir 2>/dev/null) || exit 0

# Half-finished merges and rebases are full of conflict markers. Leave them alone.
for marker in MERGE_HEAD CHERRY_PICK_HEAD REVERT_HEAD rebase-merge rebase-apply; do
    [ -e "$STATE_DIR/$marker" ] && exit 0
done

BASE=$(git merge-base HEAD origin/master 2>/dev/null) ||
    BASE=$(git merge-base HEAD master 2>/dev/null) ||
    BASE=$(git rev-parse -q --verify HEAD 2>/dev/null) || exit 0

SOURCES=('*.js' '*.jsx' '*.ts' '*.tsx' '*.mjs' '*.cjs')
STATUS=$(git -c core.quotePath=false diff --name-status --no-renames "$BASE" -- "${SOURCES[@]}" 2>/dev/null)
UNTRACKED=$(git -c core.quotePath=false ls-files --others --exclude-standard -- "${SOURCES[@]}" 2>/dev/null)
[ -z "$STATUS$UNTRACKED" ] && exit 0

# The changed files that still exist, which is what gets linted.
FILES=$({
    git -c core.quotePath=false diff --name-only --no-renames --diff-filter=d "$BASE" -- "${SOURCES[@]}" 2>/dev/null
    echo "$UNTRACKED"
} | sed '/^$/d')

# One hash for "which files changed, and what is in them now".
STATE=$({
    echo "$BASE"
    echo "$STATUS"
    echo "$UNTRACKED"
    echo "$FILES" | git hash-object --stdin-paths 2>/dev/null
} | git hash-object --stdin)

STATE_FILE=$STATE_DIR/stop-checks.state
LOG=$STATE_DIR/stop-checks.log
LAST_RESULT="" LAST_STATE="" LAST_NAMES=""
[ -f "$STATE_FILE" ] && read -r LAST_RESULT LAST_STATE LAST_NAMES <"$STATE_FILE"
if [ "$LAST_STATE" = "$STATE" ]; then
    if [ "$LAST_RESULT" != passed ]; then
        warn_user "still failing: $LAST_NAMES. The changed files are as they were when this was reported. Full output: $LOG"
    fi
    exit 0
fi

if [ ! -x node_modules/.bin/eslint ] || ! command -v npm >/dev/null 2>&1; then
    warn_user "skipped. $ROOT has no usable node_modules (or npm isn't on PATH), so the changed source files weren't checked."
    exit 0
fi

# --- Run the checks, one worktree at a time -----------------------------------
WORK=$(mktemp -d "${TMPDIR:-/tmp}/stop-checks.XXXXXX") || exit 0
trap 'rm -rf "$WORK"' EXIT
echo "$FILES" >"$WORK/files"
echo "$UNTRACKED" >"$WORK/untracked"

LOCK=$(common_dir "$ROOT")/stop-checks.lock
case "$(uname)" in
    Darwin) serial=(lockf -k -s -t "$QUEUE_WAIT" "$LOCK") ;;
    *) serial=(flock -E "$LOCK_BUSY" -w "$QUEUE_WAIT" "$LOCK") ;;
esac
command -v "${serial[0]}" >/dev/null 2>&1 || serial=()

if [ ${#serial[@]} -eq 0 ]; then
    "$SELF" --run "$WORK"
else
    "${serial[@]}" "$SELF" --run "$WORK"
fi
status=$?

case $status in
    0)
        # The timing is only there to be read: cat "$(git rev-parse --absolute-git-dir)/stop-checks.state"
        echo "passed $STATE $(cat "$WORK/timing" 2>/dev/null)" >"$STATE_FILE"
        [ -s "$WORK/skipped" ] && warn_user "$(cat "$WORK/skipped")"
        exit 0
        ;;
    1) ;;
    "$LOCK_BUSY")
        warn_user "skipped. Another worktree's checks were still running after ${QUEUE_WAIT}s, so this turn's changes weren't checked."
        exit 0
        ;;
    "$SHORT_ON_MEMORY")
        warn_user "skipped. macOS reports memory pressure, so this turn's changes weren't checked. The next stop tries again."
        exit 0
        ;;
    *)
        warn_user "couldn't run the checks (exit $status), so this turn's changes weren't checked."
        exit 0
        ;;
esac

NAMES=$(cat "$WORK/names" 2>/dev/null)
{
    echo "stop-checks in $ROOT: $(cat "$WORK/timing" 2>/dev/null)"
    cat "$WORK/full"
} >"$LOG" 2>/dev/null
echo "failed $STATE $NAMES" >"$STATE_FILE"

if [ "$ACTIVE" = true ]; then
    warn_user "still failing after one round of fixes: $NAMES. Full output: $LOG"
    exit 0
fi

{
    echo "stop-checks: $NAMES failed on the source files this branch has changed."
    echo "Fix what your changes caused, then finish. If a failure isn't yours (it was there before, or another session is editing this checkout), leave it and say so."
    echo "Full output: $LOG"
    cat "$WORK/skipped" 2>/dev/null
    cat "$WORK/report"
} >&2
exit 2
