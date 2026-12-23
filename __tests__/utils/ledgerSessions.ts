import {buildLedger, toDayNumber} from '@libs/Statistics/ledger';
import type {Ledger, LedgerOptions} from '@libs/Statistics/ledger';
import CONST from '@src/CONST';
import type {DrinkingSession, DrinkingSessionList} from '@src/types/onyx';
import type Drinks from '@src/types/onyx/Drinks';
import type {DrinksToUnits, UnitsToColors} from '@src/types/onyx/Preferences';
import type {SelectedTimezone} from '@src/types/onyx/UserData';

const PERSON = 'person-1';

/** Halves and tenths, so that sums run into the usual rounding of floats. */
const UNITS: DrinksToUnits = {
  small_beer: 0.6,
  beer: 1,
  wine: 1.1,
  cocktail: 1.5,
  strong_shot: 1,
  weak_shot: 0.3,
  other: 1,
};

const LIMITS: UnitsToColors = {yellow: 5, orange: 10};

/** A session that started at `startedAt`, UTC unless it says otherwise. */
function makeSession(
  startedAt: string,
  drinks: Drinks = {},
  rest: Partial<DrinkingSession> = {},
): DrinkingSession {
  const startMs = Date.parse(startedAt);
  return {
    start_time: startMs,
    end_time: startMs,
    timezone: 'UTC' as SelectedTimezone,
    type: CONST.SESSION.TYPES.EDIT,
    drinks: {[startMs]: drinks},
    ...rest,
  };
}

/** One session at noon on each day, with that many beers (a unit each). */
function makeHistory(beersByDay: Record<string, number>): DrinkingSessionList {
  return Object.fromEntries(
    Object.entries(beersByDay).map(([day, beer]) => [
      `s-${day}`,
      makeSession(`${day}T12:00:00Z`, beer > 0 ? {beer} : {}),
    ]),
  );
}

function makeLedger(
  sessions: DrinkingSessionList,
  options: Partial<LedgerOptions> = {},
): Ledger {
  return buildLedger(sessions, {
    personId: PERSON,
    drinksToUnits: UNITS,
    timezone: 'UTC',
    ...options,
  });
}

/** Every day from `from` to `to`, written as `yyyy-MM-dd`. */
function windowOf(from: string, to: string) {
  return {start: toDayNumber(from), end: toDayNumber(to)};
}

export {LIMITS, makeHistory, makeLedger, makeSession, PERSON, UNITS, windowOf};
