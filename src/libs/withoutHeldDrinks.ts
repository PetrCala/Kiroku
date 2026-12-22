import type {DrinkingSessionId, HeldDrinkRemoval} from '@src/types/onyx';
import type SessionEntries from '@src/types/onyx/SessionEntries';

/**
 * A copy of a session as it is without the drinks whose removal can still be
 * undone. They are marked deleted, exactly as the removal itself will mark them
 * (`actions/DrinkRemoval`), so everything that reads the copy leaves them out,
 * and an end of the session in the meantime saves it the way the user sees it.
 */
function withoutHeldDrinks<T extends {entries?: SessionEntries}>(
  sessionId: DrinkingSessionId,
  copy: T,
  held: HeldDrinkRemoval | null | undefined,
): T {
  const {entries} = copy;
  if (!entries || held?.sessionId !== sessionId) {
    return copy;
  }
  const removed = held.entryIds.filter(entryId => !!entries[entryId]);
  if (removed.length === 0) {
    return copy;
  }
  return {
    ...copy,
    entries: {
      ...entries,
      ...Object.fromEntries(
        removed.map(entryId => [entryId, {...entries[entryId], deleted: true}]),
      ),
    },
  };
}

export default withoutHeldDrinks;
