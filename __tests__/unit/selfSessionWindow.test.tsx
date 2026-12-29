/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) and per-user map keys are dictated by the real shapes */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what the device holds */
/* eslint-disable rulesdir/no-onyx-connect, rulesdir/prefer-onyx-connect-in-libs -- test-only reads of the final Onyx state */

/**
 * The signed-in user's windowed session history (Sessions v2 RFC §10), on the
 * real request pipeline (action -> API -> middleware -> OnyxUpdates -> Onyx)
 * with only the HTTP layer stubbed: app open ships the recent months, and
 * every screen that needs more must actually get it and keep it.
 */
import {act, render, renderHook} from '@testing-library/react-native';
import {subMonths} from 'date-fns';
import React from 'react';
import {View} from 'react-native';
import Onyx from 'react-native-onyx';
import type {OnyxKey, OnyxUpdate} from 'react-native-onyx';
import OnyxProvider from '@components/OnyxProvider';
import OwnSessionHistorySync from '@components/OwnSessionHistorySync';
import StatsContextProvider from '@components/StatsContextProvider';
import useDrinkingSessionsFetch from '@hooks/useDrinkingSessionsFetch';
import {READ_COMMANDS, WRITE_COMMANDS} from '@libs/API/types';
import * as SessionWindow from '@libs/SessionWindow';
import {getStartOfDay} from '@libs/ZonedTime';
import * as App from '@userActions/App';
import * as Calendar from '@userActions/Calendar';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DateString} from '@src/types/onyx/OnyxCommon';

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

jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'user-1'}}}),
}));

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

jest.mock('@libs/generatePushID', () => ({
  __esModule: true,
  default: () => 'generated-id',
}));

jest.mock('@libs/Navigation/Navigation', () => ({
  navigate: jest.fn(),
  goBack: jest.fn(),
}));

jest.mock('@libs/Localize', () => ({translateLocal: (key: string) => key}));

jest.setTimeout(30000);

const ME = 'user-1';
const LEVER: OnyxKey = `${ONYXKEYS.COLLECTION.SESSIONS_CALENDAR_MONTHS_BY_USER_ID}${ME}`;

const RECENT = {start_time: subMonths(new Date(), 1).getTime(), note: 'recent'};
const OLD = {start_time: subMonths(new Date(), 10).getTime(), note: 'old'};

type Data = Record<string, unknown>;

function ok(onyxData: OnyxUpdate[] = []) {
  return {jsonCode: 200, onyxData};
}

function mergeSessions(value: unknown): OnyxUpdate {
  return {
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
    value: {[ME]: value},
  } as OnyxUpdate;
}

/**
 * What `GET /v1/users/:uid/sessions?from=&before=` answers for the history
 * above (and for `extra`, sessions a test adds as the server holds them).
 */
function windowResponse(data: Data, extra: Record<string, Data> = {}) {
  const from = Number(data.from);
  const before =
    typeof data.before === 'number' ? data.before : Number.POSITIVE_INFINITY;
  const all: Record<string, Data> = {old: OLD, recent: RECENT, ...extra};
  const inWindow = Object.fromEntries(
    Object.entries(all).filter(
      ([, session]) =>
        Number(session.start_time) >= from &&
        Number(session.start_time) < before,
    ),
  );
  return ok([mergeSessions(inWindow)]);
}

/** The windowed app-open snapshot: `null` then merge, the recent months only. */
function snapshotResponse() {
  return ok([mergeSessions(null), mergeSessions({recent: RECENT})]);
}

function windowReads(): Data[] {
  return mockXhr.mock.calls
    .filter(
      ([command]) => command === READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS,
    )
    .map(([, data]) => data as Data);
}

