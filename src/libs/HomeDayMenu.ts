/**
 * The rules behind adding drinks to a day (docs/home-day-menu.md): when a
 * running session looks left over, which sessions a day has, and when a day is
 * known to have none. All of it is pure and is handed the time.
 */
import CONST from '@src/CONST';
import type {DrinkingSession, DrinkingSessionList} from '@src/types/onyx';
import type {DateString, Timestamp} from '@src/types/onyx/OnyxCommon';
import type {DayStartHour} from '@src/types/onyx/Preferences';
import type {SelectedTimezone} from '@src/types/onyx/UserData';
import {getSingleDayDrinkingSessions} from './DrinkingSessionUtils';
import {getNextMorning} from './MorningRecap';
import {getSessionEntries} from './SessionEntries';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** How far ahead of UTC the first clocks in the world are, and behind it the last. */
const MAX_HOURS_AHEAD_OF_UTC = 14;
const MAX_HOURS_BEHIND_UTC = 12;

/**
 * Whether a running session looks forgotten rather than going on: the morning
 * has come since it started, and nothing has been drunk in it for hours. The
 * hour and the wait are the morning recap's.
 */
function isLeftOver(
  session: DrinkingSession,
  now: Timestamp,
  deviceTimezone: SelectedTimezone,
): boolean {
  const lastDrinkTime =
    getSessionEntries(session).at(-1)?.ts ?? session.start_time;
  return (
    now >= getNextMorning(session.start_time, deviceTimezone) &&
    now - lastDrinkTime >= CONST.MORNING_RECAP.MIN_LAST_DRINK_AGE
  );
}

/**
 * The sessions of a day, by id, the running one as it is now: until it ends, the
 * stored copy lacks its drinks and can still be on the day it was moved from.
 */
function getDaySessions(
  day: DateString,
  sessions: DrinkingSessionList | null | undefined,
  liveSession: DrinkingSession | undefined,
  dayStartHour: DayStartHour,
): DrinkingSessionList {
  return getSingleDayDrinkingSessions(
    day,
    liveSession?.ongoing && liveSession.id
      ? {...sessions, [liveSession.id]: liveSession}
      : (sessions ?? undefined),
    dayStartHour,
  );
}

/** What the device knows about the user's own days. */
type OwnDays = {
  /** The user's sessions, `undefined` until they have loaded */
  sessions: DrinkingSessionList | null | undefined;

  /** The session in the live buffer */
  liveSession: DrinkingSession | undefined;

  /** The day it is now for the user (`useToday`) */
  today: DateString;

  /** The hour the user's day starts at */
  dayStartHour: DayStartHour;

  /** How far back `sessions` reaches (`SessionWindow.getLoadedFrom`) */
  loadedFrom: Timestamp | undefined;

  /** When the account's first session was (`earliest_session_at`) */
  earliestSessionAt: Timestamp | undefined;
};

/**
 * Whether the device holds everything there can be on the day. A session's day
 * goes by the clock where it took place, so the day counts from where it begins
 * first to where it ends last.
 */
function isDayHeld(
  day: DateString,
  {dayStartHour, earliestSessionAt, loadedFrom}: OwnDays,
): boolean {
  const midnight = Date.parse(day);
  // An entry made afterwards is at its day's midnight whatever hour the user's
  // day starts at, so the hour can't make a day begin later here.
  const firstBeginning = midnight - MAX_HOURS_AHEAD_OF_UTC * HOUR;
  const lastEnd = midnight + DAY + (MAX_HOURS_BEHIND_UTC + dayStartHour) * HOUR;
  return (
    (loadedFrom !== undefined && firstBeginning >= loadedFrom) ||
    (earliestSessionAt !== undefined && lastEnd <= earliestSessionAt)
  );
}

/**
 * Whether the user's day is known to have no session, so that a tap on it may
 * make one. Anything that isn't known makes it `false`: a second session for an
 * evening that's only missing on this device would be a mistake.
 */
function isKnownToBeEmpty(day: DateString, days: OwnDays): boolean {
  const {dayStartHour, liveSession, sessions, today} = days;
  return (
    !!sessions &&
    day <= today &&
    Object.keys(getDaySessions(day, sessions, liveSession, dayStartHour))
      .length === 0 &&
    isDayHeld(day, days)
  );
}

export {getDaySessions, isKnownToBeEmpty, isLeftOver};
export type {OwnDays};
