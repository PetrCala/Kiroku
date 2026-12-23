import * as DS from '@userActions/DrinkingSession';
import type {AddEntryOverrides} from '@libs/DrinkingSessionUtils';
import {isSchemaV2Session} from '@libs/SessionEntries';
import CONST from '@src/CONST';
import type {DrinkingSession, DrinkKey, Preferences} from '@src/types/onyx';
import type {SessionEntryId} from '@src/types/onyx/SessionEntries';
import {captureDrinkLocation} from './useCaptureDrinkLocation';
import useCurrentUserPreferences from './useCurrentUserPreferences';

/** What one add produced, when it produced anything. */
type AddedDrink = {
  /** The entry's id. Absent on a legacy session, which has no entry ids. */
  entryId?: SessionEntryId;

  /** The time the drink was logged at */
  ts: number;
};

/** Log a drink, optionally naming its serving and when it happened. */
type AddDrinks = (
  drinkKey: DrinkKey,
  amount: number,
  overrides?: AddEntryOverrides,
) => AddedDrink | undefined;

/**
 * Add drinks to a session the way the session screen does, then tag the drink
 * with a location when the user opted in. Every place that logs a drink goes
 * through here, most of them through `useAddDrinks`, so they log it
 * identically, online or offline.
 *
 * A schema 2 session goes through `addSessionEntry`, which returns the new
 * entry's id: that is what lets the caller offer "Undo" on exactly the drink
 * just added, and what lets the add name a serving or a time of its own
 * (a retro-add). A legacy session has no entry ids, so it keeps going through
 * `updateDrinks` and reports only the timestamp.
 */
function addDrinksToSession(
  session: DrinkingSession | undefined,
  preferences: Preferences | undefined,
  drinkKey: DrinkKey,
  amount: number,
  overrides?: AddEntryOverrides,
): AddedDrink | undefined {
  const added = isSchemaV2Session(session)
    ? DS.addSessionEntry(session?.id, {
        drinkKey,
        amount,
        drinksToUnits: preferences?.drinks_to_units,
        ...overrides,
      })
    : withoutEntryId(
        DS.updateDrinks(
          session?.id,
          drinkKey,
          amount,
          CONST.DRINKS.ACTIONS.ADD,
          preferences?.drinks_to_units,
        ),
      );

  if (added !== undefined) {
    captureDrinkLocation(session, preferences, added.ts);
  }
  return added;
}

/** A legacy add reports only the timestamp it wrote the drink under. */
function withoutEntryId(ts: number | undefined): AddedDrink | undefined {
  return ts === undefined ? undefined : {ts};
}

/**
 * `addDrinksToSession` for the session a component shows: the session screen,
 * the capture UI's add sheet and the Home live card.
 */
function useAddDrinks(session: DrinkingSession | undefined): AddDrinks {
  const preferences = useCurrentUserPreferences();

  return (drinkKey, amount, overrides) =>
    addDrinksToSession(session, preferences, drinkKey, amount, overrides);
}

export default useAddDrinks;
export {addDrinksToSession};
export type {AddDrinks, AddedDrink};
