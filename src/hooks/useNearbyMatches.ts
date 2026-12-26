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
 * session is running, and without people the user has blocked. A match leaves
 * the list the moment it expires.
 *
 * An invite from the friend takes the card's place, but only while it waits. If
 * they take it back, the card is there again for the rest of its hour, or
 * inviting and withdrawing would be a way to leave nothing behind.
 *
 * Beyond that only the user's own doing takes a card away, and what they do
 * takes it out of the store (`answerMatch`). So a friend who isn't picked isn't
 * left out here: ending the friendship takes the pick along, and coming back
 * with an old invite link doesn't bring it back. Somebody who ends the
 * friendship looks like somebody whose session is over: the card stays, with
 * nothing left to do about it. Taking it away at that moment would tell the
 * user who did it.
 */
function useNearbyMatches(): NearbyFriendMatch[] {
  const matches = useSyncExternalStore(subscribe, getMatches);
  const {isOn, liveSessionID, friendIDs} = useNearbyFriends();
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
        !isBlocked(userData.blocked, friendID),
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
