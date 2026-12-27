/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly, the way the server's updates do */

/** Whose hour counts, and what another one would change (docs/day-boundary.md). */
import Onyx from 'react-native-onyx';
import {
  getChosenDayStartHour,
  getDayStartHour,
  getOwnDayStartHour,
  subscribe,
} from '@libs/DayBoundary';
import {formatDayStartHour, getMovedSessions} from '@libs/DayBoundaryPreview';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  DrinkingSessionList,
  Preferences,
} from '@src/types/onyx';

const storing = (hour: unknown) =>
  ({day_start_hour: hour}) as Pick<Preferences, 'day_start_hour'>;

const setFlag = (isOn: boolean) =>
  Onyx.merge(ONYXKEYS.CONFIG, {feature_flags: {DAY_BOUNDARY: isOn}});

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  await Onyx.clear();
});

describe('the hour that counts', () => {
  it('is the one they chose, and midnight is one', () => {
    expect(getChosenDayStartHour(storing(6))).toBe(6);
    expect(getChosenDayStartHour(storing(12))).toBe(12);
    expect(getChosenDayStartHour(storing(0))).toBe(0);
    expect(getChosenDayStartHour({})).toBeUndefined();
    expect(getChosenDayStartHour(null)).toBeUndefined();
    expect(getChosenDayStartHour(undefined)).toBeUndefined();
  });

  it.each([13, -1, 5.5, NaN, '6', null, true, {}])(
    'is not a choice when %p is stored',
    stored => {
      expect(getChosenDayStartHour(storing(stored))).toBeUndefined();
    },
  );

  it('counts only while the feature is on', async () => {
    expect(getDayStartHour(storing(6))).toBe(0);
    await setFlag(true);
    expect(getDayStartHour(storing(6))).toBe(6);
    expect(getDayStartHour(storing(undefined))).toBe(0);
    expect(getDayStartHour(undefined)).toBe(0);
    await setFlag(false);
    expect(getDayStartHour(storing(6))).toBe(0);
  });

  it("is the signed-in user's own outside components, and tells of a change", async () => {
    const listener = jest.fn();
    const unsubscribe = subscribe(listener);
    await setFlag(true);
    expect(getOwnDayStartHour()).toBe(0);
    listener.mockClear();

    await Onyx.merge(ONYXKEYS.PREFERENCES, storing(6) as Preferences);
    expect(getOwnDayStartHour()).toBe(6);
    expect(listener).toHaveBeenCalled();
    listener.mockClear();

    await setFlag(false);
    expect(getOwnDayStartHour()).toBe(0);
    expect(listener).toHaveBeenCalled();
    listener.mockClear();

    unsubscribe();
    await setFlag(true);
    expect(getOwnDayStartHour()).toBe(6);
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('getMovedSessions', () => {
  const session = (
    start: string,
    more: Partial<DrinkingSession> = {},
  ): DrinkingSession => ({
    start_time: Date.parse(start),
    end_time: Date.parse(start) + 1000,
    timezone: 'Europe/Prague',
    type: CONST.SESSION.TYPES.LIVE,
    ...more,
  });

  const SESSIONS: DrinkingSessionList = {
    // 01:30 and 05:00 on Saturday 19 December, and 21:00 on it
    night: session('2026-12-19T00:30:00Z'),
    early: session('2026-12-19T04:00:00Z'),
    evening: session('2026-12-19T20:00:00Z'),
    // Entered for Saturday, and one that doesn't say
    entry: session('2026-12-19T00:30:00Z', {type: CONST.SESSION.TYPES.EDIT}),
    unmarked: session('2026-12-19T00:30:00Z', {type: undefined}),
    // 02:00 on Christmas Day, still running
    running: session('2026-12-25T01:00:00Z', {ongoing: true}),
    // 02:00 in New York, where it took place
    abroad: session('2026-12-20T07:00:00Z', {timezone: 'America/New_York'}),
    half: {timezone: 'Europe/Prague'} as DrinkingSession,
  };

  it('has the ones logged live after midnight, newest first', () => {
    expect(getMovedSessions(SESSIONS, {from: 0, to: 6})).toEqual([
      {
        sessionId: 'running',
        session: SESSIONS.running,
        from: '2026-12-25',
        to: '2026-12-24',
      },
      {
        sessionId: 'abroad',
        session: SESSIONS.abroad,
        from: '2026-12-20',
        to: '2026-12-19',
      },
      {
        sessionId: 'early',
        session: SESSIONS.early,
        from: '2026-12-19',
        to: '2026-12-18',
      },
      {
        sessionId: 'night',
        session: SESSIONS.night,
        from: '2026-12-19',
        to: '2026-12-18',
      },
    ]);
  });

  it('has only those between the two hours, whichever is later', () => {
    const moved = getMovedSessions(SESSIONS, {from: 6, to: 4});
    expect(moved.map(({sessionId, from, to}) => [sessionId, from, to])).toEqual(
      [['early', '2026-12-18', '2026-12-19']],
    );
  });

  it('is empty for the same hour and without sessions', () => {
    expect(getMovedSessions(SESSIONS, {from: 6, to: 6})).toEqual([]);
    expect(getMovedSessions({}, {from: 0, to: 6})).toEqual([]);
    expect(getMovedSessions(null, {from: 0, to: 6})).toEqual([]);
    expect(getMovedSessions(undefined, {from: 0, to: 6})).toEqual([]);
  });
});

it('writes the hour like any time in the app', () => {
  expect(formatDayStartHour(0)).toBe('00:00');
  expect(formatDayStartHour(6)).toBe('06:00');
  expect(formatDayStartHour(12)).toBe('12:00');
});
