import * as Preferences from '@libs/actions/Preferences';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Preferences as PreferencesType} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import {useEffect, useState} from 'react';
import {useOnyx} from 'react-native-onyx';
import useIsFriend from '@hooks/useIsFriend';
import useNetwork from '@hooks/useNetwork';

/**
 * How the latest read went, for the person as they are now: somebody who has
 * just become a friend is `reading` again. `failed` is a read without an answer:
 * it was refused, broke off, or was discarded offline.
 */
type FriendPreferencesReadStatus = 'reading' | 'answered' | 'failed';

type UseFriendPreferencesReturn = {
  /** The friend's rendering preferences, or `undefined` until loaded / when the
   *  server denies access (a denied/hidden read evicts the key — Kiroku #786). */
  preferences: PreferencesType | undefined;
  /** True until this user's read settles. `false` for an empty `userID` (the
   *  self branch of screens that show both). */
  isLoading: boolean;
  /** Tells preferences the server keeps back (`answered`, and there are none)
   *  from those that aren't here yet or couldn't be read. */
  readStatus: FriendPreferencesReadStatus;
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
  const [settledRead, setSettledRead] = useState<{
    userID: UserID;
    isFriend: boolean;
    isAnswered: boolean;
  } | null>(null);
  const [reconnects, setReconnects] = useState(0);

  useEffect(() => {
    if (!userID) {
      return;
    }
    let isActive = true;
    const settle = (isAnswered: boolean) => {
      if (isActive) {
        setSettledRead({userID, isFriend, isAnswered});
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
  }, [userID, isFriend, reconnects]);

  // Re-issue the read when connectivity resumes. `openFriendPreferences` goes
  // through `makeRequestWithSideEffects`, which DISCARDS a read while offline
  // instead of queueing it (unlike `API.write`), so without this the profile
  // calendar's units/colors stay missing after going back online.
  useNetwork({onReconnect: () => setReconnects(count => count + 1)});

  const isLoading = !!userID && settledRead?.userID !== userID;

  let readStatus: FriendPreferencesReadStatus = 'reading';
  if (settledRead?.userID === userID && settledRead.isFriend === isFriend) {
    readStatus = settledRead.isAnswered ? 'answered' : 'failed';
  }

  return {preferences, isLoading, readStatus};
}

export default useFriendPreferences;
