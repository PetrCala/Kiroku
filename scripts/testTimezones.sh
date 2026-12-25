#!/bin/bash

# Runs the unit tests (or only the files given) as if on a machine in each of these places. A test
# that passes because its machine happens to be in one place fails in another. See docs/timezones.md.

set -uo pipefail

# Around Prague, where most users are: the far west and the far east, an offset that isn't a whole
# hour, both hemispheres, and clocks that change at midnight (Santiago). CI has the same list, in
# .github/workflows/test.yml.
readonly TIMEZONES=(Europe/Prague America/Santiago Asia/Kathmandu Pacific/Auckland)

FAILED=()
for timezone in "${TIMEZONES[@]}"; do
    echo "== $timezone"
    # Few workers and more time per test, for a laptop short on memory, as in `bun run test`.
    TZ="$timezone" bun test --parallel=2 --timeout=30000 "$@" || FAILED+=("$timezone")
done

if [[ ${#FAILED[@]} -gt 0 ]]; then
    echo "Failed in: ${FAILED[*]}"
    exit 1
fi
