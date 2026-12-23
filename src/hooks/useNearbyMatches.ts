import {useSyncExternalStore} from 'react';
import {useOnyx} from 'react-native-onyx';
import useCurrentUserData from '@hooks/useCurrentUserData';
import useNearbyFriends from '@hooks/useNearbyFriends';
import {getMatches, subscribe} from '@libs/Nearby/matchesStore';
import {getPendingSessionInvites} from '@libs/SessionInviteUtils';
import ONYXKEYS from '@src/ONYXKEYS';
import type {NearbyMatch} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

/** A friend who might be nearby, with what there is to show of them. */
type NearbyFriendMatch = {
  friendID: UserID;
  match: NearbyMatch;

  /** Absent while their profile isn't there. */
  displayName?: string;
  photoUrl?: string;
};

/**
 * The friends who might be nearby, newest first. Empty unless it's on here, a
 * session is running and the friend is still picked, and without anybody whose
 * session invite is waiting, because the invite takes the card's place. A match
 * leaves the list the moment it expires.
 */
function useNearbyMatches(): NearbyFriendMatch[] {
  const matches = useSyncExternalStore(subscribe, getMatches);
  const {isOn, liveSessionID, pickedFriendIDs} = useNearbyFriends();
  const userData = useCurrentUserData();
  const [userDataList] = useOnyx(ONYXKEYS.USER_DATA_LIST);

  if (!isOn || !liveSessionID) {
    return [];
  }
  const inviterIDs = getPendingSessionInvites(userData?.session_invites).map(
    invite => invite.invited_by,
  );
  return pickedFriendIDs
    .filter(friendID => !!matches[friendID] && !inviterIDs.includes(friendID))
    .map(friendID => {
      const profile = userDataList?.[friendID]?.profile;
      return {
        friendID,
        match: matches[friendID],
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
