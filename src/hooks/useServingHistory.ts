import {useMemo} from 'react';
import {useFirebase} from '@context/global/FirebaseContext';
import {
  collectOwnDrinks,
  getLatestServings,
  getRecentDrinks,
} from '@libs/ServingHistory';
import type {LatestServings, ServingHistory} from '@libs/ServingHistory';
import type {DrinkingSession} from '@src/types/onyx';
import useCurrentUserDrinkingSessions from './useCurrentUserDrinkingSessions';

type SessionServingHistory = {
  /** The user's drinks in the session on screen */
  current: ServingHistory;

  /** Their drinks in the recent sessions besides it */
  recent: ServingHistory;

  /** What they last had each type in, in any session besides it */
  latestElsewhere: LatestServings;
};

/**
 * The servings the user has had each drink type in: in the session on screen,
 * and in the ones besides it. Only their own drinks count, so what they logged
 * for someone else in a shared session is left out.
 *
 * Reading the sessions walks the whole list, so it is done once per change of
 * the list and not per drink type.
 */
function useServingHistory(session: DrinkingSession): SessionServingHistory {
  const {auth} = useFirebase();
  const userID = auth?.currentUser?.uid;
  const drinkingSessions = useCurrentUserDrinkingSessions();
  const sessionId = session.id;

  const recent = useMemo(
    () => getRecentDrinks(drinkingSessions, userID, sessionId),
    [drinkingSessions, userID, sessionId],
  );
  const latestElsewhere = useMemo(
    () => getLatestServings(drinkingSessions, userID, sessionId),
    [drinkingSessions, userID, sessionId],
  );
  const current = useMemo(
    () => collectOwnDrinks([session], userID),
    [session, userID],
  );

  return {current, recent, latestElsewhere};
}

export default useServingHistory;
