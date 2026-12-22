#!/bin/bash
#
# PostToolUse hook: formats the file an Edit or Write has just touched.
#
# Runs `bun fmt`. Where Bun is missing or older than 1.5.0 it falls back to the
# Prettier in node_modules, an older version that lays out some files differently.
#
# Wired in .claude/settings.json. To try it by hand:
#   echo '{"tool_input":{"file_path":"src/App.tsx"}}' | .claude/scripts/format-edited-file.sh

# shellcheck source=bun-version.sh
. "$(dirname "${BASH_SOURCE[0]}")/bun-version.sh"

FILE=$(jq -r '.tool_input.file_path')
[ -f "$FILE" ] || exit 0

if bun_has_own_tools; then
    exec bun fmt --no-script --ignore-unknown "$FILE"
fi
if [ -x node_modules/.bin/prettier ]; then
    exec node_modules/.bin/prettier --write --ignore-unknown "$FILE"
fi
echo "$FILE wasn't formatted: that needs Bun 1.5.0 or later on PATH, or Prettier in node_modules." >&2
exit 1