/** Puts the clock at `now`, `new Date()` included. Timers stay real. */
function setClock(now: Date): void {
  jest.useFakeTimers({
    now,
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

function readOnce<T>(key: OnyxKey): Promise<T | undefined> {
  return new Promise(resolve => {
    const connection = Onyx.connect({
      key,
      callback: (value: unknown) => {
        Onyx.disconnect(connection);
        resolve(value as T | undefined);
      },
    });
  });
}

async function cachedSessionIDs(): Promise<string[]> {
  const cached = await readOnce<Record<string, Data>>(
    ONYXKEYS.CACHED_DRINKING_SESSIONS,
  );
  return Object.keys(cached?.[ME] ?? {}).sort();
}

/**
 * Kiroku#1917: the user ends their live session while an own read started by
 * `startRead` is in flight, and the server answers that read with the session
 * as it held it when the read went out. Resolves to the session as the device
 * holds it once the answer has landed.
 */
async function endLiveSessionDuringRead(
  startRead: () => Promise<{unmount: () => void}>,
): Promise<Data | undefined> {
  const live = {start_time: Date.now() - 60 * 60 * 1000, ongoing: true};
  let answerRead: () => void = () => undefined;
  mockXhr.mockImplementation((command: string, data: Data) => {
    if (command !== READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS) {
      return Promise.resolve(ok());
    }
    return new Promise(resolve => {
      answerRead = () => resolve(windowResponse(data, {live}));
    });
  });
  await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {[ME]: {live}});
  const screen = await startRead();
  await settle();
  expect(windowReads()).toHaveLength(1);

  // The finalize's optimistic data, while the read is out.
  await act(async () => {
    await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
      [ME]: {live: {ongoing: false}},
    });
  });
  await act(async () => {
    answerRead();
  });
  await settle();

  const cached = await readOnce<Record<string, Record<string, Data>>>(
    ONYXKEYS.CACHED_DRINKING_SESSIONS,
  );
  screen.unmount();
  return cached?.[ME]?.live;
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  jest.useRealTimers();
  mockXhr.mockReset();
  mockXhr.mockImplementation((command: string, data: Data) =>
    Promise.resolve(
      command === READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS
        ? windowResponse(data)
        : ok(),
    ),
  );
  await Onyx.clear();
  await settle();
});

