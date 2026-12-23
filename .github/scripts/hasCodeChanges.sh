#!/usr/bin/env bash
# Prints "false" when a pull request changes only docs and agent notes, which no check reads, and
# "true" otherwise. The checks that every pull request needs stop early on "false" only.
#
# They can't use `paths-ignore`: a required check that never starts blocks the merge forever.
#
# Compares the two sides of the merge commit GitHub checks out for a pull request, so it needs no
# token and no API call, only `fetch-depth: 2`. Anything uncertain counts as code: another event, a
# commit without two parents, a parent that wasn't fetched, a path not listed below.
set -euo pipefail

isDocsPath() {
  case "$1" in
    .claude/* | .cursor/* | docs/* | contributingGuides/*) ;;
    */*) return 1 ;; # Not *.md everywhere: a unit test reads src/languages/context/*.md.
    *.md) return 0 ;;
    *) return 1 ;;
  esac
  # By type as well, because the type check, the linter and the tests read a code file in these
  # folders like any other, and scripts/lint.sh runs a shell script from .claude/.
  case "$1" in
    *.md | *.mdc | *.png | *.jpg | *.jpeg | *.gif | *.webp | *.svg) return 0 ;;
    .claude/*.json | .claude/*.html | .claude/*.txt) return 0 ;; # Settings and notes for Claude.
    *) return 1 ;;
  esac
}

# The reason goes to the log, the answer to stdout.
answer() {
  echo "$2" >&2
  echo "$1"
  exit 0
}

if [[ "${GITHUB_EVENT_NAME:-}" != "pull_request" ]]; then
  answer true "Not a pull request, so every check runs."
fi

if ! git rev-parse --quiet --verify 'HEAD^2^{commit}' >/dev/null; then
  answer true "The checked out commit isn't a merge with both parents here, so every check runs."
fi

# --no-renames lists a moved file under its old name too: moving code into docs/ changes the code.
if ! FILES="$(git -c core.quotePath=false diff --name-only --no-renames 'HEAD^1' HEAD)"; then
  answer true "Couldn't compare with the base branch, so every check runs."
fi

if [[ -z "$FILES" ]]; then
  answer true "No changed files found, so every check runs."
fi

while IFS= read -r FILE; do
  if ! isDocsPath "$FILE"; then
    answer true "Changes more than docs: $FILE"
  fi
done <<<"$FILES"

answer false "Only docs and agent notes changed, which this check doesn't read."
