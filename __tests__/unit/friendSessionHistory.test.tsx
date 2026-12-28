/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) and per-user map keys are dictated by the real shapes */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what the device holds */

/**
 * How far back a friend's enlarged calendar goes, on the real request pipeline
 * (hook -> action -> API -> middleware -> OnyxUpdates -> Onyx) with only the
 * HTTP layer stubbed. The two lists are stubbed as well: they say what they were
 * given, and `scrollToTop` does what a scroll up to their oldest row does.
 */
import {act, cleanup, render} from '@testing-library/react-native';
import React from 'react';
import Onyx from 'react-native-onyx';
import type {OnyxUpdate} from 'react-native-onyx';
import OnyxProvider from '@components/OnyxProvider';
import SessionsCalendar from '@components/SessionsCalendar';
import type {CalendarMonthData} from '@components/SessionsCalendar/deriveCalendarMonth';
import useDrinkingSessionsFetch from '@hooks/useDrinkingSessionsFetch';
import {READ_COMMANDS} from '@libs/API/types';
import {dateStringToDate, dateToDateData} from '@libs/DataHandling';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Preferences} from '@src/types/onyx';
import type {DateString} from '@src/types/onyx/OnyxCommon';
import settleTurns from '../utils/settleTurns';

// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

const mockXhr = jest.fn();
jest.mock('@libs/HttpUtils', () => ({
  __esModule: true,
  default: {
    xhr: (command: string, data: Record<string, unknown>): Promise<unknown> =>
      mockXhr(command, data) as Promise<unknown>,
    cancelPendingRequests: jest.fn(),
  },
}));
jest.mock('@context/global/FirebaseContext', () => {
  const auth = {currentUser: {uid: 'user-1'}};
  return {useFirebase: () => ({auth})};
});
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: 'user-1'}}),
}));
// The sequential queue only flushes from the leader client.
jest.mock('@libs/ActiveClientManager', () => ({
  isClientTheLeader: () => true,
  isReady: () => true,
}));
jest.mock('@libs/Pusher/pusher', () => ({getPusherSocketID: () => ''}));
jest.mock('@react-native-community/netinfo', () =>
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return
  require('@react-native-community/netinfo/jest/netinfo-mock'),
);
jest.mock('@react-navigation/native', () => ({useIsFocused: () => true}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn(), goBack: jest.fn()},
}));
jest.mock('@libs/Localize', () => ({translateLocal: (key: string) => key}));
jest.mock('@hooks/useStartEditSessionForDate', () => ({
  __esModule: true,
  default: () => jest.fn(),
}));
jest.mock('@hooks/useResolvedPalette', () => {
  const palette = {
    green: '#00ff00',
    yellow: '#ffff00',
    orange: '#ff8800',
    red: '#ff0000',
    black: '#000000',
  };
  return {__esModule: true, default: () => palette};
});

// The real one goes by a clock that moves.
jest.mock(
  'lodash/debounce',
  () => (callback: (...args: unknown[]) => void) =>
    Object.assign((...args: unknown[]) => setTimeout(callback, 0, ...args), {
      cancel: () => undefined,
    }),
);

type ListProps = {
  canLoadOlder?: boolean;
  onRequestOlder?: (earliestVisible: Date) => void;
  calendarMonths?: CalendarMonthData[];
  sessionEntriesByDay?: Map<DateString, unknown[]>;
};

/** What the list on screen was given last. */
let mockList: ListProps | undefined;
/** What every render so far said about there being more to load. */
let mockCanLoadOlder: Array<boolean | undefined> = [];
const mockDrawList = (props: ListProps) => {
  mockList = props;
  mockCanLoadOlder.push(props.canLoadOlder);
  return null;
};
jest.mock('@components/SessionsCalendar/SessionsCalendarWeekListView', () => ({
  __esModule: true,
  default: (props: ListProps) => mockDrawList(props),
}));
jest.mock('@components/SessionsCalendar/DayOverviewListView', () => ({
  __esModule: true,
  default: (props: ListProps) => mockDrawList(props),
}));
jest.mock('@components/SessionsCalendar/SessionsCalendarView', () => ({
  __esModule: true,
  default: (props: ListProps) => mockDrawList(props),
}));
jest.mock('@components/SessionsCalendar/DayDrillDownSheet', () => ({
  __esModule: true,
  default: () => null,
}));

