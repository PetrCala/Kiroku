#!/bin/bash
#
# Makes a linked git worktree able to run the dev server and the checks.
#
#   1. Copies the local-only files listed in .worktreeinclude from the main
#      checkout when they are missing here. Claude Code already does this when it
#      creates a worktree; this covers worktrees made with `git worktree add` and
#      ones that predate .worktreeinclude.
#   2. Gives the worktree its own node_modules: a copy-on-write clone of the main
#      checkout's install. On APFS that takes about half a minute and about
#      0.5 GB, against 7.6 GB for a real install. Clones run one at a time
#      across the repository's worktrees and are skipped on a nearly full disk.
#
# Why a clone and not a symlink (worktree.symlinkDirectories): Metro fails with
# "Unable to resolve module" when node_modules is a symlink that points outside
# the project root, the webpack dev cache (node_modules/.cache) and the Android
# build output (node_modules/react-native/ReactAndroid) would be shared by
# every running session, and `npm install` on a branch that changes
# dependencies would rewrite the install under all the others.
#
# Runs from the SessionStart hook in .claude/settings.json and is safe to run by
# hand. It never overwrites a file, does nothing in the main checkout, prints
# only when it did something or something needs attention, and always exits 0.
#
# Usage: .claude/scripts/worktree-bootstrap.sh [--own]
#   --own   replace a node_modules symlink with a private clone
#
# It acts on the worktree you run it from, so a worktree on an older branch that
# doesn't have this file yet can be repaired with the main checkout's copy:
#   cd <worktree> && <main checkout>/.claude/scripts/worktree-bootstrap.sh

set -u

OWN=false
[ "${1:-}" = "--own" ] && OWN=true

# The worktree to set up is the one we are run from, as long as it belongs to the
# same repository as this script. Otherwise it is the one this script lives in.
common_dir() {
    git -C "$1" rev-parse --path-format=absolute --git-common-dir 2>/dev/null
}
SCRIPT_ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd -P)
ROOT=$(git rev-parse --show-toplevel 2>/dev/null)
if [ -z "$ROOT" ] || [ "$(common_dir "$ROOT")" != "$(common_dir "$SCRIPT_ROOT")" ]; then
    ROOT=$SCRIPT_ROOT
fi
cd "$ROOT" || exit 0

MAIN=$(git worktree list --porcelain 2>/dev/null | sed -n '1s/^worktree //p')
if [ -z "$MAIN" ] || [ ! -d "$MAIN" ] || [ "$ROOT" -ef "$MAIN" ]; then
    exit 0
fi

say() {
    echo "worktree-bootstrap: $*"
}

