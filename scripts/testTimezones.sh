#!/bin/bash

# Runs the unit tests (or only the files given) as if on a machine in each of these places. A test
# that passes because its machine happens to be in one place fails in another. See docs/timezones.md.

set -uo pipefail

# Around Prague, where most users are: the far west and the far east, an offset that isn't a whole
# hour, both hemispheres, and clocks that change at midnight (Santiago).
readonly TIMEZONES=(Europe/Prague America/Santiago Asia/Kathmandu Pacific/Auckland)

# A laptop short on memory gets fewer workers and more time per test, as in `bun run test`.
FLAGS=(--parallel=2 --timeout=30000)
if [[ -n "${CI:-}" ]]; then
    FLAGS=(--parallel)
fi

FAILED=()
for timezone in "${TIMEZONES[@]}"; do
    echo "== $timezone"
    TZ="$timezone" bun test "${FLAGS[@]}" "$@" || FAILED+=("$timezone")
done

if [[ ${#FAILED[@]} -gt 0 ]]; then
    echo "Failed in: ${FAILED[*]}"
    exit 1
fi