jest.setTimeout(30000);

const FRIEND = 'friend-1';
/** 15 June from Los Angeles to Auckland. */
const NOW = new Date('2026-06-15T10:30:00Z');
const PREFERENCES = {
  first_day_of_week: 'Monday',
  units_to_colors: {yellow: 5, orange: 10},
  drinks_to_units: {beer: 1},
} as unknown as Preferences;

type Mode = 'compact' | 'fullscreen' | 'dayList';
type Session = {
  start_time: number;
  timezone: string;
  drinks: Record<number, {beer: number}>;
  visibility?: string;
};

/** The friend's sessions as the server holds them. */
let server: Record<string, Session>;
/** Whether the friend lets this user see them. */
let isShared: boolean;

function session(start: string, visibility?: string): Session {
  const startTime = Date.parse(start);
  return {
    start_time: startTime,
    timezone: 'Europe/Prague',
    drinks: {[startTime]: {beer: 1}},
    visibility,
  };
}

/** `GET /v1/users/:uid/sessions`: a window, or a page when it has a `limit`. */
function answer(data: Record<string, unknown>) {
  const reply = (sessions: unknown) => ({
    jsonCode: 200,
    onyxData: [
      {
        onyxMethod: Onyx.METHOD.MERGE,
        key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
        value: {[FRIEND]: sessions},
      } as OnyxUpdate,
    ],
  });
  if (!isShared) {
    return reply(null);
  }
  const from = Number(data.from ?? 0);
  const before = Number(data.before ?? Number.POSITIVE_INFINITY);
  const limit = Number(data.limit ?? Number.POSITIVE_INFINITY);
  const matching = Object.entries(server)
    .filter(
      ([, {start_time: start}]) => Number(start) >= from && start < before,
    )
    .sort(([, a], [, b]) => b.start_time - a.start_time);
  const page = matching.slice(0, limit);
  const visible = Object.fromEntries(
    page.filter(([, {visibility}]) => visibility !== 'private'),
  );
  const nextCursor =
    matching.length > limit ? (page.at(-1)?.[1].start_time ?? null) : null;
  return {
    ...reply(visible),
    ...(data.limit !== undefined && {
      sessionsPage: {nextCursor, count: Object.keys(visible).length},
    }),
  };
}

const readsOf = (command: string) =>
  mockXhr.mock.calls
    .filter(([sent]) => sent === command)
    .map(([, data]) => data as Record<string, unknown>);
const pageReads = () => readsOf(READ_COMMANDS.OPEN_SESSIONS_PAGE);
const windowReads = () => readsOf(READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS);

/** Stops the clock at `NOW`, `new Date()` included. Timers stay real. */
function setClock(): void {
  jest.useFakeTimers({
    now: NOW,
    doNotFake: [
      'hrtime',
      'nextTick',
      'performance',
      'queueMicrotask',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'requestIdleCallback',
      'cancelIdleCallback',
      'setImmediate',
      'clearImmediate',
      'setInterval',
      'clearInterval',
      'setTimeout',
      'clearTimeout',
    ],
  });
}

function FriendCalendar({mode}: {mode: Mode}) {
  const {data, isLoading, isFetchingOlderMonths} =
    useDrinkingSessionsFetch(FRIEND);
  if (isLoading) {
    return null;
  }
  return (
    <SessionsCalendar
      userID={FRIEND}
      mode={mode}
      visibleDate={dateToDateData(NOW)}
      onDateChange={() => undefined}
      drinkingSessionData={data}
      preferences={PREFERENCES}
      isFetchingOlderMonths={isFetchingOlderMonths}
    />
  );
}

async function open(mode: Mode): Promise<void> {
  render(
    <OnyxProvider>
      <FriendCalendar mode={mode} />
    </OnyxProvider>,
  );
  await settleTurns(40);
}

/** The days with a session in the list, oldest first. */
function daysWithSessions(): string[] {
  const days =
    mockList?.sessionEntriesByDay ??
    new Map(
      mockList?.calendarMonths?.flatMap(month => [...month.entriesByDay]),
    );
  return [...days.keys()].sort();
}

