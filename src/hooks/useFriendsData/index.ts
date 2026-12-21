import {useFocusEffect} from '@react-navigation/native';
import React, {useRef, useState} from 'react';
import {useOnyx} from 'react-native-onyx';
import useFriendsOpenGate from '@hooks/useFriendsOpenGate';
import useNetwork from '@hooks/useNetwork';
import FriendsOpenMetrics from '@libs/FriendsOpenMetrics';
import * as Profile from '@userActions/Profile';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinksToUnits, ProfileList, UserStatusList} from '@src/types/onyx';
import type {UserArray, UserID} from '@src/types/onyx/OnyxCommon';

/** Joins the friend ids into the set key; user ids never contain it. */
const FRIEND_KEY_SEPARATOR = ',';

type UseFriendsDataReturn = {
  /** Profile map for `friendIDs`, read back from `USER_DATA_LIST`. */
  profileList: ProfileList;
  /** Status map for `friendIDs`, read back from `USER_DATA_LIST` (denied/hidden
   *  friends have no entry; the server evicts their status to `null`). */
  userStatusList: UserStatusList;
  /** Each friend's own drink-to-unit factors, for the friends whose
   *  preferences are saved. This hook doesn't read them: the feed, a friend's
   *  profile and `useLiveFriendPreferences` do. */
  drinksToUnitsList: Record<UserID, DrinksToUnits>;
  /** Cold-load gate: true only while no friend's status is saved yet and
   *  this mount's first read is still pending (bounded by
   *  `TIMING.FRIENDS_COLD_SYNC_TIMEOUT`). A saved list never gates, and
   *  offline neither does a saved profile. Never
   *  flips back to true for a background refresh, so a rendered list never
   *  blanks back to placeholders. */
  isLoading: boolean;
};

/**
 * Single source of truth for a friend list's profile + presence data.
 *
 * Fires ONE combined batched read (`Profile.fetchUsersData` →
 * `GET /v1/users/batch?fields=profile,status`) for the whole friend set and
 * reads the result back from the shared `USER_DATA_LIST` Onyx cache the read
 * merges into. The read repeats on screen focus so presence stays fresh; a
 * request token makes the loading gate latest-wins so a stale refresh can't
 * flip it out of turn.
 *
 * Freshness policy: stale-while-revalidate. `USER_DATA_LIST` persists across
 * app restarts, so when any friend's status is saved the list paints from it
 * at once, on the first open of an app run too, and the read refreshes it in
 * the background. Offline, any saved profile paints at once too, since the
 * read is discarded. The list keeps its order for the whole visit
 * (`UserListComponent` freezes it), so fresh statuses landing under the reader
 * update rows in place instead of reshuffling them. Only with nothing saved
 * does `isLoading` hold until the read settles, bounded by
 * `TIMING.FRIENDS_COLD_SYNC_TIMEOUT`. Offline, reads are discarded rather than
 * queued; the reconnect handler refreshes in place.
 *
 * This replaces the friend list's previous TWO separate fetches (one profile,
 * one status) AND the duplicate `useProfileList` instance, collapsing the
 * Social screen's friend-list fan-out to a single request.
 *
 * @param friendIDs The friends to resolve. Any array: the reads key on the
 *   ids it holds, never on its identity, so a caller may derive it afresh on
 *   every render.
 */
