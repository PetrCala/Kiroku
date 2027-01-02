/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) and per-user map keys are dictated by the real shapes */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what the device holds */

/**
 * A session that a friend has deleted or made private goes from their calendar
 * and their day overview with the next read of their window (`GoneSessions`),
 * on the real request pipeline (hook -> action -> API -> middleware ->
 * OnyxUpdates -> Onyx) with only the HTTP layer stubbed. The lists are stubbed
 * as well: they say what they were given.
 */
import {cleanup, render, screen} from '@testing-library/react-native';
import React from 'react';
import {View} from 'react-native';
import Onyx from 'react-native-onyx';
import type {OnyxKey, OnyxUpdate} from 'react-native-onyx';
import OnyxProvider from '@components/OnyxProvider';
import SessionsCalendar from '@components/SessionsCalendar';
import useDrinkingSessionsFetch from '@hooks/useDrinkingSessionsFetch';
import useFriendSessionPages from '@hooks/useFriendSessionPages';
import {READ_COMMANDS} from '@libs/API/types';
import {dateToDateData} from '@libs/DataHandling';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import * as SessionWindow from '@libs/SessionWindow';
import * as DrinkingSession from '@userActions/DrinkingSession';
import * as PersistedRequests from '@userActions/PersistedRequests';
import * as QueuedOnyxUpdates from '@userActions/QueuedOnyxUpdates';
import {fetchFriendSessionsPage} from '@userActions/SessionFeed';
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
  unitsMap?: Map<DateString, number>;
  sessionEntriesByDay?: Map<DateString, unknown[]>;
};

/** What the calendar on screen was given last. */
let mockList: ListProps | undefined;
const mockDrawList = (props: ListProps) => {
  mockList = props;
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

const ME = 'user-1';
const FRIEND = 'friend-1';
const OTHER_FRIEND = 'friend-2';
/** 15 June from Los Angeles to Auckland. */
const NOW = new Date('2026-06-15T10:30:00Z');
const PREFERENCES = {
  first_day_of_week: 'Monday',
  units_to_colors: {yellow: 5, orange: 10},
  drinks_to_units: {beer: 1},
} as unknown as Preferences;

/** The profile's calendar, and the day overview a tap on a day opens. */
type Mode = 'compact' | 'dayList';
type Session = {
  start_time: number;
  timezone: string;
  drinks: Record<number, {beer: number}>;
  visibility?: string;
};
type Sessions = Record<string, Session>;

/** Everybody's sessions as the server holds them. */
let server: Record<string, Sessions>;

function session(start: string, visibility?: string): Session {
  const startTime = Date.parse(start);
  return {
    start_time: startTime,
    timezone: 'Europe/Prague',
    drinks: {[startTime]: {beer: 1}},
    visibility,
  };
}

const MAY_20 = session('2026-05-20T20:00:00Z');
const MAY_28 = session('2026-05-28T20:00:00Z');

function sessionsMerge(userID: string, sessions: unknown): OnyxUpdate {
  return {
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
    value: {[userID]: sessions},
  } as OnyxUpdate;
}

/** `GET /v1/users/:uid/sessions`: a window, or a page when it has a `limit`. */
function answer(data: Record<string, unknown>) {
  const userID = String(data.userID);
  const from = Number(data.from ?? 0);
  const before = Number(data.before ?? Number.POSITIVE_INFINITY);
  const limit = Number(data.limit ?? Number.POSITIVE_INFINITY);
  const matching = Object.entries(server[userID] ?? {})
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
    jsonCode: 200,
    onyxData: [sessionsMerge(userID, visible)],
    ...(data.limit !== undefined && {
      sessionsPage: {nextCursor, count: Object.keys(visible).length},
    }),
  };
}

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

/** The cards under the calendar on the friend's profile. */
function FriendCards() {
  const {items} = useFriendSessionPages(FRIEND, true);
  return (
    <View
      testID="cards"
      accessibilityLabel={items.map(item => item.sessionId).join(',')}
    />
  );
}

async function open(mode: Mode, withCards = false): Promise<void> {
  render(
    <OnyxProvider>
      <FriendCalendar mode={mode} />
      {withCards ? <FriendCards /> : null}
    </OnyxProvider>,
  );
  await settleTurns(40);
}

