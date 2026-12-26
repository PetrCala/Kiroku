/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what the device holds */

/**
 * Deleting a finished session, and taking it back.
 *
 * Runs on the real pipeline (action -> API -> SequentialQueue -> middleware ->
 * OnyxUpdates -> Onyx) with only the HTTP layer stubbed. What the user sees is
 * read through the hook every screen uses.
 */
import {act, render, renderHook} from '@testing-library/react-native';
import React from 'react';
import {AccessibilityInfo, AppState} from 'react-native';
import type {AppStateStatus} from 'react-native';
import Onyx from 'react-native-onyx';
import type {OnyxKey, OnyxUpdate} from 'react-native-onyx';
import HeldSessionDeleteSync from '@components/HeldSessionDeleteSync';
import useCachedDrinkingSessions from '@hooks/useCachedDrinkingSessions';
import {READ_COMMANDS, WRITE_COMMANDS} from '@libs/API/types';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import * as DS from '@userActions/DrinkingSession';
import * as PersistedRequests from '@userActions/PersistedRequests';
import * as SessionDelete from '@userActions/SessionDelete';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  HeldSessionDelete,
  UserDrinkingSessionsList,
} from '@src/types/onyx';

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

jest.mock('@libs/FeatureFlags', () => ({isEnabled: () => false}));

const ME = 'uid-me';
const mockAuth: {currentUser: {uid: string} | null} = {
  currentUser: {uid: 'uid-me'},
};
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => mockAuth,
}));

jest.mock('@libs/ActiveClientManager', () => ({
  isClientTheLeader: () => true,
  isReady: () => true,
}));

let mockPlatform = '';
jest.mock('@libs/getPlatform', () => ({
  __esModule: true,
  default: () => mockPlatform,
}));
jest.mock('@libs/Pusher/pusher', () => ({getPusherSocketID: () => ''}));

jest.mock('@react-native-community/netinfo', () =>
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return
  require('@react-native-community/netinfo/jest/netinfo-mock'),
);

jest.mock('@libs/generatePushID', () => ({
  __esModule: true,
  default: () => '-Ngenerated',
}));

jest.mock('@libs/Navigation/Navigation', () => ({
  navigate: jest.fn(),
  goBack: jest.fn(),
}));

jest.mock('@libs/Localize', () => ({
  translateLocal: (key: string) => key,
  translate: (_locale: string, key: string) => key,
}));

jest.mock('react-native/Libraries/Interaction/InteractionManager', () => ({
  runAfterInteractions: (task: () => void) => {
    task();
    return {cancel: () => {}};
  },
}));

jest.setTimeout(30000);

const FRIDAY = '-Nfriday';
const SUNDAY = '-Nsunday';
const START = 1_700_000_000_000;

/** Long enough never to end by itself within a test. */
const ENDLESS = 60_000;
/** Short enough to wait for. */
const BRIEF = 60;

async function settle(ms = 0): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 10; i++) {
      // eslint-disable-next-line no-await-in-loop
      await new Promise<void>(resolve => {
        setTimeout(resolve, ms / 10);
      });
    }
  });
}

async function waitFor(
  predicate: () => boolean,
  timeoutMs = 10000,
): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error('waitFor timed out');
    }
    // eslint-disable-next-line no-await-in-loop
    await settle(10);
  }
}

async function readOnce<T>(key: OnyxKey): Promise<T | undefined> {
  await settle();
  return new Promise(resolve => {
    // eslint-disable-next-line rulesdir/no-onyx-connect, rulesdir/prefer-onyx-connect-in-libs -- test-only read of the final Onyx state; no React render here
    const connection = Onyx.connect({
      key,
      callback: (value: unknown) => {
        Onyx.disconnect(connection);
        resolve(value as T | undefined);
      },
    });
  });
}

function heldRecord(): Promise<HeldSessionDelete | undefined> {
  return readOnce<HeldSessionDelete>(ONYXKEYS.HELD_SESSION_DELETE);
}

