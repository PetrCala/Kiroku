import {format} from 'date-fns';
import type {Locale as DateFnsLocale} from 'date-fns';
import type {DayNumber} from '@libs/Statistics/ledger';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const NOON = 12;

/**
 * A ledger day as a date for `date-fns`, which formats in the device's own
 * zone. Noon, because in some zones midnight is skipped when the clocks change.
 */
function toDate(day: DayNumber): Date {
  const utc = new Date(day * MS_PER_DAY);
  return new Date(
    utc.getUTCFullYear(),
    utc.getUTCMonth(),
    utc.getUTCDate(),
    NOON,
  );
}

function formatDay(
  day: DayNumber,
  pattern: string,
  locale: DateFnsLocale,
): string {
  return format(toDate(day), pattern, {locale});
}

/** The month as an index from 0, and the year. */
function getMonthAndYear(day: DayNumber): {month: number; year: number} {
  const utc = new Date(day * MS_PER_DAY);
  return {month: utc.getUTCMonth(), year: utc.getUTCFullYear()};
}

function getDayOfMonth(day: DayNumber): number {
  return new Date(day * MS_PER_DAY).getUTCDate();
}

export {formatDay, getDayOfMonth, getMonthAndYear, toDate};