describe('the own-session window', () => {
  it('does not read the months app open already ships', async () => {
    const hook = renderHook(() => useDrinkingSessionsFetch(ME));
    await settle();

    expect(windowReads()).toHaveLength(0);
    hook.unmount();
  });

  it('reads a deeper window once, however many screens ask for it', async () => {
    await Onyx.set(LEVER, 12);

    const first = renderHook(() => useDrinkingSessionsFetch(ME));
    const second = renderHook(() => useDrinkingSessionsFetch(ME));
    await settle();

    // Only the months older than app open's: the recent ones are its to ship.
    expect(windowReads()).toEqual([
      expect.objectContaining({before: SessionWindow.getBootSessionsFrom()}),
    ]);
    expect(await cachedSessionIDs()).toEqual(['old']);
    first.unmount();
    second.unmount();
  });

  // On Kiritimati the 1st begins while it's still the day before nearly
  // everywhere else.
  it('reads the whole first month of a deeper window, however far east it was', async () => {
    setClock(new Date('2026-06-15T10:30:00Z'));
    const timezone = 'Pacific/Kiritimati';
    const day = '2025-06-01' as DateString;
    const first = {start_time: getStartOfDay(day, timezone), timezone};
    mockXhr.mockImplementation((_command: string, data: Data) =>
      Promise.resolve(windowResponse(data, {first})),
    );
    await Onyx.set(LEVER, 12);

    const hook = renderHook(() => useDrinkingSessionsFetch(ME));
    await settle();

    expect(await cachedSessionIDs()).toContain('first');
    hook.unmount();
  });

  // Kiroku#1917, through a screen widening the window instead.
  it('does not undo a session ended while a deeper window is in flight', async () => {
    await Onyx.set(LEVER, 12);

    const live = await endLiveSessionDuringRead(async () =>
      renderHook(() => useDrinkingSessionsFetch(ME)),
    );

    expect(live?.ongoing).toBe(false);
  });

  it('reads a friend without an upper bound', async () => {
    const hook = renderHook(() => useDrinkingSessionsFetch('friend-1'));
    await settle();

    expect(windowReads()).toHaveLength(1);
    expect(windowReads()[0]).not.toHaveProperty('before');
    hook.unmount();
  });

  // The first of a month begins earlier further east than on this device.
  it('reads a friend from two days before the month', async () => {
    setClock(new Date('2026-06-15T10:30:00Z'));
    const hook = renderHook(() => useDrinkingSessionsFetch('friend-1'));
    await settle();

    expect(windowReads().map(read => read.from)).toEqual([
      Date.parse('2026-02-27T00:00:00Z'),
    ]);
    hook.unmount();
  });

  it('reads a friend from there again when the connection is back', async () => {
    setClock(new Date('2026-06-15T10:30:00Z'));
    const setOffline = async (isOffline: boolean) => {
      const {ONLINE, OFFLINE} = CONST.NETWORK.NETWORK_STATUS;
      const networkStatus = isOffline ? OFFLINE : ONLINE;
      await act(async () => {
        await Onyx.merge(ONYXKEYS.NETWORK, {isOffline, networkStatus});
      });
      await settle();
    };
    const hook = renderHook(() => useDrinkingSessionsFetch('friend-1'), {
      wrapper: OnyxProvider,
    });
    await settle();
    await setOffline(true);
    await setOffline(false);

    const from = Date.parse('2026-02-27T00:00:00Z');
    expect(windowReads().map(read => read.from)).toEqual([from, from]);
    hook.unmount();
  });

  it('does not count a failed read as loaded', async () => {
    await Onyx.set(LEVER, 12);
    mockXhr.mockImplementation(() => Promise.reject(new Error('500')));
    const first = renderHook(() => useDrinkingSessionsFetch(ME));
    await settle();
    expect(windowReads()).toHaveLength(1);
    expect(first.result.current.isFetchingOlderMonths).toBe(false);
    first.unmount();

    mockXhr.mockImplementation((_command: string, data: Data) =>
      Promise.resolve(windowResponse(data)),
    );
    const second = renderHook(() => useDrinkingSessionsFetch(ME));
    await settle();

    expect(windowReads()).toHaveLength(2);
    expect(await cachedSessionIDs()).toEqual(['old']);
    second.unmount();
  });

  it('reads the older months again when a later app-open answer replaces them', async () => {
    let answerOpen: (response: unknown) => void = () => undefined;
    mockXhr.mockImplementation((command: string, data: Data) => {
      if (command === WRITE_COMMANDS.OPEN_APP) {
        return new Promise(resolve => {
          answerOpen = resolve;
        });
      }
      return Promise.resolve(windowResponse(data));
    });
    await Onyx.set(LEVER, 12);

    App.openApp();
    await settle();
    const hook = renderHook(() => useDrinkingSessionsFetch(ME));
    await settle();
    expect(await cachedSessionIDs()).toEqual(['old']);

    await act(async () => {
      answerOpen(snapshotResponse());
    });
    await settle();

    expect(await cachedSessionIDs()).toEqual(['old', 'recent']);
    hook.unmount();
  });

  it('is fetched by Statistics itself, not by a screen behind it', async () => {
    // On a phone Home is a frozen tab while Statistics is open, so nothing
    // else is there to react to the range Statistics asks for.
    await Onyx.merge(ONYXKEYS.USER_DATA_LIST, {
      [ME]: {earliest_session_at: OLD.start_time},
    });
    await Onyx.merge(ONYXKEYS.STATISTICS_FILTERS, {preset: 'All'});

    const screen = render(
      <OnyxProvider>
        <StatsContextProvider>
          <View />
        </StatsContextProvider>
      </OnyxProvider>,
    );
    await settle();

    expect(windowReads()).toHaveLength(1);
    expect(await cachedSessionIDs()).toEqual(['old']);
    screen.unmount();
  });

  it('forgets how deep a screen scrolled on the next launch', async () => {
    await Onyx.set(LEVER, 40);

    Calendar.resetCalendarStateForColdLaunch();
    await settle();

    expect(await readOnce(LEVER)).toBeUndefined();
  });

  it('keeps a depth set after the launch, even with none to clear', async () => {
    Calendar.resetCalendarStateForColdLaunch();
    await settle();

    await Onyx.set(LEVER, 12);
    await settle();

    expect(await readOnce(LEVER)).toBe(12);
  });

  // On the web another tab's launch forgets the depths this tab still follows.
  it('is read by a screen opened after another tab was started', async () => {
    const friend = 'friend-1';
    await Onyx.set(
      `${ONYXKEYS.COLLECTION.SESSIONS_CALENDAR_MONTHS_BY_USER_ID}${friend}`,
      12,
    );
    const profile = renderHook(() => useDrinkingSessionsFetch(friend));
    await settle();
    expect(windowReads()).toHaveLength(1);

    await act(async () => Calendar.resetCalendarStateForColdLaunch());
    await settle();
    const readsBefore = windowReads().length;

    const day = renderHook(() => useDrinkingSessionsFetch(friend));
    // The read goes out as the first one ends, and is answered in the second.
    await settle();
    await settle();
    expect(windowReads()).toHaveLength(readsBefore + 1);
    expect(day.result.current.isLoading).toBe(false);
    profile.unmount();
    day.unmount();
  });
});

