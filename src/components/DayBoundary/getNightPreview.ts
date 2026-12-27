/**
 * The night in the picture of the day boundary (`DayBoundaryPreview`): which
 * one it is, and what each of its two days holds when the day starts at a given
 * hour. It's drawn from 18:00 to 18:00 by what the clock showed, so a night on
 * which the clocks change still has midnight and noon where they belong.
 */
import {sessionsToDayMarking} from '@libs/DataHandling';
import {getMovedSessions} from '@libs/DayBoundaryPreview';
import {getSessionTimezone} from '@libs/DrinkingSessionUtils';
import {resolvePalette} from '@libs/SessionColorPalettes';
import {getDayOfSession, isStartClockTime} from '@libs/SessionDay';
import {getDay, getTimeOfDay, shiftDay} from '@libs/ZonedTime';
import type {SessionsCalendarMarking} from '@components/SessionsCalendar/DayComponent/types';
import CONST from '@src/CONST';
import type {
  DrinkingSession,
  DrinkingSessionList,
  Preferences,
} from '@src/types/onyx';
import type {DrinkingSessionId} from '@src/types/onyx/DrinkingSession';
import type {DateString} from '@src/types/onyx/OnyxCommon';
import type {DayStartHour} from '@src/types/onyx/Preferences';

/** The hour the picture begins and ends at, and how many hours that makes. */
const NIGHT_START_HOUR = 18;
const NIGHT_HOURS = 24;

/** The last hour a day can start at. A session after it is on its own date. */
const LAST_DAY_START_HOUR = Math.max(...CONST.DAY_BOUNDARY.HOURS);

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Left is the day before the hour, right the day after it. */
type NightSide = 'left' | 'right';

type NightSession = {
  sessionId: DrinkingSessionId;
  session: DrinkingSession;
};

/** Two days that follow each other, and the sessions that may count in them. */
type Night = Record<NightSide, DateString> & {
  sessions: NightSession[];

  /** Made up, for somebody with no session of their own to show */
  isSample: boolean;
};

/** One of the two days, as the calendar would draw it. */
type NightDay = {
  day: DateString;
  units: number;
  marking: SessionsCalendarMarking;
};

/** A session on the track, in hours from the picture's left edge. */
type NightBar = {
  sessionId: DrinkingSessionId;
  start: number;
  end: number;

  /** The day it counts in, whole */
  side: NightSide;
};

type NightPreview = Record<NightSide, NightDay> & {bars: NightBar[]};

const SAMPLE_DAY = '2026-12-11' as DateString;
const SAMPLE_TIMEZONE = 'Etc/UTC';

function getSampleSession(
  sessionId: DrinkingSessionId,
  start: number,
  end: number,
  units: number,
): NightSession {
  return {
    sessionId,
    session: {
      start_time: start,
      end_time: end,
      timezone: SAMPLE_TIMEZONE,
      type: CONST.SESSION.TYPES.LIVE,
      drinks: {[start]: {[CONST.DRINKS.KEYS.OTHER]: units}},
    },
  };
}

/** An evening of 5 units, and one more session of 2 after midnight. */
const SAMPLE_NIGHT: Night = {
  left: SAMPLE_DAY,
  right: shiftDay(SAMPLE_DAY, 1),
  isSample: true,
  sessions: [
    getSampleSession(
      'sample-evening',
      Date.UTC(2026, 11, 11, 20, 30),
      Date.UTC(2026, 11, 11, 23, 40),
      5,
    ),
    getSampleSession(
      'sample-night',
      Date.UTC(2026, 11, 12, 1, 30),
      Date.UTC(2026, 11, 12, 2, 35),
      2,
    ),
  ],
};

/**
 * The user's latest night with a session that the proposed hour moves, or the
 * sample one. It's the same night whatever hour is chosen, so that changing the
 * hour shows what it does to it.
 */
