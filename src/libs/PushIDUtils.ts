/**
 * The push ID alphabet, and reading a push ID back. Kept apart from
 * `generatePushID`, which needs the native random source, so code that only
 * reads IDs doesn't load it.
 */

// Modeled after the Firebase JS SDK. The ordering of this alphabet is load-bearing:
// ASCII '-' < digits < uppercase < '_' < lowercase, so lexicographic string order
// equals chronological order.
const PUSH_CHARS =
  '-0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz';

/** Length of a push ID: 8 time characters, then 12 random ones. */
const PUSH_ID_LENGTH = 20;

/** How many leading characters encode the time. */
const PUSH_ID_TIME_LENGTH = 8;

/**
 * When a push ID was minted (ms since the epoch), read back from its first 8
 * characters, or `undefined` when `id` isn't one. A session id is minted when
 * the session starts, so this is its start time when nothing else says so.
 */
function getPushIDTime(id: string): number | undefined {
  if (id.length !== PUSH_ID_LENGTH) {
    return undefined;
  }
  let time = 0;
  for (let i = 0; i < PUSH_ID_TIME_LENGTH; i++) {
    const digit = PUSH_CHARS.indexOf(id.charAt(i));
    if (digit < 0) {
      return undefined;
    }
    time = time * PUSH_CHARS.length + digit;
  }
  return time;
}

export {getPushIDTime, PUSH_CHARS};
