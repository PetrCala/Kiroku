import {useOnyx} from 'react-native-onyx';
import {filterBlockedUsers} from '@libs/BlockUtils';
import {useFirebase} from '@context/global/FirebaseContext';
import {objKeys} from '@libs/DataHandling';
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
   * forgotten.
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
  const isSessionRecent = useIsBefore(getTakesPartUntil(session));

  const friendIDs = filterBlockedUsers(
    objKeys(userData?.friends),
    userData?.blocked,
  );
  const pickedFriendIDs = getPickedFriendIDs(preferences, friendIDs);
  // Until it's known what is owed, the preferences may say "on" for something
  // the user has turned off.
  const isOn =
    isAvailable &&
    owedMetadata.status !== 'loading' &&
    isTurnedOnHere(preferences, deviceID);

  return {
    isAvailable,
    isOn,
    isOnElsewhere: isAvailable && isTurnedOnElsewhere(preferences, deviceID),
    friendIDs,
    pickedFriendIDs,
    liveSessionID: session?.ongoing ? session.id : undefined,
    takesPart: isOn && isSessionRecent && pickedFriendIDs.length > 0,
    isTurnOffOwed: serverPreferences !== undefined && isTurnOffOwed(owed),
  };
}

export default useNearbyFriends;