/** The ids the device has stored, shown or not. */
async function storedIds(): Promise<string[]> {
  const cached = await readOnce<UserDrinkingSessionsList>(
    ONYXKEYS.CACHED_DRINKING_SESSIONS,
  );
  return Object.keys(cached?.[ME] ?? {}).sort();
}

/**
 * The ids on screen, and every set of them there has been, so that a session
 * that comes back for a moment is caught.
 */
function watchScreen() {
  const history: string[] = [];
  const {unmount} = renderHook(() => {
    const [sessionsByUser] = useCachedDrinkingSessions();
    history.push(
      Object.keys(sessionsByUser?.[ME] ?? {})
        .sort()
        .join(),
    );
  });
  return {
    shown: () => history.at(-1),
    history: () =>
      history.filter((ids, i) => i === 0 || ids !== history[i - 1]),
    clear: () => history.splice(0, history.length - 1),
    unmount,
  };
}

async function setNetwork(isOffline: boolean): Promise<void> {
  await Onyx.merge(ONYXKEYS.NETWORK, {isOffline});
  await settle();
}

// The constants without their literal types, so a test can shorten the waits.
const waits: {
  UNDO_WINDOW_MS: number;
  UNDO_WINDOW_EXTENDED_MS: number;
  UNDO_SIGN_OUT_WAIT_MS: number;
} = CONST.SESSION;

function setUndoWindow(ms: number) {
  jest.replaceProperty(waits, 'UNDO_WINDOW_MS', ms);
}

function ok(onyxData: OnyxUpdate[] = []) {
  return {jsonCode: 200, onyxData};
}

function finished(
  id: string,
  overrides: Partial<DrinkingSession> = {},
): DrinkingSession {
  return {
    id,
    start_time: START,
    end_time: START + 1000,
    blackout: false,
    note: '',
    timezone: 'Europe/Prague',
    type: CONST.SESSION.TYPES.LIVE,
    ongoing: false,
    drinks: {[START]: {beer: 3}},
    ...overrides,
  };
}

const friday = finished(FRIDAY, {name: 'Friday'});
const sunday = finished(SUNDAY, {name: 'Sunday'});

/** A read's answer from before the delete: the server still has both. */
const staleHistory = ok([
  {
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
    value: {[ME]: {[FRIDAY]: friday, [SUNDAY]: sunday}},
  },
]);

/** The session ids whose delete has reached the server, in order. */
function deletesSent(): unknown[] {
  return mockXhr.mock.calls
    .filter(([command]) => command === WRITE_COMMANDS.DELETE_SESSION)
    .map(([, data]) => (data as {sessionId: string}).sessionId);
}

/**
 * The app closed and opened again: the new run knows nothing but what's
 * stored. Only the module under test starts over; the rest of the app holds no
 * state of the held delete.
 */
function restartApp(): typeof SessionDelete {
  SessionDelete.forgetHeldSessionDelete();
  let nextRun: typeof SessionDelete | undefined;
  jest.isolateModules(() => {
    jest.doMock('react-native-onyx', () => ({__esModule: true, default: Onyx}));
    jest.doMock('@userActions/DrinkingSession', () => DS);
    jest.doMock('@libs/Network/SequentialQueue', () => SequentialQueue);
    nextRun = require<typeof SessionDelete>('@userActions/SessionDelete');
  });
  jest.dontMock('react-native-onyx');
  jest.dontMock('@userActions/DrinkingSession');
  jest.dontMock('@libs/Network/SequentialQueue');
  if (!nextRun) {
    throw new Error('The second run did not load');
  }
  return nextRun;
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  mockAuth.currentUser = {uid: ME};
  mockPlatform = CONST.PLATFORM.IOS;
  mockXhr.mockReset();
  mockXhr.mockImplementation(() => Promise.resolve(ok()));
  jest
    .spyOn(AccessibilityInfo, 'isScreenReaderEnabled')
    .mockResolvedValue(false);
  setUndoWindow(ENDLESS);
  SequentialQueue.resetQueue();
  DSUtils.clearOngoingSessionCache();
  await Onyx.clear();
  await Onyx.multiSet({
    [ONYXKEYS.SESSION]: {authToken: 'tok'},
    [ONYXKEYS.CREDENTIALS]: {},
    [ONYXKEYS.NETWORK]: {isOffline: false},
    [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {
      [ME]: {[FRIDAY]: friday, [SUNDAY]: sunday},
    },
  });
  await settle();
});

