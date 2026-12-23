import type {OnyxUpdate} from 'react-native-onyx';
import CONST from '@src/CONST';
import type {NearbyMatches} from '@src/types/onyx';

/**
 * The server speaks in updates of Onyx keys, and sends the matches as an update
 * of `nearbyMatches`. There is no such key here: these pick the matches out of a
 * list of updates, so that none of it reaches Onyx and the disk under it.
 */

function isNearbyUpdate(update: OnyxUpdate): boolean {
  return (update.key as string) === CONST.NEARBY.MATCHES_KEY;
}

/**
 * Whether a live update is the server's nudge that the matches have changed.
 * It names nobody; the app reads the list again to find out. The one place that
 * knows what the nudge looks like.
 */
function isNearbyNudge(updates: OnyxUpdate[] | undefined): boolean {
  return Array.isArray(updates) && updates.some(isNearbyUpdate);
}

/** The same updates without the matches, or the same list if it has none. */
function withoutNearbyUpdates(updates: OnyxUpdate[]): OnyxUpdate[] {
  return isNearbyNudge(updates)
    ? updates.filter(update => !isNearbyUpdate(update))
    : updates;
}

/**
 * The matches a list of updates carries, or undefined when it says nothing
 * about them. The server always sends the whole set.
 */
function getNearbyMatchesUpdate(
  updates: OnyxUpdate[],
): NearbyMatches | undefined {
  const update = updates.filter(isNearbyUpdate).at(-1);
  if (!update) {
    return undefined;
  }
  return (update.value ?? {}) as NearbyMatches;
}

export {getNearbyMatchesUpdate, isNearbyNudge, withoutNearbyUpdates};
