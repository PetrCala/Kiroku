import {useEffect, useRef, useState} from 'react';
import {useUserData} from '@components/OnyxProvider';
import {DELETED_ACCOUNT_UID} from '@libs/SessionInviteUtils';
import * as Profile from '@userActions/Profile';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import useNetwork from './useNetwork';

type UseMissingProfiles = {
  /** Some profiles aren't here, and an answer is still expected for them */
  isFetching: boolean;

  /** Ask again for everybody still missing */
  retry: () => void;
};

/**
 * Fetches the profiles of these people that `userDataList` doesn't hold, in one
 * request. They land in `userDataList`; read them from there.
 *
 * Each person is asked for once: somebody whose account is gone never gets a
 * profile, however often it's asked for. Coming back online starts over, since
 * a read made offline is dropped.
 */
function useMissingProfiles(userIDs: UserID[]): UseMissingProfiles {
  const userDataList = useUserData();
  const {isOffline} = useNetwork();
  const requestedRef = useRef(new Set<UserID>());
  const [answered, setAnswered] = useState<ReadonlySet<UserID>>(new Set());
  const [attempt, setAttempt] = useState(0);

  const missingIDs = [...new Set(userIDs)].filter(
    userID =>
      !!userID &&
      userID !== DELETED_ACCOUNT_UID &&
      !userDataList?.[userID]?.profile,
  );
  const missingKey = missingIDs.join(',');

  useEffect(() => {
    if (isOffline) {
      requestedRef.current.clear();
      return;
    }
    const toRequest = missingKey
      .split(',')
      .filter(userID => !!userID && !requestedRef.current.has(userID));
    if (toRequest.length === 0) {
      return;
    }
    toRequest.forEach(userID => requestedRef.current.add(userID));
    Profile.fetchUserProfiles(toRequest)
      .catch(() => undefined)
      .then(() =>
        setAnswered(previous => new Set([...previous, ...toRequest])),
      );
  }, [missingKey, isOffline, attempt]);

  return {
    isFetching: !isOffline && missingIDs.some(userID => !answered.has(userID)),
    retry: () => {
      requestedRef.current.clear();
      setAttempt(previous => previous + 1);
    },
  };
}

export default useMissingProfiles;
