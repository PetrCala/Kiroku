import {useEffect, useRef} from 'react';
import {isFriendLive} from '@libs/FriendListUtils';
import {openFriendPreferences} from '@userActions/Preferences';
import type {UserStatusList} from '@src/types/onyx';
import type {UserArray, UserID} from '@src/types/onyx/OnyxCommon';

/** Joins the live friends' ids into the effect's key; ids never contain it. */
const KEY_SEPARATOR = ',';

/**
 * Reads the preferences of the friends who are in a session right now, so
 * their rows can count the session in units by their own factors: the same
 * number the friend sees. The friend list's batch read carries no
 * preferences, and only these few rows need them.
 *
 * One read per live friend per mount, saved or not, so a friend who changed
 * their factors is caught up with. The result lands in `USER_DATA_LIST`,
 * where `useFriendsData` picks it up. Offline the read is dropped and the row
 * shows what is saved, or no number.
 */
function useLiveFriendPreferences(
  friendIDs: UserArray,
  userStatusList: UserStatusList,
): void {
  const requestedRef = useRef(new Set<UserID>());
  const liveKey = friendIDs
    .filter(userID => isFriendLive(userStatusList[userID]))
    .sort()
    .join(KEY_SEPARATOR);

  useEffect(() => {
    if (liveKey === '') {
      return;
    }
    for (const userID of liveKey.split(KEY_SEPARATOR)) {
      if (!requestedRef.current.has(userID)) {
        requestedRef.current.add(userID);
        openFriendPreferences(userID).catch(() => {
          // Let the next mount try again.
          requestedRef.current.delete(userID);
        });
      }
    }
  }, [liveKey]);
}

export default useLiveFriendPreferences;
