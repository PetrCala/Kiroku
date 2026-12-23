/**
 * Run something that only counts. Its callers are adding a drink, signing in or
 * moving between screens, and a lost count is better than breaking any of that.
 */
function quietly(count: () => void) {
  try {
    count();
  } catch {
    // Not logged either: a counter that fails on every drink would fill the log.
  }
}

export default quietly;