afterEach(() => {
  SessionDelete.forgetHeldSessionDelete();
  jest.restoreAllMocks();
});

describe('holding a delete', () => {
  it('hides the session at once and tells the server nothing yet', async () => {
    const screen = watchScreen();
    await settle();
    expect(screen.shown()).toBe(`${FRIDAY},${SUNDAY}`);

    SessionDelete.holdSessionDelete(FRIDAY, friday);
    await settle();

    expect(screen.shown()).toBe(SUNDAY);
    expect(deletesSent()).toEqual([]);
    expect(await storedIds()).toEqual([FRIDAY, SUNDAY]);
    const record = await heldRecord();
    expect(record).toMatchObject({
      userID: ME,
      sessionId: FRIDAY,
      sessionName: 'Friday',
    });
    expect(record && SessionDelete.isHeldByThisRun(record)).toBe(true);
    screen.unmount();
  });

  it('undo brings the session back with everything in it', async () => {
    await Onyx.set(`${ONYXKEYS.COLLECTION.SESSION_LOCATIONS}${FRIDAY}`, {
      l1: {latitude: 50, longitude: 14, timestamp: START},
    } as never);
    const screen = watchScreen();

    SessionDelete.holdSessionDelete(FRIDAY, friday);
    await settle();
    SessionDelete.undoSessionDelete();
    await settle();

    expect(screen.shown()).toBe(`${FRIDAY},${SUNDAY}`);
    const cached = await readOnce<UserDrinkingSessionsList>(
      ONYXKEYS.CACHED_DRINKING_SESSIONS,
    );
    expect(cached?.[ME]?.[FRIDAY]).toEqual(friday);
    expect(
      await readOnce(`${ONYXKEYS.COLLECTION.SESSION_LOCATIONS}${FRIDAY}`),
    ).toBeTruthy();
    expect(await heldRecord()).toBeUndefined();
    expect(deletesSent()).toEqual([]);
    screen.unmount();
  });

  it('undo leaves a session joined with the ones it was joined with', async () => {
    const joined = finished(FRIDAY, {name: 'Friday', joined_id: 'link'});
    await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
      [ME]: {[FRIDAY]: joined},
    });
    await settle();

    SessionDelete.holdSessionDelete(FRIDAY, joined);
    await settle();
    SessionDelete.undoSessionDelete();
    await settle();

    const cached = await readOnce<UserDrinkingSessionsList>(
      ONYXKEYS.CACHED_DRINKING_SESSIONS,
    );
    expect(cached?.[ME]?.[FRIDAY]?.joined_id).toBe('link');
    expect(mockXhr).not.toHaveBeenCalled();
  });

  it('undo after the time is up does nothing', async () => {
    setUndoWindow(BRIEF);
    SessionDelete.holdSessionDelete(FRIDAY, friday);
    await waitFor(() => deletesSent().length > 0);

    SessionDelete.undoSessionDelete();

    expect(await storedIds()).toEqual([SUNDAY]);
  });

  it('a second tap on Delete does not send the first one', async () => {
    SessionDelete.holdSessionDelete(FRIDAY, friday);
    SessionDelete.holdSessionDelete(FRIDAY, friday);
    await settle();

    expect(deletesSent()).toEqual([]);
    expect(await heldRecord()).toMatchObject({sessionId: FRIDAY});
  });

  it('drops a stale copy of the session from the live buffer', async () => {
    DSUtils.setLocalSessionCache(ONYXKEYS.ONGOING_SESSION_DATA, friday);
    await Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, friday);
    await settle();

    SessionDelete.holdSessionDelete(FRIDAY, friday);

    expect(await readOnce(ONYXKEYS.ONGOING_SESSION_DATA)).toBeUndefined();
  });

  it('leaves another live session alone', async () => {
    const live = finished('-Nlive', {ongoing: true});
    DSUtils.setLocalSessionCache(ONYXKEYS.ONGOING_SESSION_DATA, live);
    await Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, live);
    await settle();

    setUndoWindow(BRIEF);
    SessionDelete.holdSessionDelete(FRIDAY, friday);
    await waitFor(() => deletesSent().length > 0);

    expect(await readOnce(ONYXKEYS.ONGOING_SESSION_DATA)).toEqual(live);
  });
});

