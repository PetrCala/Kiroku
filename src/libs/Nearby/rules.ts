import CONST from '@src/CONST';
import {getLastDrinkAddedTime} from '@libs/DataHandling';
import {isSessionPrivate} from '@libs/SessionVisibility';
import type {DrinkingSession, Preferences} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

/**
 * When nearby friends is on and when it does something
 * (docs/nearby-join.md, 3). Pure, so that the manager, the line on Home and the
 * settings screen all answer from the same rules.
 */

type NearbyPreferences =
  | Pick<Preferences, 'nearby_enabled' | 'nearby_device' | 'nearby_friends'>
  | undefined;

/**
 * Whether the user turned it on, on this device. An account can be signed in
 * on more devices, and on the others it counts as off (2.5).
 */
function isTurnedOnHere(
  preferences: NearbyPreferences,
  deviceID: string | null | undefined,
): boolean {
  return (
    preferences?.nearby_enabled === true &&
    !!deviceID &&
    preferences.nearby_device === deviceID
  );
}

/** Whether it's on, but on another device of the same account. */
function isTurnedOnElsewhere(
  preferences: NearbyPreferences,
  deviceID: string | null | undefined,
): boolean {
  return (
    preferences?.nearby_enabled === true &&
    !isTurnedOnHere(preferences, deviceID)
  );
}

/** Whether the user picked this friend. */
function isFriendPicked(
  preferences: NearbyPreferences,
  friendID: UserID,
): boolean {
  return preferences?.nearby_friends?.[friendID] === true;
}

/** The friends picked who are still friends. */
function getPickedFriendIDs(
  preferences: NearbyPreferences,
  friendIDs: UserID[],
): UserID[] {
  return friendIDs.filter(friendID => isFriendPicked(preferences, friendID));
}

/**
 * Until when a session takes part: three hours past its last drink, or past
 * its start while there is none. Undefined for one that takes no part at all,
 * because it isn't running or is private.
 */
function getTakesPartUntil(
  session: DrinkingSession | null | undefined,
): number | undefined {
  if (!session?.ongoing || !session.id || isSessionPrivate(session)) {
    return undefined;
  }
  const lastActivity = Math.max(
    getLastDrinkAddedTime(session) ?? 0,
    session.start_time,
  );
  return lastActivity + CONST.NEARBY.SESSION_ACTIVE_MS;
}

export {
  getPickedFriendIDs,
  getTakesPartUntil,
  isFriendPicked,
  isTurnedOnElsewhere,
  isTurnedOnHere,
};
