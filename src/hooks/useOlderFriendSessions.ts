import {useEffect, useState} from 'react';
import {useOnyx} from 'react-native-onyx';
import useNetwork from '@hooks/useNetwork';
import * as SessionWindow from '@libs/SessionWindow';
import * as DrinkingSession from '@userActions/DrinkingSession';
import ONYXKEYS from '@src/ONYXKEYS';
import type {UserID} from '@src/types/onyx/OnyxCommon';

type UseOlderFriendSessionsOptions = {
  /** Whether nothing that's loaded shows that there is more */
  isNeeded: boolean;

  /** How many months back the friend's sessions are asked for */
  monthsBack: number;
};

type OlderFriendSessions = {
  /** Whether it isn't known yet if there is anything older */
  isSearching: boolean;

  /** Whether the friend's whole history is on the device */
  hasReachedStart: boolean;
};

/**
 * Finds the next older sessions of a friend whose calendar is empty at its far
 * end. That can be the start of their history or only a break, and a window of
 * months can't tell the two apart.
 *
 * It reads the page below the floor (`SessionWindow`) once the window itself is
 * here. The page goes into the same map and lowers the floor, to 0 when the
 * server has nothing older. A page can also hold nothing to show, when all of
 * its sessions are private. The next one is then read from the lower floor.
 */
function useOlderFriendSessions(
  userID: UserID,
  {isNeeded, monthsBack}: UseOlderFriendSessionsOptions,
): OlderFriendSessions {
  const [loadedFromByUser] = useOnyx(ONYXKEYS.SESSIONS_LOADED_FROM);
  const loadedFrom = loadedFromByUser?.[userID];
  // The page that didn't come. It isn't asked for again by itself, only once the
  // connection is back.
  const page = `${userID}:${loadedFrom}`;
  const [failedPage, setFailedPage] = useState<string | null>(null);
  useNetwork({onReconnect: () => setFailedPage(null)});

  const hasReachedStart = loadedFrom === 0;
  const isSearching =
    isNeeded &&
    !hasReachedStart &&
    loadedFrom !== undefined &&
    page !== failedPage &&
    loadedFrom <= SessionWindow.getWindowFrom(monthsBack);

  useEffect(() => {
    if (!isSearching || loadedFrom === undefined) {
      return;
    }
    let isCurrent = true;
    DrinkingSession.openOlderFriendSessions(userID, loadedFrom)
      .catch(() => undefined)
      .then(answer => {
        if (answer || !isCurrent) {
          return;
        }
        setFailedPage(page);
      });
    return () => {
      isCurrent = false;
    };
  }, [userID, isSearching, loadedFrom, page]);

  return {isSearching, hasReachedStart};
}

export default useOlderFriendSessions;
