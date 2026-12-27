/**
 * The only place that turns an instant (epoch ms) into the clock and the
 * calendar of a timezone, and back. See `docs/timezones.md`.
 *
 * In here a "wall clock" is what the clock there shows, written as if it were
 * UTC: 21:05 in Prague is the epoch ms of 21:05Z. All arithmetic runs on that
 * number, never on a `Date`'s local fields, so the device's own timezone can't
 * leak in.
 *
 * Asking the engine is slow and a calendar needs thousands of offsets, so they're
 * read once per timezone and month and kept.
 */
import type {Locale} from 'date-fns';
import {format} from 'date-fns';
import {sanitizeTimezone} from '@libs/TimezoneUtils';
import type {DateString} from '@src/types/onyx/OnyxCommon';

type TimeOfDay = {hours: number; minutes: number};

type ZoneOffsets = {
  formatter: Intl.DateTimeFormat;

  /** The offset at the first instant of a UTC month, by month index. */
  atMonthStart: Map<number, number>;

  /** The first instant on the new offset, by the index of the month it's in. */
  changes: Map<number, number>;
};

const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** The furthest a timezone in use sets its clocks back at once. */
const MAX_CLOCK_CHANGE_MS = 3 * HOUR_MS;

/** A little short of what a `Date` can hold, so a month or a day either way still fits. */
const MAX_INSTANT_MS = 8.6e15;

const offsetsByTimezone = new Map<string, ZoneOffsets>();

function getZoneOffsets(timezone: string): ZoneOffsets {
  let zone = offsetsByTimezone.get(timezone);
  if (!zone) {
    zone = {
      formatter: new Intl.DateTimeFormat('en-US', {
        timeZone: sanitizeTimezone(timezone),
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        second: 'numeric',
        hourCycle: 'h23',
      }),
      atMonthStart: new Map(),
      changes: new Map(),
    };
    offsetsByTimezone.set(timezone, zone);
  }
  return zone;
}

/**
 * The hour as 0 to 23. Engines have printed midnight as 24, and have ignored
 * `hourCycle` and answered on a 12-hour clock.
 */
function readHour(hour: string, dayPeriod: string | undefined): number {
  if (dayPeriod === undefined) {
    return Number(hour) % 24;
  }
  return (Number(hour) % 12) + (/^p/i.test(dayPeriod) ? 12 : 0);
}

/** Asks the engine for the offset. `ts` must be a whole second. */
function readOffset(formatter: Intl.DateTimeFormat, ts: number): number {
  const fields: Partial<Record<Intl.DateTimeFormatPartTypes, string>> = {};
  for (const {type, value} of formatter.formatToParts(ts)) {
    fields[type] = value;
  }
  const wallClock = Date.UTC(
    Number(fields.year),
    Number(fields.month) - 1,
    Number(fields.day),
    readHour(fields.hour ?? '', fields.dayPeriod),
    Number(fields.minute),
    Number(fields.second),
  );
  return wallClock - ts;
}

/** Months are counted from year 0, so the next one is always one more. */
function getMonthStart(month: number): number {
  return Date.UTC(Math.floor(month / 12), month % 12, 1);
}

function getOffsetAtMonthStart(zone: ZoneOffsets, month: number): number {
  let offset = zone.atMonthStart.get(month);
  if (offset === undefined) {
    offset = readOffset(zone.formatter, getMonthStart(month));
    zone.atMonthStart.set(month, offset);
  }
  return offset;
}

/**
 * The first instant on the new offset, in a month that starts and ends on
 * different ones. Clocks change on a whole minute, and since 2011 no timezone
 * has changed them twice in a UTC month. A few had before (Cairo in September
 * 2010), and in those months the hour can be wrong.
 */
function getChangeInMonth(zone: ZoneOffsets, month: number): number {
  let change = zone.changes.get(month);
  if (change === undefined) {
    const start = getMonthStart(month);
    const offsetBefore = getOffsetAtMonthStart(zone, month);
    let unchangedMinute = 0;
    let changedMinute = (getMonthStart(month + 1) - start) / MINUTE_MS;
    while (changedMinute - unchangedMinute > 1) {
      const middle = Math.floor((unchangedMinute + changedMinute) / 2);
      const offset = readOffset(zone.formatter, start + middle * MINUTE_MS);
      if (offset === offsetBefore) {
        unchangedMinute = middle;
      } else {
        changedMinute = middle;
      }
    }
    change = start + changedMinute * MINUTE_MS;
    zone.changes.set(month, change);
  }
  return change;
}

/**
 * How far the clock in `timezone` is from UTC at `ts`, in ms. A name the engine
 * doesn't know counts as UTC. NaN when `ts` isn't an instant, and everything
 * worked out from it is then NaN or empty.
 */
function getUtcOffset(ts: number, timezone: string): number {
  if (!(Math.abs(ts) < MAX_INSTANT_MS)) {
    return NaN;
  }
  const zone = getZoneOffsets(timezone);
  const date = new Date(ts);
  const month = date.getUTCFullYear() * 12 + date.getUTCMonth();
  const offsetBefore = getOffsetAtMonthStart(zone, month);
  const offsetAfter = getOffsetAtMonthStart(zone, month + 1);
  if (offsetBefore === offsetAfter) {
    return offsetBefore;
  }
  return ts < getChangeInMonth(zone, month) ? offsetBefore : offsetAfter;
}

