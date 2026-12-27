/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what the device holds */

/**
 * Everything that puts a session on a day, for somebody whose day starts at
 * another hour (docs/day-boundary.md). The rule has its own test,
 * `SessionDay.test.ts`; this one is about who asks it.
 */
import Onyx from 'react-native-onyx';
import {groupSessionsByMonth} from '@components/SessionsCalendar/deriveCalendarMonth';
import {getLastCalendarDay, getTrackingStartDay} from '@libs/CalendarBounds';
import {calculateThisMonthUnits, dateToDateData} from '@libs/DataHandling';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import buildDrinkEvents from '@libs/Statistics/events';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession, DrinkingSessionList} from '@src/types/onyx';
import type {DateString} from '@src/types/onyx/OnyxCommon';
import type {DayStartHour, DrinksToUnits} from '@src/types/onyx/Preferences';
import type {SelectedTimezone} from '@src/types/onyx/UserData';

const PRAGUE: SelectedTimezone = 'Europe/Prague';
const NEW_YORK: SelectedTimezone = 'America/New_York';

const UNITS = {beer: 1} as DrinksToUnits;

const day = (text: string) => text as DateString;

/** A session with one beer at its start. */
function session(
  start: string,
  more: Partial<DrinkingSession> = {},
): DrinkingSession {
  const startTime = Date.parse(start);
  return {
    start_time: startTime,
    end_time: startTime + 60 * 60 * 1000,
    timezone: PRAGUE,
    type: CONST.SESSION.TYPES.LIVE,
    drinks: {[startTime]: {beer: 1}},
    ...more,
  };
}

/** Prague is an hour ahead of UTC on all of these. */
const SESSIONS: DrinkingSessionList = {
  // Friday 30 October, 21:00
  evening: session('2026-10-30T20:00:00Z'),
  // Sunday 1 November, 01:30, 05:59 and 06:00
  night: session('2026-11-01T00:30:00Z'),
  before: session('2026-11-01T04:59:00Z'),
  morning: session('2026-11-01T05:00:00Z'),
  // Entered afterwards for 1 November, and one that doesn't say
  entry: session('2026-10-31T23:00:00Z', {type: CONST.SESSION.TYPES.EDIT}),
  unmarked: session('2026-11-01T00:30:00Z', {type: undefined}),
  // One instant with the first one of the night, on Saturday in New York
  abroad: session('2026-11-01T00:30:00Z', {timezone: NEW_YORK}),
};

/** Which of them are on Saturday, the last day of October. */
const ON_SATURDAY: Array<[DayStartHour, string[]]> = [
  [0, ['abroad']],
  [4, ['abroad', 'night']],
  [6, ['abroad', 'before', 'night']],
  [12, ['abroad', 'before', 'morning', 'night']],
];

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  await Onyx.clear();
});

describe.each(ON_SATURDAY)('with a day that starts at %i', (hour, saturday) => {
  const ids = Object.keys(SESSIONS);
  const sunday = ids
    .filter(id => id !== 'evening' && !saturday.includes(id))
    .sort();

  it('finds the sessions of a day', () => {
    const on = (text: string) =>
      Object.keys(
        DSUtils.getSingleDayDrinkingSessions(day(text), SESSIONS, hour),
      ).sort();
    expect(on('2026-10-30')).toEqual(['evening']);
    expect(on('2026-10-31')).toEqual(saturday);
    expect(on('2026-11-01')).toEqual(sunday);
  });

  it('finds the sessions of a month', () => {
    const inMonth = (month: string) =>
      DSUtils.getSingleMonthDrinkingSessions(
        month,
        Object.values(SESSIONS),
        hour,
      ).length;
    expect(inMonth('2026-10')).toBe(saturday.length + 1);
    expect(inMonth('2026-11')).toBe(sunday.length);
  });

  it('counts the units of a month', () => {
    const unitsOn = (date: Date) =>
      calculateThisMonthUnits(
        dateToDateData(date),
        Object.values(SESSIONS),
        UNITS,
        hour,
      );
    expect(unitsOn(new Date(2026, 9, 31, 12))).toBe(saturday.length + 1);
    expect(unitsOn(new Date(2026, 10, 1, 12))).toBe(sunday.length);
  });

  it('puts them on the days of the calendar', () => {
    const months = groupSessionsByMonth(SESSIONS, PRAGUE, hour);
    const idsOn = (monthKey: string, text: string) =>
      (months.get(monthKey)?.get(day(text)) ?? [])
        .map(({sessionId}) => sessionId)
        .sort();
    expect(idsOn('2026-10', '2026-10-31')).toEqual(saturday);
    expect(idsOn('2026-11', '2026-11-01')).toEqual(sunday);
  });

  it('puts their drinks on the days of the statistics', () => {
    const events = buildDrinkEvents(
      {me: SESSIONS},
      UNITS,
      CONST.DRINK_DEFAULTS,
      PRAGUE,
      1,
      hour,
    );
    const drinksOn = (text: string) =>
      events.filter(({localDay}) => localDay === text).length;
    expect(drinksOn('2026-10-31')).toBe(saturday.length);
    expect(drinksOn('2026-11-01')).toBe(sunday.length);
    // The month, the week and the weekday are the day's too.
    const inOctober = events.filter(({localMonth}) => localMonth === '2026-10');
    expect(inOctober).toHaveLength(saturday.length + 1);
    events.forEach(({localDay, localIsoWeek, localDow, isWeekend}) => {
      const isFriday = localDay === '2026-10-30';
      expect(localIsoWeek).toBe('2026-W44');
      expect(isWeekend).toBe(!isFriday);
      // Friday is 4 when the week starts on Monday.
      expect(localDow).toBe(
        4 + ['2026-10-30', '2026-10-31', '2026-11-01'].indexOf(localDay),
      );
    });
    // The hour of a drink stays the clock's.
    const night = events.find(({sessionId}) => sessionId === 'night');
    expect(night?.localHour).toBe(1);
  });
});

