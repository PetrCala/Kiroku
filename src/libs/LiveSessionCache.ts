import isPlainObject from 'lodash/isPlainObject';
import Onyx from 'react-native-onyx';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession, DrinkingSessionId} from '@src/types/onyx';

/**
 * The live session as the next tap has to see it: `ONGOING_SESSION_DATA`,
 * readable at once.
 *
 * Onyx passes a write around a moment after it is made, and later still while
 * the JS thread is busy. A tap that built on that value would drop the taps
 * just before it. So whoever writes the live buffer writes here as well, in the
 * same go: the edit actions through `set`, and what changes the buffer without
 * a tap through `patch` (a drink someone else logged for the user, a change the
 * server refused).
 */

let liveSession: DrinkingSession | undefined;

// eslint-disable-next-line rulesdir/no-onyx-connect -- module-scope wiring; a tap reads this synchronously and has no React context to hang a useOnyx on
Onyx.connect({
  key: ONYXKEYS.ONGOING_SESSION_DATA,
  callback: value => {
    // For the session we already track, the copy here is always at least as
    // fresh as this notification, since every write to it lands here first. The
    // notification can be delayed while the JS thread is busy persisting, and
    // it may carry an OLDER snapshot of our own in-flight writes. Adopting it
    // would regress the edit buffer mid-burst and drop/scramble taps. So only
    // react here to a brand-new session (start / cross-device first arrival / id
    // change) or a clear (finalize/discard).
    if (value && liveSession?.id === value.id) {
      return;
    }
    liveSession = value ?? undefined;
  },
});

function get(): DrinkingSession | undefined {
  return liveSession;
}

function set(session: DrinkingSession | undefined): void {
  liveSession = session;
}

/** `value` with `change` merged into it the way Onyx does: a `null` removes. */
function merge(value: unknown, change: unknown): unknown {
  if (!isPlainObject(change)) {
    return change;
  }
  const merged: Record<string, unknown> = isPlainObject(value)
    ? {...(value as Record<string, unknown>)}
    : {};
  Object.entries(change as Record<string, unknown>).forEach(([key, part]) => {
    if (part === null) {
      delete merged[key];
    } else if (part !== undefined) {
      merged[key] = merge(merged[key], part);
    }
  });
  return merged;
}

/**
 * Merge into the live session what is being merged into the stored one. Nothing
 * happens when another session is live, or none: this one has just been taken
 * out of the buffer, and must not come back in pieces.
 */
function patch(
  sessionId: DrinkingSessionId,
  change: Record<string, unknown>,
): void {
  if (liveSession?.id !== sessionId) {
    return;
  }
  liveSession = merge(liveSession, change) as DrinkingSession;
}

export {get, patch, set};
