/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what the device holds */

/**
 * A read answered while a session write is still pending must not undo the
 * write (Kiroku#1918, the class behind #1917).
 *
 * A read's answer is merged as soon as it arrives. `API.read` waits only for
 * the writes queued before it, `makeRequestWithSideEffects` waits for none,
 * and while the app thinks it is offline the queue holds writes no read waits
 * for. Each case here sends a read, makes a session write while the read is
 * out, then answers the read with the server's copy from before the write.
 *
 * Runs on the real pipeline (action -> API -> SequentialQueue -> middleware ->
 * OnyxUpdates -> Onyx) with only the HTTP layer stubbed.
 */
import Onyx from 'react-native-onyx';
import type {OnyxKey, OnyxUpdate} from 'react-native-onyx';
import {READ_COMMANDS, WRITE_COMMANDS} from '@libs/API/types';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import * as DS from '@userActions/DrinkingSession';
import * as PersistedRequests from '@userActions/PersistedRequests';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession, UserDrinkingSessionsList} from '@src/types/onyx';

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

let mockFlags: Record<string, boolean> = {};
jest.mock('@libs/FeatureFlags', () => ({
  isEnabled: (flag: string) => !!mockFlags[flag],
}));

const ME = 'uid-me';
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: 'uid-me'}}),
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

const SESSION_ID = '-Nsession1';
const START = 1_700_000_000_000;

type Answer = (response: unknown) => void;

async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise<void>(resolve => {
      setTimeout(resolve, 0);
    });
  }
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
    await new Promise<void>(resolve => {
      setTimeout(resolve, 10);
    });
  }
}