describe('buildDrinkEvents', () => {
  it('works them out again for another hour, with the same sessions', () => {
    const daysWith = (hour: DayStartHour) =>
      buildDrinkEvents(
        {me: SESSIONS},
        UNITS,
        CONST.DRINK_DEFAULTS,
        PRAGUE,
        1,
        hour,
      ).map(({localDay}) => localDay);
    expect(daysWith(6)).not.toEqual(daysWith(0));
  });

  it('changes the week and the year with the day', () => {
    // Friday 1 January 2027, 02:00, and Monday the 4th, 02:00
    const [newYear, monday] = buildDrinkEvents(
      {
        me: {
          newYear: session('2027-01-01T01:00:00Z'),
          monday: session('2027-01-04T01:00:00Z'),
        },
      },
      UNITS,
      CONST.DRINK_DEFAULTS,
      PRAGUE,
      1,
      6,
    );
    expect(newYear).toMatchObject({
      localDay: '2026-12-31',
      localMonth: '2026-12',
    });
    expect(monday).toMatchObject({
      localDay: '2027-01-03',
      localIsoWeek: '2026-W53',
      localDow: 6,
      isWeekend: true,
    });
  });
});

describe('isDifferentDay', () => {
  it("compares both places' days by the same hour", () => {
    // 07:00 in Prague and 01:00 in New York on 26 December
    const early = session('2026-12-26T06:00:00Z');
    expect(DSUtils.isDifferentDay(early, NEW_YORK, 0)).toBe(false);
    expect(DSUtils.isDifferentDay(early, NEW_YORK, 6)).toBe(true);
    // 05:00 and 23:00 the evening before
    const night = session('2026-12-26T04:00:00Z');
    expect(DSUtils.isDifferentDay(night, NEW_YORK, 0)).toBe(true);
    expect(DSUtils.isDifferentDay(night, NEW_YORK, 6)).toBe(false);
  });
});

describe("a session's day and start in words", () => {
  const night = session('2026-12-26T00:30:00Z');
  const dayInWords = (one: DrinkingSession, hour: DayStartHour) =>
    DSUtils.getLocalizedSessionDay(
      one,
      hour,
      CONST.DATE.MONTH_DAY_YEAR_ABBR_FORMAT,
    );

  it('has the weekday by the clock next to the day it was before', () => {
    expect(dayInWords(night, 6)).toBe('Dec 25, 2026');
    expect(DSUtils.getLocalizedSessionStart(night, 6)).toBe('Sat 01:30');
  });

  it.each<[string, DrinkingSession, DayStartHour]>([
    ['on midnight', night, 0],
    ['past the hour', night, 1],
    ['entered for that day', {...night, type: CONST.SESSION.TYPES.EDIT}, 6],
  ])('has the time alone %s', (_, one, hour) => {
    expect(dayInWords(one, hour)).toBe('Dec 26, 2026');
    expect(DSUtils.getLocalizedSessionStart(one, hour)).toBe('01:30');
  });

  it("goes by the session's clock", () => {
    // 19:30 on Friday there
    const abroad = {...night, timezone: NEW_YORK};
    expect(dayInWords(abroad, 6)).toBe('Dec 25, 2026');
    expect(DSUtils.getLocalizedSessionStart(abroad, 6)).toBe('19:30');
  });
});

describe('the ends of the calendar', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it("stays on a today that's still yesterday by the clock", () => {
    // 02:00 on Saturday 26 December, with a session since 01:30
    jest.useFakeTimers({now: Date.parse('2026-12-26T01:00:00Z')});
    const friday = new Date(2026, 11, 25, 12).getTime();
    const running = session('2026-12-26T00:30:00Z', {ongoing: true});
    expect(getLastCalendarDay(friday, {}, running, 6)).toBe('2026-12-25');
    // Entered for Saturday already, which is a day later than today
    const entry = session('2026-12-25T23:00:00Z', {
      type: CONST.SESSION.TYPES.EDIT,
    });
    expect(getLastCalendarDay(friday, {entry}, running, 6)).toBe('2026-12-26');
  });

  it("has a friend's later day, whose day starts before the reader's", () => {
    jest.useFakeTimers({now: Date.parse('2026-12-26T10:00:00Z')});
    // The reader's day starts at 12, so at 11:00 it's still Friday.
    const friday = new Date(2026, 11, 25, 12).getTime();
    const list = {s1: session('2026-12-26T05:30:00Z')};
    expect(getLastCalendarDay(friday, list, undefined, 6)).toBe('2026-12-26');
    expect(getLastCalendarDay(friday, list, undefined, 12)).toBe('2026-12-25');
  });

  it('starts on the day of the first session, even if another began before it', () => {
    const list = {
      // Entered for Saturday the 26th, and one from its night, still Friday's
      entry: session('2026-12-25T23:00:00Z', {type: CONST.SESSION.TYPES.EDIT}),
      night: session('2026-12-26T00:30:00Z'),
      later: session('2026-12-27T19:00:00Z'),
    };
    expect(getTrackingStartDay(undefined, list, 0)).toBe('2026-12-26');
    expect(getTrackingStartDay(undefined, list, 6)).toBe('2026-12-25');
  });
});
