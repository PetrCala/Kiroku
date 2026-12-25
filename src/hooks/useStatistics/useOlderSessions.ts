import {useFocusEffect} from '@react-navigation/native';
import {useCallback, useState} from 'react';
import {ensureFullSessionHistoryRead} from '@userActions/DrinkingSession';
import type {UserID} from '@src/types/onyx/OnyxCommon';

type OlderSessionsOptions = {
  userID: UserID | undefined;

  /**
   * Where the sessions on the device begin, while older ones are missing.
   * `undefined` when none are, or when it isn't known.
   */
  missingBelow: number | undefined;
  isOffline: boolean;
};

/**
 * Reads the signed-in user's sessions older than those on the device, whenever
 * the screen gets the focus or the connection comes back, for as long as any
 * are missing.
 *
 * `OwnSessionHistorySync` reads them for the whole app, but only once: after a
 * read that failed while online it doesn't ask again until the next launch or
 * reconnection. A read of its that is still out is joined and not repeated.
 * The read is made here and not through the months-back lever of
 * the calendar, because nothing tells the lever's users that a read failed.
 *
 * @returns Whether the last read left them missing. Stays true through the
 *   next one, so that what's on screen isn't taken away on every focus.
 */
function useOlderSessions({
  userID,
  missingBelow,
  isOffline,
}: OlderSessionsOptions): boolean {
  // Told by where the sessions began: a read that came through moves that.
  const [failedAt, setFailedAt] = useState<string>();
  const readAt =
    userID && missingBelow !== undefined
      ? `${userID}:${missingBelow}`
      : undefined;

  useFocusEffect(
    useCallback(() => {
      if (!userID || !readAt || isOffline) {
        return;
      }
      let isCurrent = true;
      ensureFullSessionHistoryRead(userID).then(() => {
        if (isCurrent) {
          setFailedAt(readAt);
        }
      });
      return () => {
        isCurrent = false;
      };
    }, [userID, readAt, isOffline]),
  );

  return readAt !== undefined && failedAt === readAt;
}

export default useOlderSessions;
