/** The screen of a friend who might be nearby, whose path names the friend. */
const NEARBY_FRIEND = /^(\/?nearby\/)[^/?#]+/;

/**
 * A path as it may be logged. That a friend is nearby is said to nobody but the
 * user (docs/nearby-join.md, 4.4), so that screen goes in without their id.
 */
function getLoggablePath(path: string): string {
  return path.replace(NEARBY_FRIEND, '$1:friendID');
}

export default getLoggablePath;
