#!/usr/bin/env bash
# Prints "false" when every file a pull request changed is one that no app build reads, and "true"
# otherwise. preDeploy.yml holds back the staging deploy on "false" only.
#
# Anything uncertain counts as an app change: a path not listed below, and a file list that can't
# be read or comes back incomplete. scripts/ is left out of the list on purpose, because installs,
# builds and the deploy itself run many of the files in it.
#
# Usage: GITHUB_REPOSITORY=<owner/repo> hasAppChanges.sh <pull request number>
set -euo pipefail

PR_NUMBER="${1:-}"

isNonAppPath() {
  case "$1" in
    .github/* | .claude/* | .cursor/* | docs/* | contributingGuides/*) return 0 ;;
    __tests__/* | __mocks__/* | e2e/* | jest/*) return 0 ;;
    */*) return 1 ;;
    *.md) return 0 ;; # Top level only: the line above takes every other folder.
    *) return 1 ;;
  esac
}

# The reason goes to the log, the answer to stdout.
answer() {
  echo "$2" >&2
  echo "$1"
  exit 0
}

if ! [[ "$PR_NUMBER" =~ ^[0-9]+$ ]]; then
  answer true "No merged pull request found, so this counts as an app change."
fi

API_PATH="repos/$GITHUB_REPOSITORY/pulls/$PR_NUMBER"

if ! EXPECTED_COUNT="$(gh api "$API_PATH" --jq '.changed_files')" ||
  ! FILES="$(gh api --paginate "$API_PATH/files?per_page=100" --jq '.[] | "\(.filename)\t\(.previous_filename // "")"')"; then
  answer true "Couldn't read the files of #$PR_NUMBER, so this counts as an app change."
fi

# GitHub lists at most 3000 files, so compare with the pull request's own count.
FILE_COUNT="$(grep -c . <<<"$FILES" || true)"
if [[ "$FILE_COUNT" == 0 || "$FILE_COUNT" != "$EXPECTED_COUNT" ]]; then
  answer true "Got $FILE_COUNT of ${EXPECTED_COUNT:-?} files of #$PR_NUMBER, so this counts as an app change."
fi

# A renamed file counts under its old name too: moving a file out of the app changes the app.
while IFS=$'\t' read -r FILE PREVIOUS_FILE; do
  for CHANGED_PATH in "$FILE" ${PREVIOUS_FILE:+"$PREVIOUS_FILE"}; do
    if ! isNonAppPath "$CHANGED_PATH"; then
      answer true "#$PR_NUMBER changes the app: $CHANGED_PATH"
    fi
  done
done <<<"$FILES"

answer false "None of the $FILE_COUNT files changed by #$PR_NUMBER are part of the app."