/** The day at the top of the list: the week list also has days without one. */
function topDay(): string | undefined {
  const [firstMonth] = mockList?.calendarMonths ?? [];
  return firstMonth ? `${firstMonth.monthKey}-01` : daysWithSessions().at(0);
}

/** Scrolls up to the oldest row, once. */
function requestOlder(): void {
  const day = topDay();
  if (day) {
    act(() => mockList?.onRequestOlder?.(dateStringToDate(day as DateString)));
  }
}

/** Scrolls up until the list has no more to load. */
async function scrollToTop(): Promise<void> {
  for (let i = 0; i < 10 && mockList?.canLoadOlder; i++) {
    requestOlder();
    // eslint-disable-next-line no-await-in-loop -- one scroll after another
    await settleTurns();
  }
}

async function setOffline(isOffline: boolean): Promise<void> {
  const {ONLINE, OFFLINE} = CONST.NETWORK.NETWORK_STATUS;
  Onyx.merge(ONYXKEYS.NETWORK, {
    isOffline,
    networkStatus: isOffline ? OFFLINE : ONLINE,
  });
  await settleTurns();
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  mockList = undefined;
  mockCanLoadOlder = [];
  server = {};
  isShared = true;
  mockXhr.mockReset();
  mockXhr.mockImplementation(
    (_command: string, data: Record<string, unknown>) =>
      Promise.resolve(answer(data)),
  );
  await Onyx.clear();
  await settleTurns();
  setClock();
});

afterEach(() => {
  cleanup();
  jest.useRealTimers();
});

