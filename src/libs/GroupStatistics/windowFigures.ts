import {countDays} from '@libs/Statistics/ledger';
import type {DayNumber, DayWindow} from '@libs/Statistics/ledger';
import CONST from '@src/CONST';
import type {GroupStatisticsDay} from '@src/types/onyx';
import type {DrinkKey} from '@src/types/onyx/Drinks';
import type {DrinksToUnits} from '@src/types/onyx/Preferences';
import type {ComparedPerson, DrinkKind, DrinkPart} from './types';

const {KEYS} = CONST.DRINKS;

/** In the order kinds are named in when somebody had as much of one as of another. */
const DRINK_KINDS = [
  'beer',
  'wine',
  'cocktail',
  'shot',
  'other',
] as const satisfies readonly DrinkKind[];

/** Every other key, one that this version doesn't know included, is `other`. */
const KIND_BY_KEY: Partial<Record<string, DrinkKind>> = {
  [KEYS.SMALL_BEER]: 'beer',
  [KEYS.BEER]: 'beer',
  [KEYS.WINE]: 'wine',
  [KEYS.COCKTAIL]: 'cocktail',
  [KEYS.WEAK_SHOT]: 'shot',
  [KEYS.STRONG_SHOT]: 'shot',
};

/** Far below anything that's shown, and far above the noise of adding up. */
const NOISE_DIGITS = 1e6;

/** What one person had in a stretch of days. */
type WindowFigures = {
  /** The days that count: from their first day with drinks on */
  days: number;

  /** The day they began, when that's after the stretch began */
  since: DayNumber | undefined;
  daysWithDrinks: number;
  freeDays: number;
  units: number;
  sessions: number;

  /** The most first. Empty without a drink */
  kinds: readonly DrinkPart[];
};

/** 0.30000000000000004 is 0.3, or it could round to another tenth. */
function removeNoise(value: number): number {
  return Math.round(value * NOISE_DIGITS) / NOISE_DIGITS;
}

function countDrinks(
  days: ReadonlyArray<GroupStatisticsDay | undefined>,
): Map<DrinkKey, number> {
  const counts = new Map<DrinkKey, number>();
  days.forEach(amounts => {
    const drinks = Object.entries(amounts?.drinks ?? {}) as Array<
      [DrinkKey, number]
    >;
    drinks.forEach(([key, count]) => {
      counts.set(key, (counts.get(key) ?? 0) + count);
    });
  });
  return counts;
}

function getKinds(counts: ReadonlyMap<DrinkKey, number>): DrinkPart[] {
  const byKind = new Map<DrinkKind, number>();
  let total = 0;
  counts.forEach((count, key) => {
    const kind = KIND_BY_KEY[key] ?? 'other';
    byKind.set(kind, (byKind.get(kind) ?? 0) + count);
    total += count;
  });
  return DRINK_KINDS.map(kind => ({
    kind,
    share: removeNoise((byKind.get(kind) ?? 0) / total),
  }))
    .filter(({share}) => share > 0)
    .sort((a, b) => b.share - a.share);
}

/** Whether somebody had anything in these days. */
function hasDaysWithDrinks(
  {days}: Pick<ComparedPerson, 'days'>,
  {start, end}: DayWindow,
): boolean {
  return days.some(({day}) => day >= start && day <= end);
}

/** Add up what somebody had in a stretch of days that the device has whole. */
function getWindowFigures(
  person: Pick<ComparedPerson, 'days' | 'firstDay'>,
  {start, end}: DayWindow,
  drinksToUnits: DrinksToUnits | undefined,
): WindowFigures {
  const {firstDay = -Infinity} = person;
  const days = countDays({start: Math.max(start, firstDay), end});
  const withDrinks = person.days.filter(({day}) => day >= start && day <= end);
  const counts = countDrinks(withDrinks.map(({amounts}) => amounts));
  let units = 0;
  counts.forEach((count, key) => {
    units += count * (drinksToUnits?.[key] ?? 0);
  });
  return {
    days,
    since: firstDay > start ? firstDay : undefined,
    daysWithDrinks: withDrinks.length,
    freeDays: days - withDrinks.length,
    units: removeNoise(units),
    sessions: withDrinks.reduce(
      (sum, {amounts}) => sum + (amounts?.sessions ?? 0),
      0,
    ),
    kinds: getKinds(counts),
  };
}

export {getWindowFigures, hasDaysWithDrinks, removeNoise};
export type {WindowFigures};
