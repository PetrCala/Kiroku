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
#      0.5 GB, against 7.6 GB for a real install.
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
clone_node_modules() {
    local source="$MAIN/node_modules"
    if [ -L "$source" ] || [ ! -e "$source/.package-lock.json" ]; then
        say "the main checkout has no install to clone. Run 'npm ci' here."
        return
    fi

    # Clone next to git's own per-worktree files, then rename, so an interrupted
    # run never leaves a partial node_modules that looks installed. The directory
    # doubles as a lock against a second session starting in the same worktree.
    local staging
    staging="$(git rev-parse --absolute-git-dir)/node_modules.staging"
    if ! mkdir "$staging" 2>/dev/null; then
        if [ -n "$(find "$staging" -maxdepth 0 -mmin +15 2>/dev/null)" ]; then
            rm -rf "$staging" && mkdir "$staging" || return
        else
            say "another bootstrap is cloning node_modules; waiting for it."
            for _ in $(seq 1 60); do
                [ -e node_modules/.package-lock.json ] && return
                sleep 2
            done
            say "node_modules is still not ready. Run this script again."
            return
        fi
    fi

    local started=$SECONDS
    local ok=false
    case "$(uname)" in
        Darwin) cp -c -R "$source" "$staging/node_modules" 2>/dev/null && ok=true ;;
        *) cp -R --reflink=auto "$source" "$staging/node_modules" 2>/dev/null && ok=true ;;
    esac
    if $ok && mv "$staging/node_modules" node_modules; then
        say "cloned node_modules from the main checkout in $((SECONDS - started))s (private copy, safe to npm install)"
    else
        say "could not clone node_modules. Run 'npm ci' here."
    fi
    rm -rf "$staging"
}

if [ -L node_modules ]; then
    if $OWN; then
        # Metro remembers node_modules as a file, so its cache has to go too.
        rm node_modules && clone_node_modules && say "start Metro with --reset-cache the next time"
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