# --- 1. Local-only files ------------------------------------------------------
LIST=.worktreeinclude
[ -f "$LIST" ] || LIST="$SCRIPT_ROOT/.worktreeinclude"
if [ -f "$LIST" ]; then
    while IFS= read -r line || [ -n "$line" ]; do
        case "$line" in
            '' | '#'* | *[*?[!]* | */) continue ;;
        esac
        file=${line#/}
        if [ -f "$MAIN/$file" ] && [ ! -e "$file" ] && git check-ignore -q "$file"; then
            mkdir -p "$(dirname "$file")"
            cp -p "$MAIN/$file" "$file" && say "copied $file from the main checkout"
        fi
    done <"$LIST"
fi

# --- 2. node_modules ----------------------------------------------------------
# Tunables, mostly for tests: how long to queue behind other worktrees' clones
# (seconds, kept under the hook's 300 s timeout), and how much free disk a clone
# needs before it starts (whole GB).
QUEUE_WAIT=${WORKTREE_BOOTSTRAP_QUEUE_WAIT:-240}
MIN_FREE_GB=${WORKTREE_BOOTSTRAP_MIN_FREE_GB:-5}
LOCK_BUSY=75 # lockf's EX_TEMPFAIL; flock is told to use the same code

# Copies $source to $staging/node_modules, holding the repository-wide clone lock
# when there is a lock tool. $1 is how many seconds to wait for the lock.
copy_under_lock() {
    if [ ${#serial[@]} -eq 0 ]; then
        "${copy[@]}" "$source" "$staging/node_modules" 2>/dev/null
    else
        "${serial[@]}" "$1" "$lock" "${copy[@]}" "$source" "$staging/node_modules" 2>/dev/null
    fi
}

# Returns 0 only when this worktree ends up with its own node_modules. A symlink
# that is already there is replaced at the very end, so a failed or postponed
# clone leaves it working.
clone_node_modules() {
    local source="$MAIN/node_modules"
    if [ -L "$source" ] || [ ! -e "$source/.package-lock.json" ]; then
        say "the main checkout has no install to clone. Run 'npm ci' here."
        return 1
    fi

    # A clone starts at about 0.5 GB and grows as files diverge from the
    # original, so don't start one on a nearly full disk.
    local free
    free=$(df -Pk . 2>/dev/null | awk 'NR == 2 { print int($4 / 1048576) }')
    if [ -n "$free" ] && [ "$free" -lt "$MIN_FREE_GB" ]; then
        say "only $free GB free on this disk, so node_modules was not cloned (it wants $MIN_FREE_GB GB). Free some space and run this script again."
        return 1
    fi

    # Clone next to git's own per-worktree files, then rename, so an interrupted
    # run never leaves a partial node_modules that looks installed. The directory
    # doubles as a lock against a second session starting in the same worktree.
    local staging
    staging="$(git rev-parse --absolute-git-dir)/node_modules.staging"
    if ! mkdir "$staging" 2>/dev/null; then
        if [ -n "$(find "$staging" -maxdepth 0 -mmin +15 2>/dev/null)" ]; then
            rm -rf "$staging" && mkdir "$staging" || return 1
        else
            say "another bootstrap is cloning node_modules; waiting for it."
            for _ in $(seq 1 60); do
                [ ! -L node_modules ] && [ -e node_modules/.package-lock.json ] && return 0
                sleep 2
            done
            say "node_modules is still not ready. Run this script again."
            return 1
        fi
    fi

    # One clone at a time across every worktree of this repository. Sessions
    # often start together (the desktop app restores them all after a restart),
    # and several 145k-file clones side by side can stall a small machine. The
    # lock is a kernel file lock, so it goes away with its holder and there is
    # never a stale one to clean up.
    local lock
    lock="$(common_dir "$ROOT")/node_modules-clone.lock"
    local -a copy serial
    case "$(uname)" in
        Darwin)
            copy=(cp -c -R)
            serial=(lockf -k -s -t)
            ;;
        *)
            copy=(cp -R --reflink=auto)
            serial=(flock -E "$LOCK_BUSY" -w)
            ;;
    esac
    command -v "${serial[0]}" >/dev/null 2>&1 || serial=()

    local started=$SECONDS
    local queued=""
    copy_under_lock 0
    local status=$?
    if [ "$status" -eq "$LOCK_BUSY" ]; then
        say "another worktree is cloning node_modules; waiting for my turn."
        queued=", queue included"
        copy_under_lock "$QUEUE_WAIT"
        status=$?
    fi

    local result=1
    if [ "$status" -eq "$LOCK_BUSY" ]; then
        say "other worktrees are still cloning node_modules after ${QUEUE_WAIT}s. Run this script again in a minute."
    elif [ "$status" -ne 0 ]; then
        say "could not clone node_modules. Run 'npm ci' here."
    else
        [ -L node_modules ] && rm node_modules
        if mv "$staging/node_modules" node_modules; then
            say "cloned node_modules from the main checkout in $((SECONDS - started))s$queued (private copy, safe to npm install)"
            result=0
        else
            say "could not move the cloned node_modules into place. Run 'npm ci' here."
        fi
    fi
    rm -rf "$staging"
    return $result
}

if [ -L node_modules ]; then
    if $OWN; then
        # Metro remembers node_modules as a file, so its cache has to go too.
        clone_node_modules && say "start Metro with --reset-cache the next time"
    else
        say "node_modules is a symlink to a shared install. Before changing dependencies or running Metro, run '.claude/scripts/worktree-bootstrap.sh --own' to get a private copy."
    fi
elif [ ! -e node_modules/.package-lock.json ]; then
    # An empty leftover directory is fine to replace; anything else is left alone.
    rmdir node_modules 2>/dev/null
    if [ -e node_modules ]; then
        say "node_modules exists but holds no install. Remove it and rerun, or run 'npm ci'."
    else
        clone_node_modules
    fi
fi

# --- 3. Does the install match this branch's lockfile? ------------------------
if [ -e node_modules/.package-lock.json ] && [ ! -L node_modules ] && command -v node >/dev/null 2>&1; then
    stale=$(node -e '
        const want = require("./package-lock.json").packages;
        const have = require("./node_modules/.package-lock.json").packages;
        let count = 0;
        for (const [name, pkg] of Object.entries(want)) {
            if (!name || pkg.optional || pkg.link) continue;
            if (!have[name] || have[name].version !== pkg.version) count += 1;
        }
        if (count) console.log(count);
    ' 2>/dev/null)
    if [ -n "$stale" ]; then
        say "$stale package(s) in node_modules differ from package-lock.json. Run 'npm install' (it only touches this worktree's copy)."
    fi
fi

exit 0
