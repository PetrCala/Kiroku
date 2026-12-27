/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) and per-user map keys are dictated by the real shapes */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what the device holds */
/* eslint-disable rulesdir/no-api-in-views -- the real openApp needs the whole app around it, so its request is written here */

import {act, renderHook} from '@testing-library/react-native';
import {subMonths} from 'date-fns';
import type React from 'react';
import {AppState} from 'react-native';
import type {AppStateStatus} from 'react-native';
import Onyx from 'react-native-onyx';
import OnyxProvider from '@components/OnyxProvider';
import useLedger from '@hooks/useStatistics/useLedger';
import * as API from '@libs/API';
import {READ_COMMANDS, WRITE_COMMANDS} from '@libs/API/types';
import HttpsError from '@libs/Errors/HttpsError';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import {
  getPeriod,
  summarizeWindow,
  toDayKey,
  toDayNumber,
} from '@libs/Statistics/ledger';
import type {DayNumber} from '@libs/Statistics/ledger';
import * as Calendar from '@userActions/Calendar';
import {readFullSessionHistory} from '@userActions/DrinkingSession';
import * as PersistedRequests from '@userActions/PersistedRequests';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession, Preferences} from '@src/types/onyx';
import type {SelectedTimezone} from '@src/types/onyx/UserData';
import {LIMITS, makeSession, UNITS} from '../utils/ledgerSessions';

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

const mockReconnectApp = jest.fn();
jest.mock('@userActions/App', () => ({
  __esModule: true,
  reconnectApp: () => {
    mockReconnectApp();
  },
}));

jest.mock('@context/global/FirebaseContext', () => {
  const firebase = {auth: {currentUser: {uid: 'user-1'}}};
  return {useFirebase: () => firebase};
});

jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: 'user-1'}}),
}));

// Gives up at the first failure, and not after half a minute of tries.
jest.mock('@libs/RequestThrottle', () => ({
  __esModule: true,
  default: class {
    clear = () => {};

    resetBudget = () => {};

    sleep = () => Promise.reject(new Error('Out of tries'));
  },
}));

jest.mock('@libs/ActiveClientManager', () => ({
  isClientTheLeader: () => true,
  isReady: () => true,
}));

jest.mock('@libs/Pusher/pusher', () => ({getPusherSocketID: () => ''}));

jest.mock('@react-native-community/netinfo', () =>
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return
  require('@react-native-community/netinfo/jest/netinfo-mock'),
);

jest.mock('@libs/Navigation/Navigation', () => ({
  navigate: jest.fn(),
  goBack: jest.fn(),
}));

let mockIsFocused = true;
let mockFocusListeners = new Set<() => void>();
jest.mock('@react-navigation/native', () => {
  const {useEffect, useSyncExternalStore} =
    jest.requireActual<typeof React>('react');
  // Runs the callback while the screen is focused, and again when it changes.
  function useFocusEffect(callback: () => void | (() => void)): void {
    const isFocused = useSyncExternalStore(
      listener => {
        mockFocusListeners.add(listener);
        return () => mockFocusListeners.delete(listener);
      },
      () => mockIsFocused,
    );
    useEffect(
      () => (isFocused ? callback() : undefined),
      [isFocused, callback],
    );
  }
  function useIsFocused(): boolean {
    return useSyncExternalStore(
      listener => {
        mockFocusListeners.add(listener);
        return () => mockFocusListeners.delete(listener);
      },
      () => mockIsFocused,
    );
  }
  return {__esModule: true, useFocusEffect, useIsFocused};
});

jest.setTimeout(30000);

const ME = 'user-1';
const PREFERENCES = {
  first_day_of_week: 'Sunday',
  drinks_to_units: UNITS,
  units_to_colors: LIMITS,
} as Preferences;

const appStateListeners = new Set<(state: AppStateStatus) => void>();

async function settle(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 20; i++) {
      // eslint-disable-next-line no-await-in-loop -- sequential tick flush
      await new Promise<void>(resolve => {
        setTimeout(resolve, 0);
      });
    }
  });
}