describe.each<Mode>(['fullscreen', 'dayList'])(
  "a friend's %s calendar",
  mode => {
    it('has a session from before a year without one', async () => {
      server = {old: session('2025-02-10T20:00:00Z')};
      await open(mode);
      await scrollToTop();

      expect(daysWithSessions()).toEqual(['2025-02-10']);
      expect(mockList?.canLoadOlder).toBe(false);
    });

    it('goes on past a long break', async () => {
      server = {
        recent: session('2026-05-20T20:00:00Z'),
        older: session('2023-04-10T20:00:00Z'),
        oldest: session('2020-01-05T20:00:00Z'),
      };
      await open(mode);
      await scrollToTop();

      expect(daysWithSessions()).toEqual([
        '2020-01-05',
        '2023-04-10',
        '2026-05-20',
      ]);
      expect(mockList?.canLoadOlder).toBe(false);
    });

    it('asks once when there is nothing older, and not again on the next visit', async () => {
      server = {recent: session('2026-05-20T20:00:00Z')};
      await open(mode);
      await scrollToTop();
      expect(mockList?.canLoadOlder).toBe(false);
      expect(pageReads()).toHaveLength(1);

      cleanup();
      await open(mode);
      expect(mockList?.canLoadOlder).toBe(false);
      expect(pageReads()).toHaveLength(1);
    });

    it('asks nothing while the sessions reach the far end of the window', async () => {
      server = {
        recent: session('2026-05-20T20:00:00Z'),
        edge: session('2025-06-02T20:00:00Z'),
        older: session('2025-01-05T20:00:00Z'),
      };
      await open(mode);
      expect(mockList?.canLoadOlder).toBe(true);
      expect(pageReads()).toEqual([]);

      await scrollToTop();
      expect(daysWithSessions()).toEqual([
        '2025-01-05',
        '2025-06-02',
        '2026-05-20',
      ]);
      expect(mockList?.canLoadOlder).toBe(false);
    });

    // The list ends where there's no more to load, and a list that opens on a
    // day further back stops waiting for it.
    it('says there is more for as long as a wider window is being read', async () => {
      server = {
        recent: session('2026-05-20T20:00:00Z'),
        edge: session('2025-06-02T20:00:00Z'),
        older: session('2025-01-05T20:00:00Z'),
      };
      await open(mode);
      const readsBefore = windowReads().length;
      let respond = () => {};
      mockXhr.mockImplementationOnce(
        (_command: string, data: Record<string, unknown>) =>
          new Promise(resolve => {
            respond = () => resolve(answer(data));
          }),
      );
      mockCanLoadOlder = [];
      requestOlder();
      await settleTurns();
      expect(windowReads()).toHaveLength(readsBefore + 1);
      expect(daysWithSessions()).toEqual(['2025-06-02', '2026-05-20']);
      expect(new Set(mockCanLoadOlder)).toEqual(new Set([true]));

      respond();
      await settleTurns();
      expect(daysWithSessions()).toEqual([
        '2025-01-05',
        '2025-06-02',
        '2026-05-20',
      ]);
      // Only the last word is no, once the server has nothing older.
      expect(mockCanLoadOlder.indexOf(false)).toBeGreaterThan(0);
      expect(
        new Set(mockCanLoadOlder.slice(mockCanLoadOlder.indexOf(false))),
      ).toEqual(new Set([false]));
    });

    it('stops saying there is more when the wider window cannot be read', async () => {
      server = {
        recent: session('2026-05-20T20:00:00Z'),
        edge: session('2025-06-02T20:00:00Z'),
        older: session('2025-01-05T20:00:00Z'),
      };
      await open(mode);
      mockXhr.mockImplementationOnce(() => Promise.reject(new Error('500')));
      requestOlder();
      await settleTurns();

      expect(daysWithSessions()).toEqual(['2025-06-02', '2026-05-20']);
      expect(mockList?.canLoadOlder).toBe(false);
    });

    it('goes past sessions the friend keeps private', async () => {
      server = {old: session('2023-01-05T20:00:00Z')};
      const firstPrivate = Date.parse('2024-01-01T20:00:00Z');
      for (let i = 0; i < 2 * CONST.OLDER_FRIEND_SESSIONS_PAGE_SIZE; i++) {
        const start = new Date(firstPrivate + i * 24 * 60 * 60 * 1000);
        server[`private${i}`] = session(start.toISOString(), 'private');
      }
      await open(mode);
      await scrollToTop();

      expect(daysWithSessions()).toEqual(['2023-01-05']);
      expect(mockList?.canLoadOlder).toBe(false);
      expect(pageReads()).toHaveLength(3);
    });

    it('stops when the read fails, and asks again on reconnecting', async () => {
      server = {old: session('2023-01-05T20:00:00Z')};
      mockXhr.mockImplementation(
        (command: string, data: Record<string, unknown>) =>
          command === READ_COMMANDS.OPEN_SESSIONS_PAGE
            ? Promise.reject(new Error('500'))
            : Promise.resolve(answer(data)),
      );
      await open(mode);
      expect(mockList?.canLoadOlder).toBe(false);
      expect(pageReads()).toHaveLength(1);

      mockXhr.mockImplementation(
        (_command: string, data: Record<string, unknown>) =>
          Promise.resolve(answer(data)),
      );
      await setOffline(true);
      await setOffline(false);
      expect(daysWithSessions()).toEqual(['2023-01-05']);
      await scrollToTop();
      expect(mockList?.canLoadOlder).toBe(false);
    });

    it('starts over when the friend stops sharing and shares again', async () => {
      server = {old: session('2023-01-05T20:00:00Z')};
      await open(mode);
      expect(daysWithSessions()).toEqual(['2023-01-05']);

      cleanup();
      isShared = false;
      await open(mode);
      expect(daysWithSessions()).toEqual([]);
      expect(mockList?.canLoadOlder).toBe(false);
      expect(pageReads()).toHaveLength(1);

      cleanup();
      isShared = true;
      await open(mode);
      expect(daysWithSessions()).toEqual(['2023-01-05']);
    });
  },
);

describe("a friend's compact calendar", () => {
  it('leaves the search to the enlarged ones: it pages through empty months', async () => {
    server = {old: session('2025-02-10T20:00:00Z')};
    await open('compact');

    expect(windowReads()).toHaveLength(1);
    expect(pageReads()).toEqual([]);
  });
});

// That stamp says "the user's own sessions", and an answer with an old one makes
// the next launch read their whole history again (`SessionHistory`).
it("doesn't pass for a read of the user's own sessions", async () => {
  await open('fullscreen');

  expect(pageReads()).toHaveLength(1);
  expect(pageReads()[0]).not.toHaveProperty('updatesAppliedAtRead');
});
