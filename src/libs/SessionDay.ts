import CONST from '@src/CONST';
import type {DrinkingSession} from '@src/types/onyx';
import type {DateString} from '@src/types/onyx/OnyxCommon';
import type {DayStartHour} from '@src/types/onyx/Preferences';
import {getDay} from './ZonedTime';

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

export {getDayOfSession, isStartClockTime};
export type {DatedSession};