describe('the end of the wait', () => {
  it('sends the delete once, and the session never shows again', async () => {
    const screen = watchScreen();
    await settle();
    screen.clear();

    setUndoWindow(BRIEF);
    SessionDelete.holdSessionDelete(FRIDAY, friday);
    await waitFor(() => deletesSent().length > 0);
    await settle();

    expect(deletesSent()).toEqual([FRIDAY]);
    expect(await storedIds()).toEqual([SUNDAY]);
    expect(await heldRecord()).toBeUndefined();
    expect(screen.history()).toEqual([`${FRIDAY},${SUNDAY}`, SUNDAY]);
    screen.unmount();
  });

  it('does not touch another session that is open for editing', async () => {
    await Onyx.set(ONYXKEYS.EDIT_SESSION_DATA, sunday);
    setUndoWindow(BRIEF);
    SessionDelete.holdSessionDelete(FRIDAY, friday);
    await waitFor(() => deletesSent().length > 0);

    expect(await readOnce(ONYXKEYS.EDIT_SESSION_DATA)).toEqual(sunday);
  });

  it('a second delete sends the first and can itself be undone', async () => {
    const screen = watchScreen();
    await settle();
    screen.clear();

    SessionDelete.holdSessionDelete(FRIDAY, friday);
    await settle();
    SessionDelete.holdSessionDelete(SUNDAY, sunday);
    await waitFor(() => deletesSent().length > 0);

    expect(deletesSent()).toEqual([FRIDAY]);
    expect(screen.shown()).toBe('');
    expect(await heldRecord()).toMatchObject({
      sessionId: SUNDAY,
      sessionName: 'Sunday',
    });

    SessionDelete.undoSessionDelete();
    await settle();

    expect(screen.history()).toEqual([
      `${FRIDAY},${SUNDAY}`,
      SUNDAY,
      '',
      SUNDAY,
    ]);
    expect(deletesSent()).toEqual([FRIDAY]);
    screen.unmount();
  });

  it('gives the user longer at the offer, but not forever', async () => {
    setUndoWindow(BRIEF);
    // Far longer than the wait below, which runs over on a busy machine.
    jest.replaceProperty(waits, 'UNDO_WINDOW_EXTENDED_MS', BRIEF * 50);
    SessionDelete.holdSessionDelete(FRIDAY, friday);
    SessionDelete.extendUndoWindow();
    await settle(BRIEF * 3);
    expect(deletesSent()).toEqual([]);

    // The pointer was left on it.
    await waitFor(() => deletesSent().length > 0);
    expect(deletesSent()).toEqual([FRIDAY]);
  });

  it('goes back to the usual time when the user leaves the offer', async () => {
    setUndoWindow(BRIEF);
    SessionDelete.holdSessionDelete(FRIDAY, friday);
    SessionDelete.extendUndoWindow();
    SessionDelete.startUndoWindow();
    await waitFor(() => deletesSent().length > 0);
    expect(deletesSent()).toEqual([FRIDAY]);
  });

  it('gives a screen reader user longer', async () => {
    jest
      .spyOn(AccessibilityInfo, 'isScreenReaderEnabled')
      .mockResolvedValue(true);
    setUndoWindow(BRIEF);
    SessionDelete.holdSessionDelete(FRIDAY, friday);
    await settle(BRIEF * 3);

    expect(deletesSent()).toEqual([]);
    expect(await heldRecord()).toBeDefined();
  });
});