function getWallClock(ts: number, timezone: string): number {
  return ts + getUtcOffset(ts, timezone);
}

/** The date a wall clock shows. */
function toDateString(wallClock: number): DateString {
  return new Date(wallClock).toISOString().slice(0, 10) as DateString;
}

/** Midnight of the wall clock's day, as a wall clock. */
function getWallMidnight(wallClock: number): number {
  return Math.floor(wallClock / DAY_MS) * DAY_MS;
}

/**
 * The instant at which the clock there shows `wallClock`, by the `compatible`
 * rule of `Temporal`: a reading that comes twice means the first one, and one
 * that's skipped moves forward by the gap. The offset before the change gives
 * both, so the later one counts only when it's the only one that fits.
 */
function getInstant(wallClock: number, timezone: string): number {
  const before = wallClock - getUtcOffset(wallClock - DAY_MS, timezone);
  const after = wallClock - getUtcOffset(wallClock + DAY_MS, timezone);
  const isOnlyAfterChange =
    getWallClock(before, timezone) !== wallClock &&
    getWallClock(after, timezone) === wallClock;
  return isOnlyAfterChange ? after : before;
}

/**
 * The first instant of `day` in `timezone`. That's 01:00 where the clocks go
 * forward at midnight. A day that starts at another hour starts when the clock
 * first shows it, or at the first instant after it when it's skipped.
 */
function getStartOfDay(
  day: DateString,
  timezone: string,
  dayStartHour = 0,
): number {
  const wallClock = Date.parse(day) + dayStartHour * HOUR_MS;
  let start = getInstant(wallClock, timezone);
  if (dayStartHour > 0 && getWallClock(start, timezone) !== wallClock) {
    // It's skipped, and `getInstant` went past it by the whole gap. The day is on
    // from the change itself: at 03:00, when 02:00 falls into 01:00 to 03:00.
    const offset = getUtcOffset(start, timezone);
    while (getUtcOffset(start - MINUTE_MS, timezone) === offset) {
      start -= MINUTE_MS;
    }
  }
  return start;
}

/**
 * The day it is in `timezone` at `ts`, `yyyy-MM-dd`. A day that starts at
 * another hour than midnight takes in the hours before it on the next date: at
 * 01:30 on the 26th it's still the 25th for somebody whose day starts at 6.
 *
 * It goes by what the clock shows and never by hours passed since midnight,
 * which are one more or one fewer when the clocks change at night.
 */
function getDay(ts: number, timezone: string, dayStartHour = 0): DateString {
  const sinceDayStart = getWallClock(ts, timezone) - dayStartHour * HOUR_MS;
  if (Number.isNaN(sinceDayStart)) {
    return '' as DateString;
  }
  const midnight = getWallMidnight(sinceDayStart);
  const day = toDateString(midnight);
  // Where the clocks go back over that hour they show it twice, and the day
  // starts at the first one.
  if (
    dayStartHour > 0 &&
    midnight + DAY_MS - sinceDayStart <= MAX_CLOCK_CHANGE_MS
  ) {
    const nextDay = shiftDay(day, 1);
    return ts < getStartOfDay(nextDay, timezone, dayStartHour) ? day : nextDay;
  }
  return day;
}

/** The day `count` days after `day`, or before it. */
function shiftDay(day: DateString, count: number): DateString {
  return toDateString(Date.parse(day) + count * DAY_MS);
}

function getTimeOfDay(ts: number, timezone: string): TimeOfDay {
  const wallClock = new Date(getWallClock(ts, timezone));
  return {hours: wallClock.getUTCHours(), minutes: wallClock.getUTCMinutes()};
}

/** The same day in `timezone` at another clock time, with the seconds cleared. */
function setTimeOfDay(
  ts: number,
  timezone: string,
  hours: number,
  minutes: number,
): number {
  const midnight = getWallMidnight(getWallClock(ts, timezone));
  return getInstant(midnight + hours * HOUR_MS + minutes * MINUTE_MS, timezone);
}

/** The same clock time in `timezone` on another day, to the millisecond. */
function setDay(ts: number, timezone: string, day: DateString): number {
  const wallClock = getWallClock(ts, timezone);
  const midnight = getWallMidnight(wallClock);
  const newMidnight = Date.parse(day);
  // The clock may show this reading twice today, and `ts` be the second time.
  if (newMidnight === midnight) {
    return ts;
  }
  return getInstant(newMidnight + wallClock - midnight, timezone);
}

/** The clock time in `timezone` at `ts`, `HH:mm`. */
function formatTime(ts: number, timezone: string): string {
  const wallClock = getWallClock(ts, timezone);
  return Number.isNaN(wallClock)
    ? ''
    : new Date(wallClock).toISOString().slice(11, 16);
}

/**
 * A day in words, by a `date-fns` pattern. Without a locale it's in the app's
 * current one.
 */
function formatDay(day: DateString, pattern: string, locale?: Locale): string {
  const [year, month, date] = day.split('-').map(Number);
  // Noon exists on every day on every device. Midnight doesn't.
  const noon = new Date(year, month - 1, date, 12);
  return Number.isNaN(noon.getTime()) ? '' : format(noon, pattern, {locale});
}

export {
  formatDay,
  formatTime,
  getDay,
  getStartOfDay,
  getTimeOfDay,
  getUtcOffset,
  setDay,
  setTimeOfDay,
  shiftDay,
};
export type {TimeOfDay};
