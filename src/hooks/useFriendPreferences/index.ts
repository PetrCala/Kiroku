import * as Preferences from '@libs/actions/Preferences';
import getFriendReadStatus from '@libs/getFriendReadStatus';
import type {
  FriendReadStatus,
  SettledFriendRead,
} from '@libs/getFriendReadStatus';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Preferences as PreferencesType} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import {useEffect, useState} from 'react';
import {useOnyx} from 'react-native-onyx';
import useIsFriend from '@hooks/useIsFriend';
import useNetwork from '@hooks/useNetwork';

type UseFriendPreferencesReturn = {
  /** The friend's rendering preferences, or `undefined` until loaded / when the
   *  server denies access (a denied/hidden read evicts the key — Kiroku #786). */
  preferences: PreferencesType | undefined;
  /** True until this user's read settles. `false` for an empty `userID` (the
   *  self branch of screens that show both). */
  isLoading: boolean;
  /** Tells preferences the server keeps back (`answered`, and there are none)
   *  from those that aren't here yet or couldn't be read. */
  readStatus: FriendReadStatus;
  /** Reads them again. */
  retry: () => void;
};

/**
 * Read a FRIEND's rendering preferences (units/colors) through the
 * privacy-enforced `GET /v1/users/:uid/preferences` API — previously a direct
 * Firebase RTDB read via `useFetchData(['preferences'])`. The server gates the
 * read (friends + visibility) and delivers the prefs into
 * `userDataList[userID].preferences`, which this hook reads back via Onyx; a
 * denied/hidden read evicts that key so `preferences` becomes `undefined` the
 * moment access is lost. An empty `userID` is a no-op.
 *
 * Reads again when the person becomes a friend or stops being one. `isLoading`
 * stays `false` for that, `readStatus` tells.
 */
function useFriendPreferences(userID: UserID): UseFriendPreferencesReturn {
  const [userDataList] = useOnyx(ONYXKEYS.USER_DATA_LIST);
  const preferences = userID ? userDataList?.[userID]?.preferences : undefined;

  const isFriend = useIsFriend(userID);

  // Track the last read that has settled; `isLoading` and `readStatus` are
  // DERIVED from it rather than set synchronously in the effect (which cascades
  // renders). It is only set in the async callback below.
  const [settledRead, setSettledRead] = useState<SettledFriendRead | null>(
    null,
  );
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!userID) {
      return;
    }
    let isActive = true;
    const settle = (isAnswered: boolean) => {
      if (isActive) {
        setSettledRead({userID, isFriend, attempt, isAnswered});
      }
    };
    // A read that fails resolves too, only without the server's answer.
    Preferences.openFriendPreferences(userID).then(
      response => settle(response?.jsonCode === 200),
      () => settle(false),
    );
    return () => {
      isActive = false;
    };
  }, [userID, isFriend, attempt]);

  // Re-issue the read when connectivity resumes. `openFriendPreferences` goes
  // through `makeRequestWithSideEffects`, which DISCARDS a read while offline
  // instead of queueing it (unlike `API.write`), so without this the profile
  // calendar's units/colors stay missing after going back online.
  const retry = () => setAttempt(count => count + 1);
  useNetwork({onReconnect: retry});

  const isLoading = !!userID && settledRead?.userID !== userID;
  const readStatus = getFriendReadStatus(settledRead, {
    userID,
    isFriend,
    attempt,
  });

  return {preferences, isLoading, readStatus, retry};
}

export default useFriendPreferences;
