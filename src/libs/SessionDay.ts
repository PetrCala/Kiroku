import CONST from '@src/CONST';
import type {DrinkingSession} from '@src/types/onyx';
import type {DateString, Timestamp} from '@src/types/onyx/OnyxCommon';
import type {DayStartHour} from '@src/types/onyx/Preferences';
import {
  getDay,
  getStartOfDay,
  getTimeOfDay,
  setDay,
  shiftDay,
} from './ZonedTime';

const MINUTE_MS = 60_000;

/** What a session's day is worked out from. */
type DatedSession = Pick<DrinkingSession, 'start_time' | 'type' | 'ongoing'>;

/**
 * Whether a session's start says when it began. One that was logged live has a
 * real clock time. One entered afterwards was given a day, and its start only
 * stands for that day: most are stamped with its first minutes.
 *
 * A few old sessions don't say what they are. They count as entered afterwards,
 * because a day too early would be wrong and the date they carry isn't.
 */
function isStartClockTime({type, ongoing}: DatedSession): boolean {
  return !!ongoing || type === CONST.SESSION.TYPES.LIVE;
}

/**
 * The day a session belongs to (docs/day-boundary.md): the one place that
 * decides it, for the calendar, the statistics and everything else.
 *
 * - A session logged live is whole on the day it started. Before
 *   `dayStartHour`, that's still the day before.
 * - One entered afterwards is on the date it was entered for, whatever the hour
 *   in its stamp.
 *
 * Empty for a session without a start, which has no day.
 *
 * @param timezone The session's own, or its owner's for one without.
 * @param dayStartHour The session's owner's, never the reader's.
 */
function getDayOfSession(
  session: DatedSession,
  timezone: string,
  dayStartHour: DayStartHour,
): DateString {
  return getDay(
    // A start that's stored as a string still has to land on its day.
    Number(session.start_time),
    timezone,
    isStartClockTime(session) ? dayStartHour : CONST.DAY_BOUNDARY.MIDNIGHT,
  );
}

/**
 * Where a session starts when it's moved to `day`: at the clock time it has, on
 * the date that puts it on that day. For somebody whose day starts at 6, one
 * started at 01:30 and moved to Thursday starts on Friday's date.
 *
 * @param timezone The session's own, or its owner's for one without.
 * @param dayStartHour The session's owner's.
 */
function getStartOnDay(
  session: DatedSession,
  timezone: string,
  day: DateString,
  dayStartHour: DayStartHour,
): number {
  const start = session.start_time;
  if (getDayOfSession(session, timezone, dayStartHour) === day) {
    return start;
  }
  const hour = isStartClockTime(session)
    ? dayStartHour
    : CONST.DAY_BOUNDARY.MIDNIGHT;
  if (hour === CONST.DAY_BOUNDARY.MIDNIGHT) {
    return setDay(start, timezone, day);
  }
  const nextDay = shiftDay(day, 1);
  const isBeforeDayStart = getTimeOfDay(start, timezone).hours < hour;
  const moved = setDay(start, timezone, isBeforeDayStart ? nextDay : day);
  // A clock time that's skipped that night moves later, which can be past the
  // start of the next day. The day was picked and the time wasn't, so the day
  // holds.
  const nextDayStart = getStartOfDay(nextDay, timezone, hour);
  return moved >= nextDayStart ? nextDayStart - MINUTE_MS : moved;
}

/**
 * The last day a session can be moved to: today, or the day before when today
 * would put its start in the future. With a day that starts at 6, a session from
 * 01:30 that's moved to today starts at 01:30 on tomorrow's date.
 *
 * Only a start before `dayStartHour` can be kept from today. Any other one can be
 * moved there before its clock time has come, as it always could.
 *
 * @param timezone The session's own, or its owner's for one without.
 * @param dayStartHour The session's owner's.
 */
function getLastDayToMoveTo(
  session: DatedSession,
  timezone: string,
  now: Timestamp,
  dayStartHour: DayStartHour,
): DateString {
  const today = getDay(now, timezone, dayStartHour);
  const isBeforeDayStart =
    isStartClockTime(session) &&
    getTimeOfDay(session.start_time, timezone).hours < dayStartHour;
  return isBeforeDayStart &&
    getStartOnDay(session, timezone, today, dayStartHour) > now
    ? shiftDay(today, -1)
    : today;
}

export {getDayOfSession, getLastDayToMoveTo, getStartOnDay, isStartClockTime};
export type {DatedSession};
