/**
 * The rules behind adding drinks to a day (docs/home-day-menu.md, 1.3 and 2):
 * when a running session looks left over, and when a day is known to be empty.
 */
import {getDaySessions, isKnownToBeEmpty, isLeftOver} from '@libs/HomeDayMenu';
import type {OwnDays} from '@libs/HomeDayMenu';
import CONST from '@src/CONST';
import type {DrinkingSession} from '@src/types/onyx';
import type {DateString} from '@src/types/onyx/OnyxCommon';
import type {SessionEntry} from '@src/types/onyx/SessionEntries';

const ZONE = 'Europe/Prague';
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
/** An instant by the clock in Prague, in winter. */
const at = (time: string) => Date.parse(`${time}:00+01:00`);
const day = (date: string) => date as DateString;

const drink = (ts: number): SessionEntry =>
  ({ts, key: 'beer', count: 1, source: 'phone'}) as SessionEntry;

function running(start: string, ...drinks: string[]): DrinkingSession {
  return {
    id: 'live',
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    type: CONST.SESSION.TYPES.LIVE,
    timezone: ZONE,
    start_time: at(start),
    ongoing: true,
    entries: Object.fromEntries(
      drinks.map((time, index) => [`e${index}`, drink(at(time))]),
    ),
  };
}

describe('isLeftOver', () => {
  const night = running(
    '2026-12-27T19:00',
    '2026-12-27T19:05',
    '2026-12-27T23:40',
  );
  const looksLeftOver = (session: DrinkingSession, now: string) =>
    isLeftOver(session, at(now), ZONE);

  it.each([
    ['the same evening', '2026-12-27T22:00', false],
    ['hours after the last drink, before six', '2026-12-28T05:59', false],
    ['at six, hours after the last drink', '2026-12-28T06:00', true],
    ['the next evening', '2026-12-28T19:00', true],
  ])('%s', (_when, now, expected) => {
    expect(looksLeftOver(night, now)).toBe(expected);
  });

  it('waits four hours from the last drink', () => {
    const long = running('2026-12-27T22:00', '2026-12-28T04:30');
    expect(looksLeftOver(long, '2026-12-28T08:29')).toBe(false);
    expect(looksLeftOver(long, '2026-12-28T08:30')).toBe(true);
  });

  it('goes by the last drink, not the first', () => {
    const long = running(
      '2026-12-27T19:00',
      '2026-12-27T19:00',
      '2026-12-28T05:00',
    );
    expect(looksLeftOver(long, '2026-12-28T07:00')).toBe(false);
    expect(looksLeftOver(long, '2026-12-28T09:00')).toBe(true);
  });

  it('goes by the start without a drink', () => {
    const empty = running('2026-12-28T03:00');
    expect(looksLeftOver(empty, '2026-12-28T06:59')).toBe(false);
    expect(looksLeftOver(empty, '2026-12-28T07:00')).toBe(true);
  });

  it('is never so for one started after six the same day', () => {
    const brunch = running('2026-12-28T06:30', '2026-12-28T07:00');
    expect(looksLeftOver(brunch, '2026-12-28T23:59')).toBe(false);
    expect(looksLeftOver(brunch, '2026-12-29T06:00')).toBe(true);
  });

  it('has its six o’clock on the clock of the device', () => {
    const now = at('2026-12-28T06:30');
    expect(isLeftOver(night, now, 'Europe/Prague')).toBe(true);
    // 05:30 in London.
    expect(isLeftOver(night, now, 'Europe/London')).toBe(false);
  });

  it('is not said about a session whose start is missing', () => {
    const broken = {id: 'live', ongoing: true} as DrinkingSession;
    expect(looksLeftOver(broken, '2026-12-28T12:00')).toBe(false);
  });
});

describe('getDaySessions', () => {
  const stored = running('2026-12-27T20:00');

  it('has the running session as it is now', () => {
    const live = {...stored, note: 'now'};
    expect(getDaySessions(day('2026-12-27'), {live: stored}, live, 0)).toEqual({
      live,
    });
    const moved = {...stored, start_time: at('2026-12-26T20:00')};
    expect(getDaySessions(day('2026-12-27'), {live: stored}, moved, 0)).toEqual(
      {},
    );
  });

  it('has nothing of a live buffer that has ended', () => {
    expect(
      getDaySessions(day('2026-12-27'), {}, {...stored, ongoing: false}, 0),
    ).toEqual({});
  });
});