describe('reads', () => {
  it('a read answered during the wait does not bring the session back', async () => {
    const screen = watchScreen();
    let answerRead: (response: unknown) => void = () => {};
    mockXhr.mockImplementation((command: string) =>
      command === READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS
        ? new Promise(resolve => {
            answerRead = resolve;
          })
        : Promise.resolve(ok()),
    );
    const read = DS.openFriendDrinkingSessions(ME, 0);
    await settle();

    SessionDelete.holdSessionDelete(FRIDAY, friday);
    await settle();
    screen.clear();
    answerRead(staleHistory);
    await act(async () => {
      await read;
    });
    await settle();
    expect(screen.history()).toEqual([SUNDAY]);

    // The same for the moment the delete is sent.
    SessionDelete.sendHeldSessionDelete();
    await waitFor(() => deletesSent().length > 0);
    await settle();
    expect(screen.history()).toEqual([SUNDAY]);
    expect(await storedIds()).toEqual([SUNDAY]);
    screen.unmount();
  });

  it('a read answered while the delete is on its way does not either', async () => {
    const screen = watchScreen();
    const answers: Record<string, (response: unknown) => void> = {};
    mockXhr.mockImplementation(
      (command: string) =>
        new Promise(resolve => {
          answers[command] = resolve;
        }),
    );
    SessionDelete.holdSessionDelete(FRIDAY, friday);
    const read = DS.openFriendDrinkingSessions(ME, 0);
    await settle();
    SessionDelete.sendHeldSessionDelete();
    await waitFor(() => deletesSent().length > 0);
    screen.clear();

    answers[READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS](staleHistory);
    await act(async () => {
      await read;
    });
    await settle();
    expect(screen.history()).toEqual([SUNDAY]);

    answers[WRITE_COMMANDS.DELETE_SESSION](ok());
    await waitFor(() => PersistedRequests.getAll().length === 0);
    expect(await storedIds()).toEqual([SUNDAY]);
    screen.unmount();
  });
});

describe('offline', () => {
  it('queues the delete when the time is up and sends it once back online', async () => {
    await setNetwork(true);
    const screen = watchScreen();
    setUndoWindow(BRIEF);
    SessionDelete.holdSessionDelete(FRIDAY, friday);
    await waitFor(() => PersistedRequests.getAll().length > 0);
    await settle();

    expect(deletesSent()).toEqual([]);
    expect(screen.shown()).toBe(SUNDAY);
    expect(await heldRecord()).toBeUndefined();

    await setNetwork(false);
    await waitFor(() => PersistedRequests.getAll().length === 0);
    expect(deletesSent()).toEqual([FRIDAY]);
    expect(await storedIds()).toEqual([SUNDAY]);
    screen.unmount();
  });

  it('undo works offline and queues nothing', async () => {
    await setNetwork(true);
    SessionDelete.holdSessionDelete(FRIDAY, friday);
    await settle();
    SessionDelete.undoSessionDelete();
    await settle();

    expect(PersistedRequests.getAll()).toEqual([]);
    expect(await storedIds()).toEqual([FRIDAY, SUNDAY]);
  });
});

describe('the app closed during the wait', () => {
  it('stays hidden, and the next launch sends the delete', async () => {
    const screen = watchScreen();
    SessionDelete.holdSessionDelete(FRIDAY, friday);
    await settle();
    const nextRun = restartApp();
    await settle();
    expect(deletesSent()).toEqual([]);
    expect(screen.shown()).toBe(SUNDAY);

    const leftover = await heldRecord();
    if (!leftover) {
      throw new Error('The record did not outlive the app');
    }
    // Not this run's, so the undo bar stays away.
    expect(nextRun.isHeldByThisRun(leftover)).toBe(false);
    nextRun.sendLeftoverSessionDelete(leftover);
    await waitFor(() => deletesSent().length > 0);
    await settle();

    expect(deletesSent()).toEqual([FRIDAY]);
    expect(await storedIds()).toEqual([SUNDAY]);
    expect(await heldRecord()).toBeUndefined();
    expect(screen.shown()).toBe(SUNDAY);
    screen.unmount();
  });

  it('never sends a delete left over by another account', async () => {
    SessionDelete.holdSessionDelete(FRIDAY, friday);
    await settle();
    const nextRun = restartApp();
    const leftover = await heldRecord();
    mockAuth.currentUser = {uid: 'uid-someone-else'};

    if (leftover) {
      nextRun.sendLeftoverSessionDelete(leftover);
    }
    await settle();

    expect(deletesSent()).toEqual([]);
    expect(await heldRecord()).toBeUndefined();
  });
});