/** The days the calendar on screen has a session on, oldest first. */
function daysWithSessions(): string[] {
  const days = mockList?.sessionEntriesByDay
    ? [...mockList.sessionEntriesByDay.keys()]
    : [...(mockList?.unitsMap ?? [])]
        .filter(([, units]) => units > 0)
        .map(([day]) => day);
  return days.sort();
}

function cards(): string {
  return String(screen.getByTestId('cards').props.accessibilityLabel);
}

function readOnce<T>(key: OnyxKey): Promise<T | undefined> {
  return new Promise(resolve => {
    const connection = Onyx.connectWithoutView({
      key,
      callback: value => {
        Onyx.disconnect(connection);
        resolve((value ?? undefined) as T | undefined);
      },
    });
  });
}

/** The ids of the sessions the device holds of somebody. */
async function held(userID = FRIEND): Promise<string[] | undefined> {
  const sessionsByUser = await readOnce<Record<string, Sessions>>(
    ONYXKEYS.CACHED_DRINKING_SESSIONS,
  );
  const sessions = sessionsByUser?.[userID];
  return sessions && Object.keys(sessions).sort();
}

/** The read the profile's calendar makes, outside any screen. */
async function readWindow(userID = FRIEND): Promise<void> {
  await DrinkingSession.openFriendDrinkingSessions(
    userID,
    SessionWindow.getWindowFrom(CONST.SESSIONS_INITIAL_FETCH_MONTHS),
  ).catch(() => undefined);
  await settleTurns();
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  mockList = undefined;
  server = {[FRIEND]: {may20: MAY_20, may28: MAY_28}};
  mockXhr.mockReset();
  mockXhr.mockImplementation(
    (_command: string, data: Record<string, unknown>) =>
      Promise.resolve(answer(data)),
  );
  SequentialQueue.resetQueue();
  QueuedOnyxUpdates.clear();
  await PersistedRequests.clear();
  await Onyx.clear();
  await settleTurns();
  setClock();
});

afterEach(() => {
  cleanup();
  jest.useRealTimers();
});

describe.each<Mode>(['compact', 'dayList'])("a friend's %s calendar", mode => {
  it('loses a session the friend has deleted, with the next read', async () => {
    await open(mode);
    expect(daysWithSessions()).toEqual(['2026-05-20', '2026-05-28']);

    cleanup();
    delete server[FRIEND].may28;
    await open(mode);

    expect(daysWithSessions()).toEqual(['2026-05-20']);
    expect(await held()).toEqual(['may20']);
  });

  it('loses a session the friend has made private', async () => {
    await open(mode);

    cleanup();
    server[FRIEND].may28 = {...MAY_28, visibility: 'private'};
    await open(mode);

    expect(daysWithSessions()).toEqual(['2026-05-20']);
    expect(await held()).toEqual(['may20']);
  });

  it('is empty once the friend has none left to show', async () => {
    await open(mode);

    cleanup();
    server[FRIEND] = {};
    await open(mode);

    expect(daysWithSessions()).toEqual([]);
    // Still a friend whose sessions are loaded, not one who can't be read.
    expect(await held()).toEqual([]);
  });

  it("keeps what it holds when the next read doesn't come", async () => {
    await open(mode);

    cleanup();
    delete server[FRIEND].may28;
    mockXhr.mockImplementation(() => Promise.reject(new Error('500')));
    await open(mode);

    expect(daysWithSessions()).toEqual(['2026-05-20', '2026-05-28']);
  });
});

