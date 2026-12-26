import {useEffect, useSyncExternalStore} from 'react';
import {useOnyx} from 'react-native-onyx';
import {filterBlockedUsers} from '@libs/BlockUtils';
import {useFirebase} from '@context/global/FirebaseContext';
import {objKeys} from '@libs/DataHandling';
import {
  getDeviceHash,
  loadDeviceHash,
  subscribeToDeviceHash,
} from '@libs/Nearby/deviceHash';
import {
  getPickedFriendIDs,
  getTakesPartUntil,
  isTurnOffOwed,
  isTurnedOnElsewhere,
  isTurnedOnHere,
  withoutOwedTurnOffs,
} from '@libs/Nearby/rules';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSessionId} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import useCurrentUserData from './useCurrentUserData';
import useCurrentUserPreferences from './useCurrentUserPreferences';
import useIsBefore from './useIsBefore';
import useNearbyFriendsEnabled from './useNearbyFriendsEnabled';

type NearbyFriendsState = {
  /** The feature is there at all (its flags). Nothing shows without it. */
  isAvailable: boolean;

  /**
   * False for a moment after a launch, until it's known whether this is the
   * device it's on for. Everything reads as off until then, so whatever would
   * show "off" to the user waits for this.
   */
  isReady: boolean;

  /** The user turned it on, on this device */
  isOn: boolean;

  /** It's on, but for another device of this account */
  isOnElsewhere: boolean;

  /** The user's friends, picked or not */
  friendIDs: UserID[];

  /** The ones they picked */
  pickedFriendIDs: UserID[];

  /** The user's own live session, whether or not it takes part */
  liveSessionID: DrinkingSessionId | undefined;

  /**
   * Everything but the system permission says that a square may be sent: it's on
   * here, somebody is picked, and the live session is neither private nor
   * forgotten, nor one the server refused to start.
   */
  takesPart: boolean;

  /**
   * Something was turned off that the server may not know about yet, and there
   * is a signed-in user with their preferences to settle it for. It already
   * counts as off in the rest of this.
   */
  isTurnOffOwed: boolean;
};

/** Where the user stands with nearby friends (docs/nearby-join.md, 3). */
function useNearbyFriends(): NearbyFriendsState {
  const isAvailable = useNearbyFriendsEnabled();
  const {auth} = useFirebase();
  const userID = auth.currentUser?.uid;
  const serverPreferences = useCurrentUserPreferences();
  const [allOwed, owedMetadata] = useOnyx(ONYXKEYS.NEARBY_OWED_TURN_OFFS);
  const owed = userID ? allOwed?.[userID] : undefined;
  const preferences = withoutOwedTurnOffs(serverPreferences, owed);
  const userData = useCurrentUserData();
  const [deviceID] = useOnyx(ONYXKEYS.DEVICE_ID);
  const [session] = useOnyx(ONYXKEYS.ONGOING_SESSION_DATA);
  const [refusedSessionID, refusedMetadata] = useOnyx(
    ONYXKEYS.REFUSED_LIVE_SESSION,
  );
  const deviceHash = useSyncExternalStore(subscribeToDeviceHash, getDeviceHash);
  // With it off there is nothing to compare. An install gets its id at its
  // first launch, which may come after this.
  const needsDeviceHash = isAvailable && preferences?.nearby_enabled === true;
  useEffect(() => {
    if (!needsDeviceHash || !deviceID) {
      return;
    }
    loadDeviceHash();
  }, [needsDeviceHash, deviceID]);
  const isSessionRecent = useIsBefore(getTakesPartUntil(session));
  // Until it's known which one that is, it may be this one.
  const isMaybeRefused =
    refusedMetadata.status === 'loading' || refusedSessionID === session?.id;

  const friendIDs = filterBlockedUsers(
    objKeys(userData?.friends),
    userData?.blocked,
  );
  const pickedFriendIDs = getPickedFriendIDs(preferences, friendIDs);
  // Until it's known what is owed, the preferences may say "on" for something
  // the user has turned off.
  const isOwedKnown = owedMetadata.status !== 'loading';
  const isOn =
    isAvailable && isOwedKnown && isTurnedOnHere(preferences, deviceHash);

  return {
    isAvailable,
    isReady: isOwedKnown && (!needsDeviceHash || deviceHash !== undefined),
    isOn,
    isOnElsewhere: isAvailable && isTurnedOnElsewhere(preferences, deviceHash),
    friendIDs,
    pickedFriendIDs,
    liveSessionID: session?.ongoing ? session.id : undefined,
    takesPart:
      isOn && isSessionRecent && !isMaybeRefused && pickedFriendIDs.length > 0,
    isTurnOffOwed: serverPreferences !== undefined && isTurnOffOwed(owed),
  };
}

export default useNearbyFriends;
