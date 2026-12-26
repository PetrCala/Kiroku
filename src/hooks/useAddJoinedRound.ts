import type {AddEntryOverrides} from '@libs/DrinkingSessionUtils';
import * as JoinedRounds from '@userActions/JoinedRounds';
import type {LoggedJoinedRound} from '@userActions/JoinedRounds';
import type {DrinkingSession, DrinkKey} from '@src/types/onyx';
import useCaptureDrinkLocation from './useCaptureDrinkLocation';

/** Log a drink for everybody in the joined session. */
type AddJoinedRound = (
  drinkKey: DrinkKey,
  overrides?: AddEntryOverrides,
) => LoggedJoinedRound | undefined;

/**
 * Log rounds in a joined session the way `useAddDrinks` logs a drink: tagged
 * with where the user is, when they opted in to that. Only on their own drink.
 */
function useAddJoinedRound(session: DrinkingSession): AddJoinedRound {
  const captureLocation = useCaptureDrinkLocation(session);

  return (drinkKey, overrides) => {
    if (!session.id) {
      return undefined;
    }
    const added = JoinedRounds.addRound(session.id, {drinkKey, ...overrides});
    if (added) {
      captureLocation(added.ts);
    }
    return added;
  };
}

export default useAddJoinedRound;
export type {AddJoinedRound};