describe('what the answer leaves alone', () => {
  it("the user's own sessions, also when their window is read as a friend's", async () => {
    const unsent = session('2026-06-14T20:00:00Z');
    await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
      [ME]: {may20: MAY_20, unsent},
    } as never);
    server[ME] = {may20: MAY_20};

    await readWindow(ME);

    expect(await held(ME)).toEqual(['may20', 'unsent']);
  });

  it("other people's copies of a session they had together", async () => {
    const joined = session('2026-06-01T20:00:00Z');
    await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
      [ME]: {joined},
      [OTHER_FRIEND]: {joined},
      [FRIEND]: {joined, may20: MAY_20},
    } as never);

    await readWindow();

    expect(await held()).toEqual(['may20', 'may28']);
    expect(await held(ME)).toEqual(['joined']);
    expect(await held(OTHER_FRIEND)).toEqual(['joined']);
  });

  it.each(['rebaseData', 'successData', 'failureData', 'finallyData'] as const)(
    "a session that a waiting write's %s names",
    async field => {
      const waited = session('2026-06-01T20:00:00Z');
      await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
        [FRIEND]: {waited, gone: session('2026-06-02T20:00:00Z')},
      } as never);
      PersistedRequests.save({
        command: 'WriteThatNamesTheSession',
        data: {},
        [field]: [sessionsMerge(FRIEND, {waited: {name: 'An evening'}})],
      });

      await readWindow();

      expect(await held()).toEqual(['may20', 'may28', 'waited']);
      // Whole, and not taken out and half put back by the write's own data.
      const sessionsByUser = await readOnce<
        Record<string, Record<string, {start_time?: number}>>
      >(ONYXKEYS.CACHED_DRINKING_SESSIONS);
      expect(sessionsByUser?.[FRIEND]?.waited?.start_time).toBe(
        waited.start_time,
      );
      expect(PersistedRequests.getAll()).toHaveLength(1);
    },
  );

  it('a session that the write being sent names', async () => {
    const waited = session('2026-06-01T20:00:00Z');
    await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
      [FRIEND]: {waited, gone: session('2026-06-02T20:00:00Z')},
    } as never);
    PersistedRequests.save({
      command: 'WriteThatNamesTheSession',
      data: {},
      successData: [sessionsMerge(FRIEND, {waited: {name: 'An evening'}})],
    });
    PersistedRequests.processNextRequest();
    expect(PersistedRequests.getAll()).toHaveLength(0);

    await readWindow();

    expect(await held()).toEqual(['may20', 'may28', 'waited']);
  });

  it("the user's own copy of a joined session that a waiting write changes, while the friend's copy goes", async () => {
    // The write's rebase data is laid over every answer that touches the key,
    // so the answer passes through it with the session that it takes out.
    const joined = session('2026-06-02T20:00:00Z');
    await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
      [ME]: {joined: {...joined, name: 'Renamed'}},
      [FRIEND]: {joined},
    } as never);
    PersistedRequests.save({
      command: 'OwnWrite',
      data: {},
      rebaseData: [sessionsMerge(ME, {joined: {name: 'Renamed'}})],
    });

    await readWindow();

    expect(await held()).toEqual(['may20', 'may28']);
    expect(await held(ME)).toEqual(['joined']);
    const sessionsByUser = await readOnce<
      Record<string, Record<string, {name?: string}>>
    >(ONYXKEYS.CACHED_DRINKING_SESSIONS);
    expect(sessionsByUser?.[ME]?.joined?.name).toBe('Renamed');
  });

  it('a session that an answer still waiting to be applied names', async () => {
    const waited = session('2026-06-01T20:00:00Z');
    await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
      [FRIEND]: {waited, gone: session('2026-06-02T20:00:00Z')},
    } as never);
    QueuedOnyxUpdates.queueOnyxUpdates([
      sessionsMerge(FRIEND, {waited: {name: 'An evening'}}),
    ]);

    await readWindow();

    expect(await held()).toEqual(['may20', 'may28', 'waited']);
  });

  it('a session that another answer brought while the window was being read', async () => {
    // The window is answered before the friend starts a session, and the
    // answer lands after a page that has it.
    let land = () => {};
    mockXhr.mockImplementationOnce(
      (_command: string, data: Record<string, unknown>) => {
        const early = answer(data);
        return new Promise(resolve => {
          land = () => resolve(early);
        });
      },
    );
    const windowRead = readWindow();
    await settleTurns();
    server[FRIEND].started = session('2026-06-15T09:00:00Z');
    await fetchFriendSessionsPage(FRIEND, undefined);
    await settleTurns();
    expect(await held()).toEqual(['may20', 'may28', 'started']);

    land();
    await windowRead;

    expect(await held()).toEqual(['may20', 'may28', 'started']);
  });

  it("a page of the friend's history", async () => {
    await readWindow();
    delete server[FRIEND].may28;

    await fetchFriendSessionsPage(FRIEND, undefined);
    await settleTurns();

    expect(await held()).toEqual(['may20', 'may28']);
  });
});