describe('HeldSessionDeleteSync', () => {
  function mockAppState() {
    const listeners: Array<(state: AppStateStatus) => void> = [];
    jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((_type, listener) => {
        listeners.push(listener);
        return {remove: jest.fn()};
      });
    return (state: AppStateStatus) =>
      listeners.forEach(listener => listener(state));
  }

  it('sends what an earlier run left, at launch only', async () => {
    const leftover: HeldSessionDelete = {
      userID: ME,
      sessionId: FRIDAY,
      sessionName: 'Friday',
      runID: 'an-earlier-run',
    };
    await Onyx.set(ONYXKEYS.HELD_SESSION_DELETE, leftover);
    const {unmount} = render(<HeldSessionDeleteSync />);
    await waitFor(() => deletesSent().length > 0);
    expect(deletesSent()).toEqual([FRIDAY]);

    // Another browser tab is holding one now, and is offering the undo.
    await act(async () => {
      await Onyx.set(ONYXKEYS.HELD_SESSION_DELETE, {
        ...leftover,
        sessionId: SUNDAY,
        runID: 'another-tab',
      });
    });
    await settle();
    expect(deletesSent()).toEqual([FRIDAY]);
    unmount();
  });

  it('sends the delete when the app goes to the background', async () => {
    const changeAppState = mockAppState();
    const {unmount} = render(<HeldSessionDeleteSync />);
    SessionDelete.holdSessionDelete(FRIDAY, friday);
    await settle();

    changeAppState('inactive');
    await settle();
    expect(deletesSent()).toEqual([]);

    changeAppState('background');
    await waitFor(() => deletesSent().length > 0);
    expect(deletesSent()).toEqual([FRIDAY]);
    unmount();
  });

  it('keeps the offer when another browser tab comes to the front', async () => {
    mockPlatform = CONST.PLATFORM.WEB;
    const changeAppState = mockAppState();
    const {unmount} = render(<HeldSessionDeleteSync />);
    SessionDelete.holdSessionDelete(FRIDAY, friday);
    await settle();

    changeAppState('background');
    await settle();
    expect(deletesSent()).toEqual([]);
    expect(await heldRecord()).toBeDefined();
    unmount();
  });

  it('still sends the delete when the screens go away, signed in', async () => {
    setUndoWindow(BRIEF);
    const {unmount} = render(<HeldSessionDeleteSync />);
    SessionDelete.holdSessionDelete(FRIDAY, friday);
    unmount();

    await waitFor(() => deletesSent().length > 0);
    expect(deletesSent()).toEqual([FRIDAY]);
  });
});

describe('signing out', () => {
  it('sends the delete and waits for it to arrive', async () => {
    let answerDelete: (response: unknown) => void = () => {};
    mockXhr.mockImplementation(
      () =>
        new Promise(resolve => {
          answerDelete = resolve;
        }),
    );
    SessionDelete.holdSessionDelete(FRIDAY, friday);

    let isDone = false;
    const wait = SessionDelete.sendHeldSessionDeleteBeforeSignOut().then(() => {
      isDone = true;
    });
    await waitFor(() => deletesSent().length > 0);
    expect(isDone).toBe(false);

    answerDelete(ok());
    await act(async () => {
      await wait;
    });
    expect(deletesSent()).toEqual([FRIDAY]);
  });

  it('is not held up by a server that does not answer', async () => {
    jest.replaceProperty(waits, 'UNDO_SIGN_OUT_WAIT_MS', BRIEF);
    mockXhr.mockImplementation(() => new Promise(() => {}));
    SessionDelete.holdSessionDelete(FRIDAY, friday);

    await act(async () => {
      await SessionDelete.sendHeldSessionDeleteBeforeSignOut();
    });

    expect(deletesSent()).toEqual([FRIDAY]);
  });

  it('does not wait when nothing is being held', async () => {
    await SessionDelete.sendHeldSessionDeleteBeforeSignOut();
    expect(mockXhr).not.toHaveBeenCalled();
  });
});