type Seed = {
  sessions?: Record<string, DrinkingSession>;
  loadedFrom?: number;
  firstSessionMs?: number;
  timezone?: string;
  preferences?: Preferences | null;
};

async function seed({
  sessions,
  loadedFrom,
  firstSessionMs,
  timezone = 'UTC',
  preferences = PREFERENCES,
}: Seed): Promise<void> {
  await Onyx.multiSet({
    [ONYXKEYS.PREFERENCES]: preferences,
    [ONYXKEYS.CACHED_DRINKING_SESSIONS]: sessions ? {[ME]: sessions} : null,
    [ONYXKEYS.SESSIONS_LOADED_FROM]:
      loadedFrom === undefined ? null : {[ME]: loadedFrom},
    [ONYXKEYS.USER_DATA_LIST]: {
      [ME]: {
        timezone: {selected: timezone},
        ...(firstSessionMs && {earliest_session_at: firstSessionMs}),
      },
    },
  } as unknown as Parameters<typeof Onyx.multiSet>[0]);
  await settle();
}

async function renderLedger() {
  let renders = 0;
  const hook = renderHook(
    () => {
      renders += 1;
      return useLedger();
    },
    {wrapper: OnyxProvider},
  );
  await settle();
  return {...hook, countRenders: () => renders};
}

function windowReads(): Array<Record<string, unknown>> {
  return mockXhr.mock.calls
    .filter(
      ([command]) => command === READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS,
    )
    .map(([, data]) => data as Record<string, unknown>);
}

async function setOffline(isOffline: boolean): Promise<void> {
  await act(async () => {
    await Onyx.merge(ONYXKEYS.NETWORK, {
      isOffline,
      networkStatus: isOffline
        ? CONST.NETWORK.NETWORK_STATUS.OFFLINE
        : CONST.NETWORK.NETWORK_STATUS.ONLINE,
    });
  });
  await settle();
}

async function setFocused(isFocused: boolean): Promise<void> {
  mockIsFocused = isFocused;
  act(() => mockFocusListeners.forEach(listener => listener()));
  await settle();
}

const ONE = makeSession('2026-12-01T20:00:00Z', {beer: 1});
const TWO = makeSession('2026-12-05T20:00:00Z', {beer: 2});

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
  jest
    .spyOn(AppState, 'addEventListener')
    .mockImplementation((_type, listener) => {
      appStateListeners.add(listener);
      return {remove: () => appStateListeners.delete(listener)};
    });
});

beforeEach(async () => {
  mockIsFocused = true;
  mockFocusListeners = new Set();
  mockReconnectApp.mockClear();
  mockXhr.mockReset();
  mockXhr.mockResolvedValue({jsonCode: 200, onyxData: []});
  await Onyx.clear();
  await settle();
});

