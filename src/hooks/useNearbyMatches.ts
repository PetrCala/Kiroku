import {useSyncExternalStore} from 'react';
import {useOnyx} from 'react-native-onyx';
import useCurrentUserData from '@hooks/useCurrentUserData';
import useNearbyFriends from '@hooks/useNearbyFriends';
import {isBlocked} from '@libs/BlockUtils';
import {asEnded, getMatches, subscribe} from '@libs/Nearby/matchesStore';
import {getPendingSessionInvites} from '@libs/SessionInviteUtils';
import ONYXKEYS from '@src/ONYXKEYS';
import type {NearbyMatch} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import {isEmptyObject} from '@src/types/utils/EmptyObject';

/** A friend who might be nearby, with what there is to show of them. */
type NearbyFriendMatch = {
  friendID: UserID;
  match: NearbyMatch;

  /** False once they have ended the friendship, by unfriending or blocking */
  isFriend: boolean;

  /** Absent while their profile isn't there. */
  displayName?: string;
  photoUrl?: string;
};

/**
 * The friends who might be nearby, newest first. Empty unless it's on here and a
 * session is running, and without friends who are no longer picked, people the
 * user has blocked and anybody whose session invite is waiting, because the
 * invite takes the card's place. A match leaves the list the moment it expires.
 *
 * Somebody who ends the friendship looks like somebody whose session is over:
 * the card stays for its hour, with nothing left to do about it. Taking it away
 * at that moment would tell the user who did it.
 */
function useNearbyMatches(): NearbyFriendMatch[] {
  const matches = useSyncExternalStore(subscribe, getMatches);
  const {isOn, liveSessionID, friendIDs, pickedFriendIDs} = useNearbyFriends();
  const userData = useCurrentUserData();
  const [userDataList] = useOnyx(ONYXKEYS.USER_DATA_LIST);

  // Until the user's own data is here, nobody would look like a friend.
  if (!isOn || !liveSessionID || isEmptyObject(userData)) {
    return [];
  }
  const inviterIDs = getPendingSessionInvites(userData?.session_invites).map(
    invite => invite.invited_by,
  );
  return Object.entries(matches)
    .filter(
      ([friendID]) =>
        !inviterIDs.includes(friendID) &&
        !isBlocked(userData.blocked, friendID) &&
        (pickedFriendIDs.includes(friendID) || !friendIDs.includes(friendID)),
    )
    .map(([friendID, match]) => {
      const profile = userDataList?.[friendID]?.profile;
      const isFriend = friendIDs.includes(friendID);
      return {
        friendID,
        match: isFriend ? match : asEnded(match),
        isFriend,
        // An empty name is as good as none.
        displayName: (profile?.display_name ?? '').trim() || undefined,
        photoUrl: profile?.photo_url,
      };
    })
    .sort((a, b) =>
      a.match.at === b.match.at
        ? a.friendID.localeCompare(b.friendID)
        : b.match.at - a.match.at,
    );
}

/** The matches the user hasn't answered: having asked to join is an answer. */
function useWaitingNearbyMatches(): NearbyFriendMatch[] {
  return useNearbyMatches().filter(({match}) => !match.asked_by_me);
}

export default useNearbyMatches;
export {useWaitingNearbyMatches};
export type {NearbyFriendMatch};
