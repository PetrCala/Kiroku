import * as DSUtils from '@libs/DrinkingSessionUtils';
import {withArrivedEntries} from '@libs/JoinedSessionDrinks';
import type {DrinkingSession} from '@src/types/onyx';
import useCurrentUserDrinkingSessions from './useCurrentUserDrinkingSessions';
import useCurrentUserPreferences from './useCurrentUserPreferences';
import useJoinedSessionsEnabled from './useJoinedSessionsEnabled';

/**
 * How many more units `session` has room for, by the count an add is held to
 * (`DrinkingSession.hasRoomForDrink`), but following every change of it.
 *
 * @param session The session as it's stored: with a drink whose removal can
 *   still be undone, which counts until it's gone. One that somebody else has
 *   just logged for the user counts before it's in here.
 * @param isShared Whether it's a shared session, which has them from the start
 */
function useAvailableUnits(
  session: DrinkingSession,
  isShared: boolean,
): number {
  const drinksToUnits = useCurrentUserPreferences()?.drinks_to_units;
  const sessions = useCurrentUserDrinkingSessions();
  const areJoinedSessionsOn = useJoinedSessionsEnabled();

  if (!drinksToUnits) {
    return 0;
  }
  const canOthersAdd = !!session.id && areJoinedSessionsOn && !isShared;
  return DSUtils.calculateAvailableUnits(
    canOthersAdd
      ? withArrivedEntries(session, sessions?.[session.id ?? ''])
      : session,
    drinksToUnits,
  );
}

export default useAvailableUnits;