describe('useLedger', () => {
  it('has the ledger in the first render after the sessions are there', async () => {
    await seed({sessions: {ONE, TWO}, loadedFrom: 0});
    const seen: Array<[string, number]> = [];
    const {unmount} = renderHook(
      () => {
        const {status, ledger} = useLedger();
        seen.push([status, ledger.days.length]);
      },
      {wrapper: OnyxProvider},
    );
    expect(seen.at(0)).toEqual(['ready', 2]);
    await settle();
    expect(new Set(seen.map(String)).size).toBe(1);
    unmount();
  });

  it('gives the limits and the first day of the week of the person', async () => {
    await seed({sessions: {ONE}, loadedFrom: 0});
    const {result, unmount} = await renderLedger();
    expect(result.current).toMatchObject({
      limits: LIMITS,
      weekStart: 0,
      isOffline: false,
      isHistoryComplete: true,
      loadedFromDay: undefined,
    });
    expect(result.current.ledger.personId).toBe(ME);
    unmount();
  });

  it('settles, and keeps the ledger until something in it changes', async () => {
    await seed({sessions: {ONE, TWO}, loadedFrom: 0});
    const {result, rerender, countRenders, unmount} = await renderLedger();
    const {ledger} = result.current;
    const settledAt = countRenders();
    await settle();
    expect(countRenders()).toBe(settledAt);

    rerender({});
    expect(result.current.ledger).toBe(ledger);

    // A friend's sessions live in the same key.
    await act(async () => {
      await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {friend: {ONE}});
    });
    await settle();
    expect(result.current.ledger).toBe(ledger);

    await act(async () => {
      await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
        [ME]: {TWO: {blackout: true}},
      });
    });
    await settle();
    expect(result.current.ledger).not.toBe(ledger);
    expect(result.current.ledger.days.at(1)?.isBlackout).toBe(true);
    // The session that wasn't touched wasn't read again.
    expect(result.current.ledger.days.at(0)?.sessions.at(0)).toBe(
      ledger.days.at(0)?.sessions.at(0),
    );
    unmount();
  });

  it('adds up again when the units of a drink are changed', async () => {
    await seed({sessions: {ONE, TWO}, loadedFrom: 0});
    const {result, unmount} = await renderLedger();
    const readUnits = () => result.current.ledger.days.map(({units}) => units);
    expect(readUnits()).toEqual([1, 2]);
    await act(async () => {
      await Onyx.merge(ONYXKEYS.PREFERENCES, {drinks_to_units: {beer: 3}});
    });
    await settle();
    expect(readUnits()).toEqual([3, 6]);
    unmount();
  });

  it('leaves out a deleted session while the delete can be undone', async () => {
    await seed({sessions: {ONE, TWO}, loadedFrom: 0});
    const {result, unmount} = await renderLedger();
    await act(async () => {
      await Onyx.set(ONYXKEYS.HELD_SESSION_DELETE, {
        userID: ME,
        sessionId: 'ONE',
        sessionName: '',
        runID: '',
      });
    });
    await settle();
    expect(result.current.ledger.days).toHaveLength(1);
    await act(async () => {
      await Onyx.set(ONYXKEYS.HELD_SESSION_DELETE, null);
    });
    await settle();
    expect(result.current.ledger.days).toHaveLength(2);
    unmount();
  });

  it('counts the running session from the live buffer', async () => {
    await seed({
      sessions: {ONE, TWO: {...TWO, ongoing: true}},
      loadedFrom: 0,
    });
    const {result, unmount} = await renderLedger();
    const setBuffer = async (session: DrinkingSession | null) => {
      await act(async () => {
        await Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, session);
      });
      await settle();
      return result.current.ledger.days.map(({units}) => units);
    };
    expect(await setBuffer(null)).toEqual([1, 2]);

    // The stored copy of the same session is behind.
    const live = {
      ...makeSession('2026-12-05T20:00:00Z', {beer: 6}),
      id: 'TWO',
      ongoing: true,
    };
    expect(await setBuffer(live)).toEqual([1, 6]);

    // One the stored sessions don't have yet
    expect(await setBuffer({...live, id: 'THREE'})).toEqual([1, 8]);

    // What is left in the buffer of a session that has ended
    expect(await setBuffer({...live, ongoing: false})).toEqual([1, 2]);
    unmount();
  });

  it('adds up nothing behind another screen, and is right when it is back', async () => {
    await seed({sessions: {ONE}, loadedFrom: 0});
    const {result, unmount} = await renderLedger();
    const {ledger} = result.current;
    await setFocused(false);
    await act(async () => {
      await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {[ME]: {TWO}});
    });
    await settle();
    expect(result.current.ledger).toBe(ledger);
    await setFocused(true);
    expect(result.current.ledger.days).toHaveLength(2);
    unmount();
  });

  describe('status', () => {
    it.each([
      ['the sessions', {loadedFrom: 0}],
      ['the preferences', {sessions: {ONE}, loadedFrom: 0, preferences: null}],
    ])('waits for %s, and says so when they cannot come', async (_, state) => {
      await seed(state);
      const {result, unmount} = await renderLedger();
      expect(result.current.status).toBe('loading');
      await setOffline(true);
      expect(result.current.status).toBe('unavailable');
      expect(result.current.isOffline).toBe(true);
      unmount();
    });

    it('waits for storage to be read before it says so', async () => {
      await setOffline(true);
      const seen: string[] = [];
      const {unmount} = renderHook(
        () => {
          seen.push(useLedger().status);
        },
        {wrapper: OnyxProvider},
      );
      expect(seen.at(0)).toBe('loading');
      await settle();
      expect(seen.at(-1)).toBe('unavailable');
      unmount();
    });

    it('says so when app open failed, and asks again each time the screen opens', async () => {
      await seed({preferences: null});
      await Onyx.multiSet({
        [ONYXKEYS.IS_LOADING_APP]: true,
        [ONYXKEYS.USER_DATA_HYDRATED]: false,
      });
      const {result, unmount} = await renderLedger();
      expect(result.current.status).toBe('loading');
      expect(mockReconnectApp).not.toHaveBeenCalled();

      await act(async () => {
        await Onyx.set(ONYXKEYS.IS_LOADING_APP, false);
      });
      await settle();
      expect(result.current).toMatchObject({
        status: 'unavailable',
        isOffline: false,
      });
      expect(mockReconnectApp).toHaveBeenCalledTimes(1);

      await setFocused(false);
      expect(mockReconnectApp).toHaveBeenCalledTimes(1);
      await setFocused(true);
      expect(mockReconnectApp).toHaveBeenCalledTimes(2);

      // The answer to that brought everything.
      await seed({sessions: {ONE}, loadedFrom: 0});
      expect(result.current.status).toBe('ready');
      await setFocused(false);
      await setFocused(true);
      expect(mockReconnectApp).toHaveBeenCalledTimes(2);
      unmount();
    });

    it('says so when the server is broken and app open is left in the queue', async () => {
      await seed({preferences: null});
      // The queue doesn't notice that the tests before this one are over.
      await Onyx.merge(ONYXKEYS.NETWORK, {isOffline: false});
      let fail: (error: Error) => void = () => {};
      mockXhr.mockImplementation(
        () =>
          new Promise((_, reject) => {
            fail = reject;
          }),
      );
      API.write(
        WRITE_COMMANDS.OPEN_APP,
        {enablePriorityModeFilter: true},
        {
          optimisticData: [
            {
              onyxMethod: Onyx.METHOD.MERGE,
              key: ONYXKEYS.IS_LOADING_APP,
              value: true,
            },
          ],
        },
      );
      const {result, unmount} = await renderLedger();
      expect(result.current.status).toBe('loading');

      fail(
        new HttpsError({
          message: 'Internal Server Error',
          status: '500',
          title: '',
        }),
      );
      await settle();
      expect(result.current.status).toBe('unavailable');
      // Asking sends what is in the queue, too.
      expect(mockReconnectApp).toHaveBeenCalledTimes(1);

      await PersistedRequests.clear();
      SequentialQueue.resetQueue();
      await Onyx.set(ONYXKEYS.IS_LOADING_APP, false);
      await seed({sessions: {ONE}, loadedFrom: 0});
      expect(result.current.status).toBe('ready');
      unmount();
    });

    it('waits for an answer that is still being stored', async () => {
      await seed({preferences: null});
      await Onyx.multiSet({
        [ONYXKEYS.IS_LOADING_APP]: false,
        [ONYXKEYS.USER_DATA_HYDRATED]: true,
      });
      const {result, unmount} = await renderLedger();
      expect(result.current.status).toBe('loading');
      unmount();
    });

    it('is ready for a person with no sessions', async () => {
      await seed({sessions: {}, loadedFrom: 0});
      const {result, unmount} = await renderLedger();
      expect(result.current.status).toBe('ready');
      expect(result.current.ledger.firstDay).toBeUndefined();
      unmount();
    });
  });

  describe('today', () => {
    let nowSpy: jest.SpiedFunction<typeof Date.now>;
    const setNow = (time: string) => nowSpy.mockReturnValue(Date.parse(time));

    beforeEach(() => {
      nowSpy = jest.spyOn(Date, 'now');
    });
    afterEach(() => {
      nowSpy.mockRestore();
    });

    it('follows the zone of the person, and moves on when the app comes back', async () => {
      await seed({sessions: {ONE}, loadedFrom: 0, timezone: 'Asia/Tokyo'});
      setNow('2026-12-23T14:59:00Z');
      const {result, countRenders, unmount} = await renderLedger();
      const {ledger} = result.current;
      expect(toDayKey(result.current.today)).toBe('2026-12-23');

      const resume = () =>
        act(async () => {
          appStateListeners.forEach(listener => listener('active'));
        });
      const before = countRenders();
      setNow('2026-12-23T14:59:30Z');
      await resume();
      expect(countRenders()).toBe(before);

      setNow('2026-12-23T15:00:00Z');
      await act(async () => {
        appStateListeners.forEach(listener => listener('background'));
      });
      expect(toDayKey(result.current.today)).toBe('2026-12-23');
      await resume();
      expect(toDayKey(result.current.today)).toBe('2026-12-24');
      expect(result.current.ledger).toBe(ledger);
      unmount();
    });

    it('moves on by itself at midnight', async () => {
      nowSpy.mockRestore();
      const next = makeSession('2026-12-24T12:00:00Z', {beer: 1});
      await seed({sessions: {ONE, next}, loadedFrom: 0});
      jest.useFakeTimers({now: Date.parse('2026-12-23T23:31:00Z')});
      try {
        const {result, unmount} = renderHook(() => useLedger(), {
          wrapper: OnyxProvider,
        });
        const wait = (minutes: number) => {
          act(() => {
            jest.advanceTimersByTime(minutes * 60 * 1000);
          });
          return toDayKey(result.current.today);
        };
        // Midnight is the second quarter of an hour from here.
        expect(wait(28)).toBe('2026-12-23');
        expect(result.current.ledger.days).toHaveLength(1);
        expect(wait(1)).toBe('2026-12-24');
        expect(result.current.ledger.days).toHaveLength(2);
        expect(wait(24 * 60)).toBe('2026-12-25');
        unmount();
      } finally {
        jest.useRealTimers();
      }
    });

    it('has no session dated later in the ledger until that day comes', async () => {
      // Logged while the clock of the device was wrong
      const ahead = makeSession('2026-12-28T20:00:00Z', {beer: 9});
      await seed({sessions: {ONE, ahead}, loadedFrom: 0});
      setNow('2026-12-23T12:00:00Z');
      const {result, rerender, unmount} = await renderLedger();
      const moveClockTo = async (time: string) => {
        setNow(time);
        await act(async () => {
          appStateListeners.forEach(listener => listener('active'));
        });
        return result.current.ledger.days.map(({day}) => toDayKey(day));
      };
      const {ledger} = result.current;
      expect(ledger.days).toHaveLength(1);
      rerender({});
      expect(result.current.ledger).toBe(ledger);

      const both = ['2026-12-01', '2026-12-28'];
      expect(await moveClockTo('2026-12-27T23:59:00Z')).toEqual(['2026-12-01']);
      expect(await moveClockTo('2026-12-28T00:00:00Z')).toEqual(both);
      // And out of it again when it was the clock that was wrong.
      expect(await moveClockTo('2026-12-23T12:30:00Z')).toEqual(['2026-12-01']);
      unmount();
    });

    it('is the same with only a later session as with nothing logged', async () => {
      setNow('2026-12-23T12:00:00Z');
      const startedAt = '2026-12-28T20:00:00Z';
      const readState = async (state: Seed) => {
        await seed({loadedFrom: Date.parse('2026-09-01T00:00:00Z'), ...state});
        const {result, unmount} = await renderLedger();
        const {status, ledger, today, isHistoryStalled, loadedFromDay} =
          result.current;
        unmount();
        return {status, ledger, today, isHistoryStalled, loadedFromDay};
      };
      const onlyLater = await readState({
        sessions: {ahead: makeSession(startedAt, {beer: 9})},
        firstSessionMs: Date.parse(startedAt),
      });
      expect(onlyLater).toMatchObject({
        status: 'ready',
        ledger: {days: [], firstDay: undefined},
      });
      const nothing = await readState({sessions: {}, loadedFrom: 0});
      expect(onlyLater).toEqual(nothing);
    });

    describe('with a session in a zone ahead', () => {
      // 23:40 on 30 November for the person, 00:40 the next day in Prague
      const now = '2026-11-30T23:40:00Z';
      const live = {
        ...makeSession(
          '2026-11-30T23:30:00Z',
          {beer: 3},
          {timezone: 'Europe/Prague' as SelectedTimezone},
        ),
        id: 'LIVE',
        ongoing: true,
      };
      const summarize = (
        {ledger, today}: ReturnType<typeof useLedger>,
        offset: number,
      ) => {
        const period = getPeriod('month', offset, {
          today,
          weekStart: 1,
          firstDay: ledger.firstDay,
        });
        return summarizeWindow(ledger, period.window, {
          limits: LIMITS,
          weekStart: 1,
          today,
        });
      };

      it('is the day of that session, which counts in the current period', async () => {
        await seed({
          sessions: {old: makeSession('2026-11-29T20:00:00Z', {beer: 1})},
          loadedFrom: 0,
        });
        setNow(now);
        await Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, live);
        const {result, unmount} = await renderLedger();
        expect(toDayKey(result.current.today)).toBe('2026-12-01');
        expect(summarize(result.current, 0)).toMatchObject({
          units: 3,
          drinkingDays: 1,
          trackedDays: 1,
          alcoholFreeDays: 0,
        });
        // The day that isn't quite over is a day of the month before.
        expect(summarize(result.current, -1)).toMatchObject({
          units: 1,
          drinkingDays: 1,
          trackedDays: 2,
          alcoholFreeDays: 1,
        });

        // And it stays there once it has ended.
        await act(async () => {
          await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
            [ME]: {LIVE: {...live, ongoing: false}},
          });
          await Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, null);
        });
        await settle();
        expect(toDayKey(result.current.today)).toBe('2026-12-01');
        expect(summarize(result.current, 0).units).toBe(3);
        unmount();
      });

      it('is not moved by a session dated ahead', async () => {
        await seed({
          sessions: {ahead: makeSession('2026-12-02T12:00:00Z', {beer: 1})},
          loadedFrom: 0,
        });
        setNow(now);
        const {result, unmount} = await renderLedger();
        expect(toDayKey(result.current.today)).toBe('2026-11-30');
        unmount();
      });
    });
  });

  describe('older history', () => {
    const now = new Date();
    // Midnight where the person is, wherever the tests run
    const floor = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 3, 1);
    const firstSessionMs = subMonths(now, 20).getTime();
    const recent = makeSession(subMonths(now, 1).toISOString(), {beer: 1});
    const old = makeSession(new Date(firstSessionMs).toISOString(), {beer: 3});
    const dayOf = (ms: number) =>
      toDayNumber(new Date(ms).toISOString().slice(0, 10));
    const floorDay = dayOf(floor);

    /** Answers a read of older sessions with the old one, down to `from`. */
    const answerWithOld = (command: string) =>
      Promise.resolve({
        jsonCode: 200,
        onyxData:
          command === READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS
            ? [
                {
                  onyxMethod: Onyx.METHOD.MERGE,
                  key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
                  value: {[ME]: {old}},
                },
              ]
            : [],
      });
    const isDayLoaded = (
      {isWindowLoaded}: ReturnType<typeof useLedger>,
      day: DayNumber,
    ) => isWindowLoaded({start: day, end: day});

    it('is asked for, and is whole once it lands', async () => {
      let answer: () => void = () => undefined;
      mockXhr.mockImplementation(
        (command: string) =>
          new Promise(resolve => {
            answer = () => resolve(answerWithOld(command));
            if (command !== READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS) {
              answer();
            }
          }),
      );
      await seed({sessions: {recent}, loadedFrom: floor, firstSessionMs});
      const {result, unmount} = await renderLedger();

      expect(windowReads()).toEqual([
        expect.objectContaining({from: 0, before: floor}),
      ]);
      const {isWindowLoaded, ledger} = result.current;
      expect(result.current).toMatchObject({
        status: 'ready',
        isHistoryComplete: false,
        isHistoryStalled: false,
        loadedFromDay: floorDay,
      });
      expect(isWindowLoaded({start: floorDay + 1, end: floorDay + 30})).toBe(
        true,
      );
      expect(isWindowLoaded({start: floorDay - 1, end: floorDay + 1})).toBe(
        false,
      );
      // Known already, so a dry month in between isn't taken for the time
      // before the person began to log.
      expect(ledger.firstDay).toBe(dayOf(firstSessionMs));

      await act(async () => {
        answer();
      });
      await settle();
      expect(result.current.ledger.days).toHaveLength(2);
      expect(result.current).toMatchObject({
        isHistoryComplete: true,
        isHistoryStalled: false,
        loadedFromDay: undefined,
      });
      expect(result.current.isWindowLoaded({start: 0, end: floorDay})).toBe(
        true,
      );
      expect(windowReads()).toHaveLength(1);
      unmount();
    });

    it('is not asked for when all of it is here', async () => {
      await seed({sessions: {old, recent}, loadedFrom: 0, firstSessionMs});
      const whole = await renderLedger();
      whole.unmount();
      // A floor at or below the first session means the same.
      await seed({
        sessions: {old, recent},
        loadedFrom: firstSessionMs,
        firstSessionMs,
      });
      const reached = await renderLedger();
      expect(reached.result.current.isHistoryComplete).toBe(true);
      reached.unmount();
      expect(windowReads()).toHaveLength(0);
    });

    it('leaves the calendar on Home as short as it is', async () => {
      const pull = jest.spyOn(
        Calendar,
        'setSessionsCalendarMonthsLoadedForUser',
      );
      // A stored first session of 1970 would have made it 57 years long.
      await seed({sessions: {recent}, loadedFrom: floor, firstSessionMs: -1});
      const {unmount} = await renderLedger();
      expect(windowReads()).toHaveLength(1);
      expect(pull).not.toHaveBeenCalled();
      pull.mockRestore();
      unmount();
    });

    it.each([
      ['the screen gets the focus', () => setFocused(false), setFocused],
      ['the connection comes back', () => setOffline(true), undefined],
    ])(
      'does not stay held after a failed read, and is asked for again when %s',
      async (_, leave, comeBack) => {
        mockXhr.mockImplementation((command: string) =>
          command === READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS
            ? Promise.reject(new Error('Failed to fetch'))
            : Promise.resolve({jsonCode: 200, onyxData: []}),
        );
        // Without the first session's date too: a person can lack it.
        await seed({sessions: {recent}, loadedFrom: floor});
        const {result, unmount} = await renderLedger();
        expect(windowReads()).toHaveLength(1);
        expect(result.current).toMatchObject({
          isOffline: false,
          isHistoryStalled: true,
          loadedFromDay: floorDay,
        });
        expect(isDayLoaded(result.current, floorDay - 1)).toBe(false);

        mockXhr.mockImplementation(answerWithOld);
        await leave();
        expect(windowReads()).toHaveLength(1);
        expect(result.current.isHistoryStalled).toBe(true);
        await (comeBack ? comeBack(true) : setOffline(false));
        expect(windowReads().length).toBeGreaterThan(1);
        expect(result.current).toMatchObject({
          isHistoryStalled: false,
          isHistoryComplete: true,
        });
        expect(result.current.ledger.days).toHaveLength(2);
        unmount();
      },
    );

    it('joins the read behind app open while that is still out', async () => {
      await seed({sessions: {recent}, loadedFrom: floor, firstSessionMs});
      let answer: (response: unknown) => void = () => {};
      mockXhr.mockImplementation(
        () =>
          new Promise(resolve => {
            answer = resolve;
          }),
      );
      act(() => {
        readFullSessionHistory(ME);
      });
      const {result, unmount} = await renderLedger();
      expect(windowReads()).toHaveLength(1);
      expect(result.current.isHistoryStalled).toBe(false);

      // It fails, and only then this screen has something to say.
      await act(async () => {
        answer({jsonCode: 500, onyxData: []});
      });
      await settle();
      expect(result.current.isHistoryStalled).toBe(true);
      await setFocused(false);
      await setFocused(true);
      expect(windowReads()).toHaveLength(2);
      unmount();
    });

    it('gives up on a read without an answer after a minute, and then asks anew', async () => {
      // The minute passes by hand. All other timers run as they do.
      let endMinute: (() => void) | undefined;
      const setRealTimeout = global.setTimeout;
      const timers = jest.spyOn(global, 'setTimeout').mockImplementation(((
        callback: () => void,
        delay?: number,
      ) => {
        if (delay !== 60 * 1000) {
          return setRealTimeout(callback, delay);
        }
        endMinute = callback;
        return undefined;
      }) as never);
      await seed({sessions: {recent}, loadedFrom: floor, firstSessionMs});
      const answers: Array<(response: unknown) => void> = [];
      mockXhr.mockImplementation(
        () =>
          new Promise(resolve => {
            answers.push(resolve);
          }),
      );
      act(() => {
        readFullSessionHistory(ME);
      });
      const {result, unmount} = await renderLedger();
      await setFocused(false);
      await setFocused(true);
      expect(windowReads()).toHaveLength(1);
      expect(result.current.isHistoryStalled).toBe(false);

      act(() => endMinute?.());
      await settle();
      expect(result.current.isHistoryStalled).toBe(true);
      expect(windowReads()).toHaveLength(1);

      await setFocused(false);
      await setFocused(true);
      expect(windowReads()).toHaveLength(2);
      expect(result.current.isHistoryStalled).toBe(true);

      // The first one's answer still counts, however late.
      const late: unknown = await answerWithOld(
        READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS,
      );
      await act(async () => answers.at(0)?.(late));
      await settle();
      expect(result.current).toMatchObject({
        isHistoryStalled: false,
        isHistoryComplete: true,
      });
      timers.mockRestore();
      unmount();
    });

    it('is stalled while offline', async () => {
      await setOffline(true);
      await seed({sessions: {recent}, loadedFrom: floor, firstSessionMs});
      const {result, unmount} = await renderLedger();
      expect(result.current.isHistoryStalled).toBe(true);
      expect(windowReads()).toHaveLength(0);
      unmount();
    });

    it('is stalled when app open failed and did not say how far the device reaches', async () => {
      await seed({sessions: {recent}, firstSessionMs});
      await Onyx.set(ONYXKEYS.IS_LOADING_APP, true);
      const {result, unmount} = await renderLedger();
      expect(result.current.isHistoryStalled).toBe(false);
      await act(async () => {
        await Onyx.set(ONYXKEYS.IS_LOADING_APP, false);
      });
      await settle();
      expect(result.current).toMatchObject({
        isHistoryStalled: true,
        loadedFromDay: dayOf(recent.start_time),
      });
      unmount();
    });

    it('does not call a day final that a session from a zone ahead can still land on', async () => {
      // Begun just before the floor, on the day after in its own zone
      const missing = makeSession(
        new Date(floor - 60 * 60 * 1000).toISOString(),
        {beer: 1},
        {timezone: 'Pacific/Kiritimati' as SelectedTimezone},
      );
      await seed({sessions: {missing}, loadedFrom: 0});
      const whole = await renderLedger();
      const missingDay = whole.result.current.ledger.days.at(0)?.day ?? NaN;
      expect(missingDay).toBe(floorDay);
      whole.unmount();

      await seed({sessions: {recent}, loadedFrom: floor, firstSessionMs});
      const {result, unmount} = await renderLedger();
      expect(isDayLoaded(result.current, missingDay)).toBe(false);
      expect(isDayLoaded(result.current, missingDay + 1)).toBe(true);
      unmount();
    });

    it('waits for app open to say how far the device reaches', async () => {
      await seed({sessions: {recent}, firstSessionMs});
      const {result, unmount} = await renderLedger();
      const day = dayOf(recent.start_time);
      expect(result.current.isWindowLoaded({start: day, end: day})).toBe(false);
      expect(result.current.loadedFromDay).toBe(day);
      expect(windowReads()).toHaveLength(0);
      unmount();
    });

    it('does not promise a day the floor cuts through', async () => {
      await seed({
        sessions: {recent},
        loadedFrom: floor + 60 * 60 * 1000,
        firstSessionMs,
      });
      const {result, unmount} = await renderLedger();
      expect(result.current.loadedFromDay).toBe(floorDay + 1);
      unmount();
    });
  });
});
