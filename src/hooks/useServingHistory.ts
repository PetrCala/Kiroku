import {useMemo} from 'react';
import {useFirebase} from '@context/global/FirebaseContext';
import {buildServingHistory, collectOwnDrinks} from '@libs/ServingHistory';
import type {ServingHistory} from '@libs/ServingHistory';
import type {DrinkingSession} from '@src/types/onyx';
import useCurrentUserDrinkingSessions from './useCurrentUserDrinkingSessions';

/**
 * The servings the user has had each drink type in: in the session on screen,
 * and in the recent ones before it. Only their own drinks count, so what they
 * logged for someone else in a shared session is left out.
 *
 * Reading the sessions walks the whole list, so it is done once per change of
 * the list and not per drink type.
 */
function useServingHistory(session: DrinkingSession): {
  current: ServingHistory;
  earlier: ServingHistory;
} {
  const {auth} = useFirebase();
  const userID = auth?.currentUser?.uid;
  const drinkingSessions = useCurrentUserDrinkingSessions();
  const sessionId = session.id;

  const earlier = useMemo(
    () => buildServingHistory(drinkingSessions, userID, sessionId),
    [drinkingSessions, userID, sessionId],
  );
  const current = useMemo(
    () => collectOwnDrinks([session], userID),
    [session, userID],
  );

  return {current, earlier};
}

export default useServingHistory;