function readOnce<T>(key: OnyxKey): Promise<T | undefined> {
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

async function cachedSession(): Promise<DrinkingSession | undefined> {
  await settle();
  const cached = await readOnce<UserDrinkingSessionsList>(
    ONYXKEYS.CACHED_DRINKING_SESSIONS,
  );
  return cached?.[ME]?.[SESSION_ID];
}

async function setNetwork(isOffline: boolean): Promise<void> {
  await Onyx.merge(ONYXKEYS.NETWORK, {isOffline});
  await settle();
}

function ok(onyxData: OnyxUpdate[] = []) {
  return {jsonCode: 200, onyxData};
}

/** A live session the server still holds as ongoing. */
function liveSession(
  overrides: Partial<DrinkingSession> = {},
): DrinkingSession {
  return {
    id: SESSION_ID,
    start_time: START,
    end_time: START,
    blackout: false,
    note: '',
    timezone: 'Europe/Prague',
    type: CONST.SESSION.TYPES.LIVE,
    ongoing: true,
    drinks: {[START]: {beer: 3}},
    ...overrides,
  };
}

/** The same session in schema 2, the shape the op path writes. */
function liveSessionV2(overrides: Partial<DrinkingSession> = {}) {
  return liveSession({
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    name: 'Friday evening',
    visibility: CONST.SESSION.VISIBILITY.FRIENDS,
    drinks: undefined,
    ...overrides,
  });
}

/** What the server answers for the user's history, as of before the write. */
function staleHistory(session: DrinkingSession): unknown {
  return ok([
    {
      onyxMethod: Onyx.METHOD.MERGE,
      key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
      value: {[ME]: {[SESSION_ID]: session}},
    },
  ]);
}

/**
 * Hold every request for `command` until the test answers it; everything else
 * is answered at once. Returns the answer functions, in send order.
 */
function holdRequests(...commands: string[]): Answer[] {
  const held: Answer[] = [];
  mockXhr.mockImplementation((command: string) => {
    if (!commands.includes(command)) {
      return Promise.resolve(ok());
    }
    return new Promise(resolve => {
      held.push(resolve);
    });
  });
  return held;
}

function sent(command: string): number {
  return mockXhr.mock.calls.filter(([sentCommand]) => sentCommand === command)
    .length;
}

async function seedLiveSession(session: DrinkingSession): Promise<void> {
  DSUtils.setLocalSessionCache(ONYXKEYS.ONGOING_SESSION_DATA, session);
  await Onyx.multiSet({
    [ONYXKEYS.ONGOING_SESSION_DATA]: session,
    [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {[ME]: {[SESSION_ID]: session}},
  });
  await settle();
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  mockFlags = {};
  mockXhr.mockReset();
  mockXhr.mockImplementation(() => Promise.resolve(ok()));
  SequentialQueue.resetQueue();
  DSUtils.clearOngoingSessionCache();
  await Onyx.clear();
  await Onyx.multiSet({
    [ONYXKEYS.SESSION]: {authToken: 'tok'},
    [ONYXKEYS.CREDENTIALS]: {},
  });
  await settle();
});

describe('a session write made while a read is out survives its answer', () => {
  it('API.read: a finalize in flight is not undone by the history read', async () => {
    await seedLiveSession(liveSession());
    const held = holdRequests(
      READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS,
      WRITE_COMMANDS.UPDATE_SESSION,
    );

    // The cold-launch history read goes out (the queue is idle)...
    DS.readFullSessionHistory(ME);
    await waitFor(() => sent(READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS) > 0);
    const [answerRead] = held;

    // ...then the user ends the session, and the finalize is in flight.
    await DS.saveDrinkingSessionData(
      ME,
      liveSession({ongoing: false, end_time: START + 1000}),
      SESSION_ID,
      ONYXKEYS.ONGOING_SESSION_DATA,
      true,
    );
    await waitFor(() => sent(WRITE_COMMANDS.UPDATE_SESSION) > 0);
    const answerWrite = held.at(1);

    // The read answers with the session as the server held it when the read
    // was sent: still ongoing.
    answerRead?.(staleHistory(liveSession()));
    expect(await cachedSession()).toMatchObject({
      ongoing: false,
      end_time: START + 1000,
    });

    // Home reconciles the live buffer with the cache: nothing to resume.
    const cached = await readOnce<UserDrinkingSessionsList>(
      ONYXKEYS.CACHED_DRINKING_SESSIONS,
    );
    await DS.syncLocalLiveSessionData(cached?.[ME]);
    expect(await readOnce(ONYXKEYS.ONGOING_SESSION_DATA)).toBeUndefined();

    answerWrite?.(ok());
    await waitFor(() => PersistedRequests.getAll().length === 0);
    expect(await cachedSession()).toMatchObject({ongoing: false});
  });

  it('makeRequestWithSideEffects: a delete queued while offline is not undone by a window read', async () => {
    await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
      [ME]: {[SESSION_ID]: liveSession({ongoing: false})},
    });
    const held = holdRequests(READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS);

    // The calendar widens its window; the read goes out at once.
    const read = DS.openFriendDrinkingSessions(ME, 0);
    await waitFor(() => sent(READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS) > 0);

    // The app (wrongly) thinks it is offline, so the delete stays queued.
    await setNetwork(true);
    await DS.removeDrinkingSessionData(
      ME,
      SESSION_ID,
      ONYXKEYS.EDIT_SESSION_DATA,
    );
    await settle();
    expect(sent(WRITE_COMMANDS.DELETE_SESSION)).toBe(0);
    expect(await cachedSession()).toBeUndefined();

    held.at(0)?.(staleHistory(liveSession({ongoing: false})));
    await read;
    expect(await cachedSession()).toBeUndefined();

    // Back online: the delete goes out and the session stays gone.
    await setNetwork(false);
    await waitFor(() => PersistedRequests.getAll().length === 0);
    expect(sent(WRITE_COMMANDS.DELETE_SESSION)).toBe(1);
    expect(await cachedSession()).toBeUndefined();
  });

  it('SESSION_OPS: a finalize sent as ops is not undone by a read', async () => {
    mockFlags = {SESSION_OPS: true, SESSIONS_V2_SCHEMA: true};
    await seedLiveSession(liveSessionV2());
    const held = holdRequests(
      READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS,
      WRITE_COMMANDS.SESSION_OP,
    );

    const read = DS.openFriendDrinkingSessions(ME, 0);
    await waitFor(() => sent(READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS) > 0);

    await DS.saveDrinkingSessionData(
      ME,
      liveSessionV2({ongoing: false, end_time: START + 1000, note: 'done'}),
      SESSION_ID,
      ONYXKEYS.ONGOING_SESSION_DATA,
      true,
    );
    await waitFor(() => sent(WRITE_COMMANDS.SESSION_OP) > 0);

    held.at(0)?.(staleHistory(liveSessionV2()));
    await read;
    expect(await cachedSession()).toMatchObject({
      ongoing: false,
      end_time: START + 1000,
      note: 'done',
    });

    // Answer the ops one by one until the queue is empty.
    for (let index = 1; PersistedRequests.getLength() > 0; index++) {
      // eslint-disable-next-line no-await-in-loop
      await waitFor(() => held.length > index);
      held.at(index)?.(ok());
      // eslint-disable-next-line no-await-in-loop
      await settle();
    }
    expect(await cachedSession()).toMatchObject({ongoing: false});
  });

  it('SESSION_OPS: a refused op stays rolled back when a read lands while a later op of the save is out', async () => {
    mockFlags = {SESSION_OPS: true, SESSIONS_V2_SCHEMA: true};
    await seedLiveSession(liveSessionV2());
    const heldReads: Answer[] = [];
    const heldOps: Array<{
      type: unknown;
      resolve: Answer;
      reject: (error: unknown) => void;
    }> = [];
    mockXhr.mockImplementation(
      (command: string, data: Record<string, unknown>) => {
        if (command === READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS) {
          return new Promise(resolve => {
            heldReads.push(resolve);
          });
        }
        if (command === WRITE_COMMANDS.SESSION_OP) {
          return new Promise((resolve, reject) => {
            heldOps.push({type: data.type, resolve, reject});
          });
        }
        return Promise.resolve(ok());
      },
    );

    const read = DS.openFriendDrinkingSessions(ME, 0);
    await waitFor(() => heldReads.length > 0);

    // One save, sent as several ops: the note change among them, the end last.
    await DS.saveDrinkingSessionData(
      ME,
      liveSessionV2({ongoing: false, end_time: START + 1000, note: 'done'}),
      SESSION_ID,
      ONYXKEYS.ONGOING_SESSION_DATA,
      true,
    );

    // Answer the ops in order: the server refuses the note (460), accepts the
    // rest, and the end is left out.
    for (let index = 0; ; index++) {
      // eslint-disable-next-line no-await-in-loop
      await waitFor(() => heldOps.length > index);
      const op = heldOps[index];
      if (op.type === CONST.SESSION_OP.TYPE.END) {
        break;
      }
      if (op.type === CONST.SESSION_OP.TYPE.SET_NOTE) {
        op.reject(
          Object.assign(new Error('Permission denied'), {
            status: String(CONST.HTTP_STATUS.PERMISSION_DENIED),
          }),
        );
      } else {
        op.resolve(ok());
      }
      // eslint-disable-next-line no-await-in-loop
      await settle();
    }
    expect(heldOps.map(op => op.type)).toContain(
      CONST.SESSION_OP.TYPE.SET_NOTE,
    );
    expect(await cachedSession()).toMatchObject({note: '', ongoing: false});

    // The read answers while the end is still out. Its rebase puts the end
    // back, and nothing else: the refused note stays rolled back.
    heldReads.at(0)?.(staleHistory(liveSessionV2()));
    await read;
    expect(await cachedSession()).toMatchObject({
      note: '',
      ongoing: false,
      end_time: START + 1000,
    });

    heldOps.at(-1)?.resolve(ok());
    await waitFor(() => PersistedRequests.getLength() === 0);
    expect(await cachedSession()).toMatchObject({note: '', ongoing: false});
  });

  it('leaves a read alone once nothing is pending', async () => {
    await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
      [ME]: {[SESSION_ID]: liveSession({ongoing: false})},
    });
    mockXhr.mockImplementation((command: string) =>
      Promise.resolve(
        command === READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS
          ? staleHistory(liveSession({note: 'from another device'}))
          : ok(),
      ),
    );

    await DS.openFriendDrinkingSessions(ME, 0);

    // The server's copy is the truth here: it was re-opened elsewhere.
    expect(await cachedSession()).toMatchObject({
      ongoing: true,
      note: 'from another device',
    });
  });
});
