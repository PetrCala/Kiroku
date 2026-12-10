import {useEffect} from 'react';
import {useOnyx} from 'react-native-onyx';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import fetchSessionsPage from '@userActions/SessionFeed';
import ONYXKEYS from '@src/ONYXKEYS';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import useNetwork from './useNetwork';
import useCurrentUserDrinkingSessions from './useCurrentUserDrinkingSessions';

/**
 * App open ships only the recent months (see `SessionWindow`), so someone who
 * has not logged a session lately gets none at all. Read their newest ones
 * then, so Home can still name the last session.
 *
 * Runs once the snapshot has landed (a floor is recorded) and only while there
 * may be something older to find. A page that comes back records a deeper
 * floor (0 when there is nothing more), so it does not repeat.
 */
function useNewestSessionsFill(userID: UserID | undefined): void {
  const sessions = useCurrentUserDrinkingSessions();
  const [loadedFromByUser] = useOnyx(ONYXKEYS.SESSIONS_LOADED_FROM);
  const {isOffline} = useNetwork();
  const loadedFrom = userID ? loadedFromByUser?.[userID] : undefined;
  const isMissingLastSession =
    !!loadedFrom && !DSUtils.getLastSession(sessions);

  useEffect(() => {
    if (!userID || !isMissingLastSession || isOffline) {
      return;
    }
    fetchSessionsPage(userID, undefined).catch(() => undefined);
  }, [userID, isMissingLastSession, loadedFrom, isOffline]);
}

export default useNewestSessionsFill;
