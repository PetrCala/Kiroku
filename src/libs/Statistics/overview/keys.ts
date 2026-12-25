import {
  addDays,
  addMonths,
  addWeeks,
  addYears,
  format,
  setHours,
} from 'date-fns';
import CONST from '@src/CONST';

/**
 * Every period from the one `start` is in to the one `end` is in, as its
 * `pattern` key and in order. It steps from noon and compares the keys, because
 * on some days midnight doesn't exist.
 *
 * @param step Moves a date by a number of those periods.
 */
function keysInRange(
  start: Date,
  end: Date,
  pattern: string,
  step: (date: Date, amount: number) => Date,
): string[] {
  const lastKey = format(end, pattern);
  const keys: string[] = [];
  let current = setHours(start, 12);
  let key = format(current, pattern);
  while (key <= lastKey) {
    keys.push(key);
    current = step(current, 1);
    key = format(current, pattern);
  }
  return keys;
}

/**
 * Ordered `yyyy-MM-dd` keys covering the inclusive `[start, end]` window, one
 * per calendar day. Matches the `localDay` field on `DrinkEvent`, so
 * `aggregate(events, byDay, …)` lookups line up index-for-index.
 */
function dayKeysInRange(start: Date, end: Date): string[] {
  return keysInRange(start, end, CONST.DATE.FNS_FORMAT_STRING, addDays);
}

/**
 * Ordered ISO-8601 week labels (`RRRR-'W'II`) covering `[start, end]`, matching
 * `byIsoWeek`. A range that straddles a week boundary emits both weeks.
 */
function weekKeysInRange(start: Date, end: Date): string[] {
  return keysInRange(start, end, "RRRR-'W'II", addWeeks);
}

/** Ordered `yyyy-MM` keys covering `[start, end]`, matching `byMonth`. */
function monthKeysInRange(start: Date, end: Date): string[] {
  return keysInRange(start, end, 'yyyy-MM', addMonths);
}

/** Ordered `yyyy` keys covering `[start, end]`, matching `byYear`. */
function yearKeysInRange(start: Date, end: Date): string[] {
  return keysInRange(start, end, 'yyyy', addYears);
}

export {dayKeysInRange, monthKeysInRange, weekKeysInRange, yearKeysInRange};
