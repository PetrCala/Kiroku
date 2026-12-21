import {useIsFocused} from '@react-navigation/native';
import {useCallback, useEffect, useRef} from 'react';
import FriendsOpenMetrics from '@libs/FriendsOpenMetrics';
import type {ProfileList} from '@src/types/onyx';
import type {UserArray} from '@src/types/onyx/OnyxCommon';
import {isEmptyObject} from '@src/types/utils/EmptyObject';

/**
 * Rows that count as the first screenful for the `friends_open` trace: about
 * what a phone shows, and the same bound as the placeholder rows. Rows below it
 * load their avatars too, but the trace does not wait for them.
 */
const FIRST_SCREEN_ROWS = 10;

type FriendsOpenRows = {
  /** The list is showing placeholders. */
  isLoading: boolean;
  /** The users in the order rendered, windowed (index 0 is the top row). */
  displayedUserIDs: UserArray;
  profileList: ProfileList;
  /** How many friends the list was given, before any search narrows it. */
  totalUsers: number;
};

/**
 * Stamps the running `friends_open` trace as the list reaches the screen: the
 * placeholders, the first real rows, and the first screenful of avatars.
 * Returns `settleAvatar`, which the rows of the first screenful (those with an
 * index under `FIRST_SCREEN_ROWS`) call with their user when the avatar has
 * settled. It never changes, so handing it to rows adds no renders.
 *
 * The marks go out from an effect that runs whenever the screen comes into
 * focus, so a repeat open of a list that is already mounted (and whose rows and
 * avatars are already there) is stamped too. A mark the trace already has is
 * ignored, so re-running the effect as the list changes is harmless.
 */
function useFriendsOpenRows({
  isLoading,
  displayedUserIDs,
  profileList,
  totalUsers,
}: FriendsOpenRows) {
  const firstScreen = displayedUserIDs
    .slice(0, FIRST_SCREEN_ROWS)
    .filter(userID => !isEmptyObject(profileList[userID]));
  // An empty friend list has no rows to wait for: it is done when it shows.
  const hasRows = firstScreen.length > 0 || (!isLoading && totalUsers === 0);
  // Only a row with a photo has an avatar to wait for.
  const withPhoto = firstScreen.filter(
    userID => !!profileList[userID]?.photo_url,
  );

  const withPhotoRef = useRef(withPhoto);
  const settledRef = useRef<Set<string> | null>(null);
  const totalUsersRef = useRef(totalUsers);
  useEffect(() => {
    withPhotoRef.current = withPhoto;
    totalUsersRef.current = totalUsers;
  });

  const markAvatarsIfSettled = useCallback(() => {
    const settled = settledRef.current;
    if (withPhotoRef.current.every(userID => settled?.has(userID))) {
      FriendsOpenMetrics.mark('avatars_loaded');
    }
  }, []);

  const isFocused = useIsFocused();
  useEffect(() => {
    if (!isFocused) {
      return;
    }
    if (isLoading) {
      FriendsOpenMetrics.mark('skeleton_committed');
      return;
    }
    if (hasRows) {
      FriendsOpenMetrics.setAttributes({friends: totalUsersRef.current});
      FriendsOpenMetrics.mark('rows_committed');
      // Avatars that settled before the rows were stamped, or in an earlier
      // open of this mounted list, are done already.
      markAvatarsIfSettled();
    }
  }, [isFocused, isLoading, hasRows, markAvatarsIfSettled]);

  const settleAvatar = useCallback(
    (userID: string) => {
      const settled = settledRef.current ?? new Set<string>();
      settled.add(userID);
      settledRef.current = settled;
      markAvatarsIfSettled();
    },
    [markAvatarsIfSettled],
  );

  return {settleAvatar};
}

export {FIRST_SCREEN_ROWS};
export default useFriendsOpenRows;
