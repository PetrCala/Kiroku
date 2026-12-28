import {PALETTES} from '@libs/SessionColorPalettes';
import {getSessionNumbers} from '@libs/SessionNumbers';
import type {SessionNumbers} from '@libs/SessionNumbers';
import CONST from '@src/CONST';
import type {DrinkingSession, DrinkKey, Preferences} from '@src/types/onyx';
import type {SessionEntry} from '@src/types/onyx/SessionEntries';
import type {SelectedTimezone} from '@src/types/onyx/UserData';

/** Whose nights these are. */
const OWNER = 'friend-uid';
const START = Date.UTC(2026, 11, 27, 19);
const HOUR = 60 * 60 * 1000;

/** What the owner counts each drink as. */
const DRINKS_TO_UNITS: Preferences['drinks_to_units'] = {
  small_beer: 0.5,
  beer: 1,
  wine: 1.2,
  weak_shot: 0.5,
  strong_shot: 1,
  cocktail: 1.5,
  // Counts nothing, so it has no block on the strip.
  other: 0,
};

const PREFERENCES = {
  drinks_to_units: DRINKS_TO_UNITS,
  units_to_colors: {yellow: 5, orange: 10},
};

/** One drink of a night: what it was, and how many (one when left out). */
type NightDrink = [key: DrinkKey, count?: number];

/** A finished session of these drinks, logged in this order a minute apart. */
function nightSession(
  drinks: NightDrink[],
  overrides: Partial<DrinkingSession> = {},
): DrinkingSession {
  const entries: Record<string, SessionEntry> = {};
  drinks.forEach(([key, count = 1], index) => {
    entries[`e${String(index).padStart(3, '0')}`] = {
      ts: START + index * 60 * 1000,
      key,
      count,
      source: CONST.SESSION.ENTRY_SOURCE.PHONE,
      author_uid: OWNER,
      target_uid: OWNER,
      created_at: START,
    };
  });
  return {
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    type: CONST.SESSION.TYPES.LIVE,
    start_time: START,
    end_time: START + HOUR,
    timezone: 'UTC' as SelectedTimezone,
    ongoing: false,
    entries,
    ...overrides,
  };
}

/** What a number block draws for that night, as `getSessionNumbers` hands it over. */
function night(
  drinks: NightDrink[],
  overrides: Partial<DrinkingSession> = {},
): SessionNumbers {
  return getSessionNumbers(nightSession(drinks, overrides), {
    preferences: PREFERENCES,
    palette: PALETTES.classic,
    ownerID: OWNER,
    now: START + 2 * HOUR,
  });
}

/** A night of that many beers, one unit and one block each up to 48. */
function beers(count: number): SessionNumbers {
  return night(Array.from({length: count}, (): NightDrink => ['beer']));
}

export {beers, DRINKS_TO_UNITS, night, nightSession, OWNER, PREFERENCES, START};
export type {NightDrink};
