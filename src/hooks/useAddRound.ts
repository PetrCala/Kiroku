import type {AddEntryOverrides} from '@libs/DrinkingSessionUtils';
import * as SharedSessionOps from '@userActions/SharedSessionOps';
import type {LoggedRound} from '@userActions/SharedSessionOps';
import type {DrinkingSession, DrinkKey} from '@src/types/onyx';
import useCaptureDrinkLocation from './useCaptureDrinkLocation';

/** Log a drink for everyone at the table. */
type AddRound = (
  drinkKey: DrinkKey,
  overrides?: AddEntryOverrides,
) => LoggedRound | undefined;

/**
 * Log rounds in a shared session the way `useAddDrinks` logs a drink: tagged with
 * where the user is, when they opted in to that.
 */
function useAddRound(session: DrinkingSession): AddRound {
  const captureLocation = useCaptureDrinkLocation(session);

  return (drinkKey, overrides) => {
    if (!session.id) {
      return undefined;
    }
    const added = SharedSessionOps.addRound(session.id, {
      drinkKey,
      ...overrides,
    });
    if (added) {
      captureLocation(added.ts);
    }
    return added;
  };
}

export default useAddRound;
export type {AddRound};
