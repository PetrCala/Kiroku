# Sourced by the hook scripts in this folder.

# `bun check` and `bun fmt` came with Bun 1.5.0. An older Bun would look for a
# package.json script of that name instead.
bun_has_own_tools() {
    local major minor
    IFS=. read -r major minor _ < <(bun --version 2>/dev/null)
    [ "${major:-0}" -gt 1 ] || { [ "${major:-0}" -eq 1 ] && [ "${minor:-0}" -ge 5 ]; }
}