describe('isKnownToBeEmpty', () => {
  const TODAY = day('2026-12-28');
  const EMPTY = day('2026-12-20');
  const known: OwnDays = {
    sessions: {},
    liveSession: undefined,
    today: TODAY,
    dayStartHour: 0,
    loadedFrom: Date.parse('2026-09-01'),
    earliestSessionAt: Date.parse('2025-01-10T20:00Z'),
  };
  const isEmpty = (date: DateString, changes: Partial<OwnDays> = {}) =>
    isKnownToBeEmpty(date, {...known, ...changes});

  it('is so for an empty day the device holds, today included', () => {
    expect(isEmpty(EMPTY)).toBe(true);
    expect(isEmpty(TODAY)).toBe(true);
  });

  it('is not before the sessions have loaded', () => {
    expect(isEmpty(EMPTY, {sessions: undefined})).toBe(false);
    expect(isEmpty(EMPTY, {sessions: null})).toBe(false);
  });

  it('is not for a day after today', () => {
    expect(isEmpty(day('2026-12-29'))).toBe(false);
  });

  it('is not for a day with a session', () => {
    const sessions = {
      s1: {...running('2026-12-20T20:00'), ongoing: false},
    };
    expect(isEmpty(EMPTY, {sessions})).toBe(false);
    expect(isEmpty(day('2026-12-21'), {sessions})).toBe(true);
  });

  it('is not for the day of the running session, stored or not', () => {
    const liveSession = running('2026-12-28T18:00');
    expect(isEmpty(TODAY, {liveSession})).toBe(false);
    expect(isEmpty(day('2026-12-27'), {liveSession})).toBe(true);
  });

  it('goes by the day the user’s day puts a session on', () => {
    const sessions = {s1: {...running('2026-12-21T02:00'), ongoing: false}};
    expect(isEmpty(EMPTY, {sessions, dayStartHour: 6})).toBe(false);
    expect(isEmpty(day('2026-12-21'), {sessions, dayStartHour: 6})).toBe(true);
  });

  describe('older than what the device holds', () => {
    it('is not, from the first day that isn’t held whole', () => {
      const loadedFrom = Date.parse('2026-10-01');
      expect(isEmpty(day('2026-10-02'), {loadedFrom})).toBe(true);
      // It began on 30 September in UTC, on the far side of the date line.
      expect(isEmpty(day('2026-10-01'), {loadedFrom})).toBe(false);
      expect(isEmpty(day('2026-08-15'), {loadedFrom})).toBe(false);
    });

    it('is not while nobody knows how far back that is', () => {
      expect(isEmpty(EMPTY, {loadedFrom: undefined})).toBe(false);
      expect(
        isEmpty(EMPTY, {loadedFrom: undefined, earliestSessionAt: undefined}),
      ).toBe(false);
    });

    it('is so for the whole past once all of it is here', () => {
      expect(isEmpty(day('2012-05-01'), {loadedFrom: 0})).toBe(true);
    });
  });

  describe('before the first session', () => {
    it('is so, loaded or not', () => {
      expect(isEmpty(day('2024-12-31'))).toBe(true);
      expect(isEmpty(day('2024-12-31'), {loadedFrom: undefined})).toBe(true);
    });

    it('is not on its day, nor right before it', () => {
      expect(isEmpty(day('2025-01-10'))).toBe(false);
      const midnight = Date.parse('2025-01-10');
      // The 9th lasts until noon UTC of the 10th in the last place to end it.
      expect(
        isEmpty(day('2025-01-09'), {earliestSessionAt: midnight + 12 * HOUR}),
      ).toBe(true);
      expect(
        isEmpty(day('2025-01-09'), {
          earliestSessionAt: midnight + 12 * HOUR - 1,
        }),
      ).toBe(false);
      // And six hours longer for somebody whose day starts at six.
      expect(
        isEmpty(day('2025-01-09'), {
          earliestSessionAt: midnight + 12 * HOUR,
          dayStartHour: 6,
        }),
      ).toBe(false);
      expect(
        isEmpty(day('2025-01-08'), {
          earliestSessionAt: midnight + DAY,
          dayStartHour: 6,
        }),
      ).toBe(true);
    });

    it('is not known without it', () => {
      expect(isEmpty(day('2024-12-31'), {earliestSessionAt: undefined})).toBe(
        false,
      );
    });
  });
});
