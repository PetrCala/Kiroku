import type {WeekStart} from '@libs/Statistics/types';
import type {DateString} from '@src/types/onyx/OnyxCommon';
import type {DayNumber, DayWindow, Weekday} from './types';

/**
 * Calendar arithmetic on whole days. A day is a number and never an instant,
 * so there is no time zone here and a day is always one step long, on the days
 * the clocks change too.
 */

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DAYS_PER_WEEK = 7;
const MONTHS_PER_YEAR = 12;

/** 1970-01-01 was a Thursday. */
const EPOCH_WEEKDAY = 4;

/** The month is counted from 0 and may run past either end of the year. */
function dayNumberOf(year: number, month: number, date: number): DayNumber {
  return Date.UTC(year, month, date) / MS_PER_DAY;
}

/** From `yyyy-MM-dd`. `NaN` for anything else. */
function toDayNumber(dayKey: string): DayNumber {
  const [year, month, date] = dayKey.split('-').map(Number);
  return dayNumberOf(year, month - 1, date);
}

function toUtcDate(day: DayNumber): Date {
  return new Date(day * MS_PER_DAY);
}

/** `yyyy-MM-dd`, the key the calendar uses. */
function toDayKey(day: DayNumber): DateString {
  return toUtcDate(day).toISOString().slice(0, 10) as DateString;
}

function weekdayOf(day: DayNumber): Weekday {
  const weekday = (day + EPOCH_WEEKDAY) % DAYS_PER_WEEK;
  return ((weekday + DAYS_PER_WEEK) % DAYS_PER_WEEK) as Weekday;
}

function startOfWeek(day: DayNumber, weekStart: WeekStart): DayNumber {
  return day - ((weekdayOf(day) - weekStart + DAYS_PER_WEEK) % DAYS_PER_WEEK);
}

/** The first day of the month `months` away from the one `day` is in. */
function startOfMonth(day: DayNumber, months = 0): DayNumber {
  const date = toUtcDate(day);
  return dayNumberOf(date.getUTCFullYear(), date.getUTCMonth() + months, 1);
}

/** The first day of the quarter `quarters` away from the one `day` is in. */
function startOfQuarter(day: DayNumber, quarters = 0): DayNumber {
  const date = toUtcDate(day);
  const month = date.getUTCMonth();
  return dayNumberOf(
    date.getUTCFullYear(),
    month - (month % 3) + quarters * 3,
    1,
  );
}

/** The first day of the year `years` away from the one `day` is in. */
function startOfYear(day: DayNumber, years = 0): DayNumber {
  return dayNumberOf(toUtcDate(day).getUTCFullYear() + years, 0, 1);
}

/** How many calendar months the days touch, both ends included. */
function countMonths(window: DayWindow): number {
  const start = toUtcDate(window.start);
  const end = toUtcDate(window.end);
  return (
    (end.getUTCFullYear() - start.getUTCFullYear()) * MONTHS_PER_YEAR +
    end.getUTCMonth() -
    start.getUTCMonth() +
    1
  );
}

/** 0 for a window that ends before it starts. */
function countDays(window: DayWindow): number {
  return Math.max(0, window.end - window.start + 1);
}

export {
  countDays,
  countMonths,
  DAYS_PER_WEEK,
  startOfMonth,
  startOfQuarter,
  startOfWeek,
  startOfYear,
  toDayKey,
  toDayNumber,
  weekdayOf,
};
