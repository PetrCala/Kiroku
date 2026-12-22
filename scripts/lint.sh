#!/bin/bash

# Lint with `bun lint`, which reads eslint.config.mjs and runs the same rules as
# ESLint in a fraction of the time and memory. Delegate target selection to the
# caller:
#
#   ./scripts/lint.sh                      -> lint the whole repo
#   ./scripts/lint.sh src/foo.ts ...       -> lint just the given paths
#   ./scripts/lint.sh --show-warnings ...  -> print warnings too, not only errors
#
# Any other flag is passed on (`bun lint --help --all` lists them). These two
# maintain the baseline of old violations, `eslint-suppressions.json`:
#
#   ./scripts/lint.sh src/foo.ts --prune-suppressions         -> after fixing an old violation
#   ./scripts/lint.sh src/foo.ts --suppress-rule no-console   -> tolerate the file's current ones
#
# A baseline entry that no longer matches fails the run (exit 2), so the file
# only shrinks. Entries for files that aren't linted in a run stay as they are.
#
# Where Bun is missing or older than 1.5.0 this runs scripts/eslint.sh on the
# files you name. It takes the same arguments and reads the same config and
# baseline. For the whole repo it stops outside CI, because ESLint needs about
# 3 GB there: `npm run lint-eslint` starts that on purpose.

set -euo pipefail

SCRIPTS_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" &>/dev/null && pwd)"
readonly SCRIPTS_DIR

# shellcheck source=../.claude/scripts/bun-version.sh
source "${SCRIPTS_DIR}/../.claude/scripts/bun-version.sh"

# An older Bun would take `bun lint` for the package.json script, which is this file.
if ! bun_has_own_tools; then
    NAMED=false
    for ARG in "$@"; do
        [[ -e "$ARG" ]] || continue # a flag, or a flag's value
        NAMED=true
        if [[ "$ARG" -ef "${SCRIPTS_DIR}/.." ]]; then
            NAMED=false
            break
        fi
    done
    if [[ "$NAMED" == "false" && -z "${CI:-}" ]]; then
        echo "lint.sh: Bun 1.5.0 or later isn't on PATH, and without it the whole repo needs ESLint and about 3 GB of memory." >&2
        echo "Name the files to lint, install Bun, or start ESLint yourself: npm run lint-eslint" >&2
        exit 2
    fi
    echo "lint.sh: Bun 1.5.0 or later isn't on PATH, running ESLint instead." >&2
    exec "${SCRIPTS_DIR}/eslint.sh" "$@"
fi

QUIET=(--quiet)
ARGS=()
for ARG in "$@"; do
    case "$ARG" in
        --no-cache) ;; # an eslint.sh flag; `bun lint` keeps no cache
        --show-warnings) QUIET=() ;;
        *) ARGS+=("$ARG") ;;
    esac
done
if [[ "${#ARGS[@]}" -eq 0 ]]; then
    ARGS=(.)
fi

# The `+` form keeps macOS's bash 3.2 from calling an empty array unbound.
exec bun lint --no-script --no-warn-ignored ${QUIET[@]+"${QUIET[@]}"} "${ARGS[@]}"
