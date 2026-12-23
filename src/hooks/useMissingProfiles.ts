import {useEffect, useRef, useState} from 'react';
import {useUserData} from '@components/OnyxProvider';
import {DELETED_ACCOUNT_UID} from '@libs/SessionInviteUtils';
import * as Profile from '@userActions/Profile';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import useNetwork from './useNetwork';

type UseMissingProfiles = {
  /**
   * The people whose profile isn't here and is being fetched for the first time.
   * Everybody else either has one or has to be shown without.
   */
  pendingIDs: ReadonlySet<UserID>;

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
  // The answer came, with a profile or without, or there was no connection to
  // wait for one. It doesn't become pending again.
  const [settled, setSettled] = useState<ReadonlySet<UserID>>(new Set());
  const [attempt, setAttempt] = useState(0);

  const missingIDs = [...new Set(userIDs)].filter(
    userID =>
      !!userID &&
      userID !== DELETED_ACCOUNT_UID &&
      !userDataList?.[userID]?.profile,
  );
  const missingKey = missingIDs.join(',');
  const unsettledIDs = missingIDs.filter(userID => !settled.has(userID));
  if (isOffline && unsettledIDs.length > 0) {
    setSettled(new Set([...settled, ...unsettledIDs]));
  }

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
      .then(() => setSettled(previous => new Set([...previous, ...toRequest])));
  }, [missingKey, isOffline, attempt]);

  return {
    pendingIDs: new Set(isOffline ? [] : unsettledIDs),
    retry: () => {
      requestedRef.current.clear();
      setAttempt(previous => previous + 1);
    },
  };
}

export default useMissingProfiles;
