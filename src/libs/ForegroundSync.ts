import Onyx from 'react-native-onyx';
import ONYXKEYS from '@src/ONYXKEYS';

/**
 * Whether the app has heard from the server since it came to the front: since
 * it was launched, since it returned from the background, and on web since the
 * page was loaded or its tab got focus (`addCameToFrontListener`). What is
 * stored on the device can be hours old at that moment, and nothing about the
 * data itself says so.
 *
 * `true` promises one thing: an answer was applied that has everything the server
 * had at some moment after the app came to the front.
 *
 * It doesn't promise more:
 *
 * - It says nothing about what happened since. Later changes come as realtime
 *   pushes, which can fail to arrive. And a push that overtakes an answer put
 *   together before it is undone when that answer is applied.
 * - It says nothing about what this device still has to send.
 * - It is about the stored data. What the app works out from it can be a moment
 *   behind: the live session goes a tick after the stored copy says it was ended
 *   (`DrinkingSession.clearLiveBufferOfEndedSession`), or stays while it holds
 *   a drink the server doesn't have. Look at both copies.
 *
 * `false` means "not that we know". It stays that way with no connection, when
 * the request fails, and while the answer waits. It waits when an answer shows
 * a gap in the updates: nothing is applied then until what is missing has been
 * fetched, and the stamp comes in with the data. The answer to a request made
 * before the app came to the front never counts, although it may be newer. So
 * don't wait for `true` without a limit.
 *
 * To act on a return, follow this (`subscribe`,
 * `useHasSyncedSinceCameToFront`): it turns `false` on the return, and `true`
 * after it. A listener of your own for the return can run before the one here,
 * and would still read the `true` from before.
 *
 * It's still `false` when the app comes back a second time and nothing was
 * answered in between. What has to start over then goes by `getReturnCount`.
 */

// The launch is the first time. `actions/Reconnect` loads this file, so it has the
// time before the first `app/open` is asked for.
let cameToFrontAt = Date.now();

let returnCount = 0;

let syncedAsOf: number | undefined;

const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach(listener => listener());
}

Onyx.connectWithoutView({
  key: ONYXKEYS.SYNCED_AS_OF,
  callback: value => {
    syncedAsOf = value ?? undefined;
    notify();
  },
});

/**
 * The app has just come back to the front. Call it before asking the server for
 * what was missed: only a request made from here on counts.
 */
function markCameToFront(): void {
  cameToFrontAt = Date.now();
  returnCount += 1;
  // Comparing the two isn't enough if the clock was set back meanwhile.
  syncedAsOf = undefined;
  notify();
}

function hasSyncedSinceCameToFront(): boolean {
  return syncedAsOf !== undefined && syncedAsOf >= cameToFrontAt;
}

/** How many times the app has come back to the front. 0 since the launch. */
function getReturnCount(): number {
  return returnCount;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export {getReturnCount, hasSyncedSinceCameToFront, markCameToFront, subscribe};