describe('the rest of the history, read behind app open', () => {
  let appOpenSessions: Data;

  beforeEach(() => {
    appOpenSessions = {recent: RECENT};
    mockXhr.mockImplementation((command: string, data: Data) => {
      if (command === WRITE_COMMANDS.OPEN_APP) {
        return Promise.resolve(
          ok([mergeSessions(null), mergeSessions(appOpenSessions)]),
        );
      }
      return Promise.resolve(
        command === READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS
          ? windowResponse(data)
          : ok(),
      );
    });
  });

  function renderSync() {
    return render(
      <OnyxProvider>
        <OwnSessionHistorySync />
      </OnyxProvider>,
    );
  }

  /**
   * The state app open leaves behind: the recent months, their floor, and the
   * mark that this launch's app open has answered.
   */
  async function seedWindow(): Promise<void> {
    await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
      [ME]: {recent: RECENT},
    });
    await Onyx.merge(ONYXKEYS.SESSIONS_LOADED_FROM, {
      [ME]: SessionWindow.getBootSessionsFrom(),
    });
    await Onyx.merge(ONYXKEYS.USER_DATA_HYDRATED, true);
  }

  it('lands once app open has answered, without any screen asking', async () => {
    const screen = renderSync();
    await settle();
    expect(mockXhr).not.toHaveBeenCalled();

    await act(async () => {
      App.openApp();
    });
    await settle();

    expect(windowReads()).toEqual([expect.objectContaining({from: 0})]);
    expect(await cachedSessionIDs()).toEqual(['old', 'recent']);
    expect(await readOnce(ONYXKEYS.SESSIONS_LOADED_FROM)).toEqual({[ME]: 0});
    screen.unmount();
  });

  it('gives a user with nothing recent their older sessions', async () => {
    appOpenSessions = {};
    const screen = renderSync();

    await act(async () => {
      App.openApp();
    });
    await settle();

    expect(await cachedSessionIDs()).toEqual(['old']);
    screen.unmount();
  });

  // Kiroku#1917: the session was ended about a second after this read went
  // out, and the read's late answer put it back as ongoing.
  it('does not undo a session ended while it is in flight', async () => {
    await seedWindow();

    const live = await endLiveSessionDuringRead(async () => renderSync());

    expect(windowReads()).toEqual([
      expect.objectContaining({
        from: 0,
        before: SessionWindow.getBootSessionsFrom(),
      }),
    ]);
    expect(live?.ongoing).toBe(false);
    expect(await cachedSessionIDs()).toEqual(['live', 'old', 'recent']);
  });

  it('waits for queued writes, so its answer cannot undo them', async () => {
    let answerOpen: () => void = () => undefined;
    mockXhr.mockImplementation((command: string, data: Data) => {
      if (command === WRITE_COMMANDS.OPEN_APP) {
        return new Promise(resolve => {
          answerOpen = () => resolve(snapshotResponse());
        });
      }
      return Promise.resolve(windowResponse(data));
    });
    await seedWindow();
    App.openApp();
    await settle();

    const screen = renderSync();
    await settle();
    expect(windowReads()).toHaveLength(0);

    await act(async () => {
      answerOpen();
    });
    await settle();

    expect(windowReads()).toHaveLength(1);
    expect(await cachedSessionIDs()).toEqual(['old', 'recent']);
    screen.unmount();
  });

  it('waits for the connection', async () => {
    await seedWindow();
    await Onyx.merge(ONYXKEYS.NETWORK, {shouldForceOffline: true});

    const screen = renderSync();
    await settle();
    expect(windowReads()).toHaveLength(0);

    await act(async () => {
      await Onyx.merge(ONYXKEYS.NETWORK, {shouldForceOffline: false});
    });
    await settle();

    expect(await cachedSessionIDs()).toEqual(['old', 'recent']);
    screen.unmount();
  });

  it('is read once while a screen deepens the window meanwhile', async () => {
    mockXhr.mockImplementation(() => new Promise(() => {}));
    await seedWindow();
    const screen = renderSync();
    await settle();

    await act(async () => {
      await Onyx.merge(ONYXKEYS.SESSIONS_LOADED_FROM, {[ME]: OLD.start_time});
    });
    await settle();

    expect(windowReads()).toHaveLength(1);
    screen.unmount();
  });

  it('does not make the next launch ask app open for everything', async () => {
    await Onyx.merge(ONYXKEYS.SESSIONS_LOADED_FROM, {[ME]: 0});

    Calendar.resetCalendarStateForColdLaunch();
    await settle();
    await act(async () => {
      App.openApp();
    });
    await settle();

    expect(mockXhr).toHaveBeenCalledWith(
      WRITE_COMMANDS.OPEN_APP,
      expect.objectContaining({
        sessionsFrom: SessionWindow.getBootSessionsFrom(),
      }),
    );
  });
});