describe('what the device holds from before the months that are read', () => {
  // Seventeen months before `NOW`, and seven: past the year the enlarged
  // calendar reads as it opens, and inside it. What this run's answers have
  // brought outlives a test, so every test has ids of its own.
  const LONG_AGO = session('2025-01-10T20:00:00Z');
  const LAST_AUTUMN = session('2025-11-10T20:00:00Z');

  /** As a visit in an earlier run left them: no answer of this run has them. */
  async function holdFromEarlierRun(sessions: Sessions): Promise<void> {
    await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
      [FRIEND]: sessions,
    } as never);
  }

  /** How far back each window read of the friend's sessions went, in months. */
  function windowsRead(): number[] {
    return mockXhr.mock.calls
      .map(([, data]) => data as Record<string, unknown>)
      .filter(data => data.userID === FRIEND && data.limit === undefined)
      .map(data =>
        [3, 12].find(
          months => data.from === SessionWindow.getWindowFrom(months),
        ),
      )
      .filter(months => months !== undefined);
  }

  it('goes from the enlarged calendar once the friend has deleted it', async () => {
    await holdFromEarlierRun({
      deletedLongAgo: LONG_AGO,
      deletedLastAutumn: LAST_AUTUMN,
    });

    await open('dayList');

    expect(windowsRead()).toContain(12);
    expect(await held()).toEqual(['may20', 'may28']);
    expect(daysWithSessions()).toEqual(['2026-05-20', '2026-05-28']);
  });

  it('comes back as the friend has it now, when they still have it', async () => {
    server[FRIEND].keptLongAgo = LONG_AGO;
    // The earlier run's copy has something that the session has lost since.
    // A merge alone would leave that in place.
    await holdFromEarlierRun({
      keptLongAgo: {...LONG_AGO, visibility: 'public'},
    });

    await open('dayList');

    // Nothing is in the oldest month that was read, so the enlarged calendar
    // looks for the next older session by itself.
    expect(daysWithSessions()).toEqual([
      '2025-01-10',
      '2026-05-20',
      '2026-05-28',
    ]);
    const sessionsByUser = await readOnce<Record<string, Sessions>>(
      ONYXKEYS.CACHED_DRINKING_SESSIONS,
    );
    expect(sessionsByUser?.[FRIEND]?.keptLongAgo?.start_time).toBe(
      LONG_AGO.start_time,
    );
    expect(sessionsByUser?.[FRIEND]?.keptLongAgo?.visibility).toBeUndefined();
  });

  it("stays on the profile, whose read doesn't go that far", async () => {
    await holdFromEarlierRun({
      profileLongAgo: LONG_AGO,
      profileLastAutumn: LAST_AUTUMN,
    });

    await open('compact');

    expect(windowsRead()).toEqual([3]);
    expect(await held()).toEqual([
      'may20',
      'may28',
      'profileLastAutumn',
      'profileLongAgo',
    ]);
  });

  it('stays once the list under the calendar has read it in this run', async () => {
    server[FRIEND].listedLongAgo = LONG_AGO;
    await holdFromEarlierRun({
      listedLongAgo: LONG_AGO,
      unlistedLongAgo: session('2025-01-11T20:00:00Z'),
    });
    await open('compact', true);
    expect(cards()).toBe('may28,may20,listedLongAgo');

    cleanup();
    await open('dayList');

    // The one next to it, which the list didn't bring, is gone.
    expect(windowsRead()).toContain(12);
    expect(await held()).toEqual(['listedLongAgo', 'may20', 'may28']);
  });
});

describe('the cards under the calendar', () => {
  it('are the ones their own read brought, as before', async () => {
    await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
      [FRIEND]: {may20: MAY_20, may28: MAY_28},
    } as never);
    delete server[FRIEND].may28;

    await open('compact', true);

    expect(cards()).toBe('may20');
    expect(daysWithSessions()).toEqual(['2026-05-20']);
  });

  it('lose a card when a later read of the window finds its session gone', async () => {
    await open('compact', true);
    expect(cards()).toBe('may28,may20');

    // The day overview opens over the profile and reads the window again.
    delete server[FRIEND].may28;
    await readWindow();

    expect(cards()).toBe('may20');
    expect(daysWithSessions()).toEqual(['2026-05-20']);
  });

  it('keep going when the calendar has nothing to take out', async () => {
    for (let day = 1; day <= 25; day++) {
      const date = String(day).padStart(2, '0');
      server[FRIEND][`april${date}`] = session(`2026-04-${date}T20:00:00Z`);
    }
    const reads = () =>
      mockXhr.mock.calls.filter(
        ([command]) => command === READ_COMMANDS.OPEN_SESSIONS_PAGE,
      ).length;

    await open('compact', true);

    expect(cards().split(',')).toHaveLength(CONST.SESSION_FEED_PAGE_SIZE);
    expect(reads()).toBe(1);
    expect(await held()).toHaveLength(27);
  });
});
