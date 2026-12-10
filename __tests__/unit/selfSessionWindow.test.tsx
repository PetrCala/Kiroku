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
import StatsContextProvider from '@components/StatsContextProvider';
import useDrinkingSessionsFetch from '@hooks/useDrinkingSessionsFetch';
import useNewestSessionsFill from '@hooks/useNewestSessionsFill';
import {READ_COMMANDS, WRITE_COMMANDS} from '@libs/API/types';
import * as App from '@userActions/App';
import * as Calendar from '@userActions/Calendar';
import ONYXKEYS from '@src/ONYXKEYS';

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

const RECENT = {start_time: subMonths(new Date(), 1).getTime()};
const OLD = {start_time: subMonths(new Date(), 10).getTime()};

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

/** What `GET /v1/users/:uid/sessions?from=` answers for the history above. */
function windowResponse(data: Data) {
  const from = Number(data.from);
  return ok([
    mergeSessions(
      from <= OLD.start_time ? {old: OLD, recent: RECENT} : {recent: RECENT},
    ),
  ]);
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

    expect(windowReads()).toHaveLength(1);
    expect(await cachedSessionIDs()).toEqual(['old', 'recent']);
    first.unmount();
    second.unmount();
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
    expect(await cachedSessionIDs()).toEqual(['old', 'recent']);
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
    expect(await cachedSessionIDs()).toEqual(['old', 'recent']);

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
    expect(await cachedSessionIDs()).toEqual(['old', 'recent']);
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
});

describe('a user with no session inside the app-open window', () => {
  const emptySnapshot = () => ok([mergeSessions(null), mergeSessions({})]);

  beforeEach(() => {
    mockXhr.mockImplementation((command: string, data: Data) => {
      if (command === WRITE_COMMANDS.OPEN_APP) {
        return Promise.resolve(emptySnapshot());
      }
      if (command === READ_COMMANDS.OPEN_SESSIONS_PAGE && !data.before) {
        return Promise.resolve({
          ...ok([mergeSessions({old: OLD})]),
          sessionsPage: {nextCursor: null, count: 1},
        });
      }
      return Promise.resolve(ok());
    });
  });

  it('gets their newest sessions once app open has answered', async () => {
    const hook = renderHook(() => useNewestSessionsFill(ME));
    await settle();
    expect(mockXhr).not.toHaveBeenCalled();

    await act(async () => {
      App.openApp();
    });
    await settle();

    expect(await cachedSessionIDs()).toEqual(['old']);
    expect(await readOnce(ONYXKEYS.SESSIONS_LOADED_FROM)).toEqual({[ME]: 0});
    hook.unmount();
  });
});