function useFriendsData(friendIDs: UserArray): UseFriendsDataReturn {
  const [userDataList] = useOnyx(ONYXKEYS.USER_DATA_LIST);
  const [hasResolvedInitial, setHasResolvedInitial] = useState<boolean>(false);

  // Latest-wins request token. A stale on-focus refresh that resolves after a
  // newer one must not flip the cold-load gate.
  const currentTokenRef = useRef(0);

  // The friend set as one string. The focus effect below keys on it rather
  // than on `friendIDs`: callers derive that array at render time, so it can
  // be new on every render, and React Navigation re-runs a focus effect
  // whenever its callback changes while the screen is focused. Keyed on the
  // array, every re-render of the open list (a read's response landing, the
  // gate releasing, a search keystroke) fired another batch read, and the
  // latest-wins token then held the first-open gate for the newest one.
  const friendKey = [...friendIDs].sort().join(FRIEND_KEY_SEPARATOR);

  // Re-issue the batched read when connectivity resumes. `fetchUsersData` goes
  // through `makeRequestWithSideEffects`, which DISCARDS a read while offline
  // instead of queueing it (unlike `API.write`), and the focus effect only
  // runs again on a tab switch. Reading here too, under the same latest-wins
  // token, refreshes `USER_DATA_LIST` in place when the device comes back
  // online on this screen, and opens the gate if it was still holding.
  const {isOffline} = useNetwork({
    onReconnect: () => {
      if (friendIDs.length === 0) {
        return;
      }
      const token = ++currentTokenRef.current;
      FriendsOpenMetrics.mark('request_start');
      Profile.fetchUsersData(friendIDs)
        .finally(() => {
          FriendsOpenMetrics.mark('request_end');
          if (token === currentTokenRef.current) {
            setHasResolvedInitial(true);
          }
        })
        .catch(() => undefined);
    },
  });

  // Derive the per-friend profile + status maps from the shared cache. Left
  // unmemoized on purpose: the React Compiler handles it; manual memoization is
  // disallowed (CLEAN-REACT-0).
  const profileList: ProfileList = {};
  const userStatusList: UserStatusList = {};
  const drinksToUnitsList: Record<UserID, DrinksToUnits> = {};
  for (const userID of friendIDs) {
    const entry = userDataList?.[userID];
    if (entry?.profile) {
      profileList[userID] = entry.profile;
    }
    if (entry?.user_status) {
      userStatusList[userID] = entry.user_status;
    }
    if (entry?.preferences?.drinks_to_units) {
      drinksToUnitsList[userID] = entry.preferences.drinks_to_units;
    }
  }

  // A saved list paints at once, whatever its age; only an empty cache waits
  // for this mount's first read (or its timeout). Saved means a friend's
  // status is there, which only this read writes: other screens save friends'
  // profiles without statuses (Home reads names and avatars only), and a list
  // painted from those would have nothing to order by.
  const hasSavedList = friendIDs.some(
    userID => !!userDataList?.[userID]?.user_status,
  );
  // Offline, any saved profile paints at once: the read is discarded, so
  // nothing better can arrive, and names beat skeletons. With no statuses
  // the list keeps the order the saved data gives (it only fixes an order
  // once there is a status to sort by).
  const hasSavedProfile = friendIDs.some(
    userID => !!userDataList?.[userID]?.profile,
  );
  const isLoading =
    friendIDs.length > 0 &&
    !hasSavedList &&
    !hasResolvedInitial &&
    !(isOffline && hasSavedProfile);
  // Latch: once the list has painted friends on this mount, the gate stays
  // open. Without it, saved profiles painted offline would blank back to
  // skeletons the moment the device comes online with the read still pending.
  // Set during render (React's pattern for state that follows props), so no
  // frame shows the gate closing again. An empty set never latches: see the
  // focus effect below.
  if (friendIDs.length > 0 && !isLoading && !hasResolvedInitial) {
    setHasResolvedInitial(true);
  }
  const {traceRead} = useFriendsOpenGate({
    isLoading,
    hasSavedList,
    isOffline,
    friendCount: friendIDs.length,
  });

  useFocusEffect(
    React.useCallback(() => {
      if (friendKey === '') {
        // Nothing to fetch yet. Don't touch the cold gate here: `isLoading`
        // already returns false for an empty set, and resolving it now would
        // poison the gate for the transient `friends=[]` render that precedes
        // the real list (suppressing the skeletons when the friends arrive).
        return;
      }
      const ids = friendKey.split(FRIEND_KEY_SEPARATOR);
      const token = ++currentTokenRef.current;
      // Bounded wait: with nothing saved, a slow read releases the gate after
      // a few seconds rather than holding skeletons indefinitely; the rows
      // fill in when the read lands. Once the gate is open (a saved list, a
      // revisit), opening it again changes nothing.
      const timeoutID = setTimeout(() => {
        if (token === currentTokenRef.current) {
          FriendsOpenMetrics.setAttributes({released_by: 'timeout'});
          setHasResolvedInitial(true);
        }
      }, CONST.TIMING.FRIENDS_COLD_SYNC_TIMEOUT);
      const endRead = traceRead();
      Profile.fetchUsersData(ids)
        .finally(() => {
          endRead();
          // Settling, success or failure, opens the gate: a failed read
          // degrades to whatever is saved. Data self-heals via the on-focus
          // and reconnect refreshes.
          clearTimeout(timeoutID);
          if (token === currentTokenRef.current) {
            setHasResolvedInitial(true);
          }
        })
        // Non-2xx reads reject (see the API error pipeline); the gate is
        // already released in `finally`, so swallow to avoid an unhandled
        // rejection.
        .catch(() => undefined);
      return () => clearTimeout(timeoutID);
    }, [friendKey, traceRead]),
  );

  return {profileList, userStatusList, drinksToUnitsList, isLoading};
}

export default useFriendsData;
