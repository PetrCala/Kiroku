/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly, the way the server's updates do */

/**
 * A friend's calendar and month card, for a reader whose own day starts at
 * another hour (docs/day-boundary.md): the friend's sessions are on the friend's
 * days, the same ones the friend sees, and only today is the reader's. The feed
 * card has the same in `SessionFeedCard.test.tsx`.
 */
import {renderHook} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import useLazyMarkedDates from '@hooks/useLazyMarkedDates';
import useUserMonthlyStats from '@hooks/useUserMonthlyStats';
import {dateToDateData} from '@libs/DataHandling';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  DrinkingSessionList,
  Preferences,
} from '@src/types/onyx';
import type {DayStartHour} from '@src/types/onyx/Preferences';

const FRIEND = 'friend';

jest.mock('@context/global/FirebaseContext', () => {
  const auth = {currentUser: {uid: 'me'}};
  return {__esModule: true, useFirebase: () => ({auth})};
});
jest.mock('@components/OnyxProvider', () => {
  const users = {me: {timezone: {selected: 'Europe/Prague'}}};
  return {__esModule: true, useUserData: () => users};
});
jest.mock('@libs/TimezoneUtils', () => ({
  ...jest.requireActual<Record<string, unknown>>('@libs/TimezoneUtils'),
  getDeviceTimezone: () => 'Europe/Prague',
}));

const beer = (start: string): DrinkingSession => ({
  start_time: Date.parse(start),
  end_time: Date.parse(start) + 1000,
  timezone: 'Europe/Prague',
  type: CONST.SESSION.TYPES.LIVE,
  drinks: {[Date.parse(start)]: {beer: 1}},
});

const SESSIONS: DrinkingSessionList = {
  // 05:00 on Tuesday 1 December and on Tuesday 15 December
  first: beer('2026-12-01T04:00:00Z'),
  latest: beer('2026-12-15T04:00:00Z'),
};

const preferencesWith = (hour?: DayStartHour): Preferences =>
  ({
    first_day_of_week: 'Monday',
    units_to_colors: {orange: 10, yellow: 5},
    drinks_to_units: {beer: 1},
    ...(hour !== undefined && {day_start_hour: hour}),
  }) as unknown as Preferences;

async function openAs(ownHour: DayStartHour | undefined, now: string) {
  await Onyx.multiSet({
    [ONYXKEYS.CONFIG]: {feature_flags: {DAY_BOUNDARY: true}},
    [ONYXKEYS.PREFERENCES]: preferencesWith(ownHour),
  });
  jest.useFakeTimers({
    now: Date.parse(now),
    // What an async `act` waits on.
    doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate'],
  });
}

function calendarOf(preferences: Preferences) {
  const {result} = renderHook(() =>
    useLazyMarkedDates(FRIEND, SESSIONS, preferences, undefined, {
      deriveDownToOldestSession: true,
    }),
  );
  return {
    days: [...result.current.sessionEntriesByDay.keys()].sort(),
    lastDay: result.current.lastDay,
  };
}

function monthOf(preferences: Preferences, month: Date) {
  const {result} = renderHook(() =>
    useUserMonthlyStats({
      userID: FRIEND,
      visibleDate: dateToDateData(month),
      drinkingSessionData: SESSIONS,
      preferences,
      isLoading: false,
    }),
  );
  const {current, isCurrentMonth} = result.current;
  return {units: current.totalUnits, isCurrentMonth};
}

const NOVEMBER = new Date(2026, 10, 15, 12);
const DECEMBER = new Date(2026, 11, 15, 12);

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  await Onyx.clear();
});

afterEach(() => {
  jest.useRealTimers();
});

// 13:00 on Tuesday 15 December, past everybody's hour
const AFTERNOON = '2026-12-15T12:00:00Z';

it.each<{own: DayStartHour | undefined}>([
  {own: undefined},
  {own: 4},
  {own: 6},
  {own: 12},
])("has the friend's days, with $own as the reader's hour", async ({own}) => {
  await openAs(own, AFTERNOON);
  expect(calendarOf(preferencesWith(6))).toEqual({
    days: ['2026-11-30', '2026-12-14'],
    lastDay: '2026-12-15',
  });
  expect(monthOf(preferencesWith(6), NOVEMBER).units).toBe(1);
  expect(monthOf(preferencesWith(6), DECEMBER).units).toBe(1);

  // One who hasn't chosen is on midnight, whatever the reader chose.
  expect(calendarOf(preferencesWith())).toEqual({
    days: ['2026-12-01', '2026-12-15'],
    lastDay: '2026-12-15',
  });
  expect(monthOf(preferencesWith(), NOVEMBER).units).toBe(0);
  expect(monthOf(preferencesWith(), DECEMBER).units).toBe(2);
});

it("ends on the reader's today, or on a later day the friend is on", async () => {
  // 05:30 on Tuesday, still Monday for the reader
  await openAs(6, '2026-12-15T04:30:00Z');
  expect(calendarOf(preferencesWith(6)).lastDay).toBe('2026-12-14');
  // For this friend it's Tuesday, and there's a session on it.
  expect(calendarOf(preferencesWith(4))).toEqual({
    days: ['2026-12-01', '2026-12-15'],
    lastDay: '2026-12-15',
  });
});

it("is in the reader's month until the reader's day starts", async () => {
  // 05:30 on 1 December
  await openAs(6, '2026-12-01T04:30:00Z');
  expect(monthOf(preferencesWith(6), NOVEMBER).isCurrentMonth).toBe(true);
  jest.useRealTimers();
  await openAs(4, '2026-12-01T04:30:00Z');
  expect(monthOf(preferencesWith(6), NOVEMBER).isCurrentMonth).toBe(false);
});