function getNight(sessions: DrinkingSessionList | null | undefined): Night {
  const {MIDNIGHT, SUGGESTED_HOUR} = CONST.DAY_BOUNDARY;
  const [latest] = getMovedSessions(sessions, {
    from: MIDNIGHT,
    to: SUGGESTED_HOUR,
  });
  if (!latest) {
    return SAMPLE_NIGHT;
  }

  const left = latest.to;
  const right = latest.from;
  // A session from the early hours of the day after them can count in the right
  // one.
  const dates = new Set([left, right, shiftDay(right, 1)]);
  return {
    left,
    right,
    isSample: false,
    sessions: Object.entries(sessions ?? {})
      .filter(([, session]) =>
        dates.has(
          getDay(Number(session?.start_time), getSessionTimezone(session)),
        ),
      )
      .map(([sessionId, session]) => ({sessionId, session})),
  };
}

/** How many hours after the picture's left edge the clock showed that time. */
function getHoursIntoNight(
  ts: number,
  timezone: string,
  left: DateString,
): number {
  const {hours, minutes} = getTimeOfDay(ts, timezone);
  const days =
    (Date.parse(getDay(ts, timezone)) - Date.parse(left)) / MS_PER_DAY;
  return days * 24 + hours + minutes / 60 - NIGHT_START_HOUR;
}

/** Where a session is on the track, or null for one that isn't on it. */
function getBar(
  {sessionId, session}: NightSession,
  day: DateString,
  {left, right}: Night,
): NightBar | null {
  // One entered afterwards has no time of day. It only counts in its day.
  if (!isStartClockTime(session) || (day !== left && day !== right)) {
    return null;
  }
  const timezone = getSessionTimezone(session);
  const start = getHoursIntoNight(Number(session.start_time), timezone, left);
  // One that's still running has no end. When the clocks go back, one can end at
  // an earlier hour than it began.
  const end = session.end_time
    ? Math.max(
        start,
        getHoursIntoNight(Number(session.end_time), timezone, left),
      )
    : start;
  const isFromNightBefore = start < LAST_DAY_START_HOUR - NIGHT_START_HOUR;
  const isOverBefore = start < 0 && end <= 0;
  if (isFromNightBefore || isOverBefore || start >= NIGHT_HOURS) {
    return null;
  }
  return {
    sessionId,
    start: Math.max(start, 0),
    end: Math.min(end, NIGHT_HOURS),
    side: day === left ? 'left' : 'right',
  };
}

/**
 * The night with a day that starts at `dayStartHour`. The two days come from the
 * same functions as the calendar's tiles, so they look like them.
 */
function getNightPreview(
  night: Night,
  dayStartHour: DayStartHour,
  preferences: Preferences,
): NightPreview {
  const ownUnits = preferences.drinks_to_units;
  const drawnWith: Preferences = night.isSample
    ? // The sample is in units already, whatever the user counts as one.
      {...preferences, drinks_to_units: {...ownUnits, other: 1}}
    : preferences;
  const sessionsWithDay = night.sessions.map(item => ({
    item,
    day: getDayOfSession(
      item.session,
      getSessionTimezone(item.session),
      dayStartHour,
    ),
  }));

  const getNightDay = (day: DateString): NightDay => {
    const dayMarking = sessionsToDayMarking(
      sessionsWithDay
        .filter(counted => counted.day === day)
        .map(({item}) => item.session),
      drawnWith,
    );
    return {
      day,
      units: dayMarking?.units ?? 0,
      // Without a session it's an alcohol-free day, as in the calendar.
      marking: dayMarking?.marking ?? {
        color: resolvePalette(preferences.session_color_palette).green,
        isAlcoholFree: true,
      },
    };
  };

  return {
    left: getNightDay(night.left),
    right: getNightDay(night.right),
    bars: sessionsWithDay
      .map(({item, day}) => getBar(item, day, night))
      .filter(bar => bar !== null)
      .sort((a, b) => a.start - b.start),
  };
}

export {getNight, getNightPreview, NIGHT_HOURS, NIGHT_START_HOUR};
export type {Night, NightBar, NightDay, NightPreview, NightSide};
