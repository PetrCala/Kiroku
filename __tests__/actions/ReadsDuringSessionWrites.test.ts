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
import cloneDeep from 'lodash/cloneDeep';
import has from 'lodash/has';
import set from 'lodash/set';
import Onyx from 'react-native-onyx';
import type {OnyxKey, OnyxUpdate} from 'react-native-onyx';
import StorageMock from 'react-native-onyx/dist/storage/__mocks__';
import {READ_COMMANDS, WRITE_COMMANDS} from '@libs/API/types';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import * as DS from '@userActions/DrinkingSession';
import * as PersistedRequests from '@userActions/PersistedRequests';
import {deleteSessionPhoto} from '@userActions/SessionPhoto';
import {addSessionPhotos} from '@userActions/SessionPhotoUpload';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  SessionPhoto,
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

jest.mock('@libs/SessionPhotoPicker', () => ({
  preparePhoto: (photo: {uri: string}) =>
    Promise.resolve({uri: photo.uri, width: 1080, height: 720}),
  releasePhoto: jest.fn(),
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

/** One merge into the user's cached sessions. */
function sessionsMerge(
  sessions: Record<string, DrinkingSession | null> | null,
): OnyxUpdate {
  return {
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
    value: {[ME]: sessions},
  };
}

/** What a full snapshot answers: the user's whole map, replaced. */
function fullSnapshot(sessions: Record<string, DrinkingSession>): OnyxUpdate[] {
  return [sessionsMerge(null), sessionsMerge(sessions)];
}

/** What SQLite's `JSON_PATCH` makes of `target`: a `null` removes. */
function jsonPatch(target: unknown, patch: unknown): unknown {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    return patch;
  }
  const result: Record<string, unknown> =
    target && typeof target === 'object' && !Array.isArray(target)
      ? {...target}
      : {};
  Object.entries(patch).forEach(([key, value]) => {
    if (value === null) {
      delete result[key];
    } else {
      result[key] = jsonPatch(result[key], value);
    }
  });
  return result;
}

/**
 * What iOS and Android have in storage after the merges Onyx has sent there
 * since the last `mockClear`, on top of `before`. The storage mock merges the
 * way the cache does, so it can't show where the two part.
 *
 * Mirrors `SQLiteProvider.multiMerge`: the whole change goes in as one
 * `JSON_PATCH`, then each object that followed a `null` as a `JSON_REPLACE`,
 * which does nothing for a path that isn't there.
 */
function storedOnNative(key: OnyxKey, before: unknown): unknown {
  return jest
    .mocked(StorageMock.mergeItem)
    .mock.calls.filter(([mergedKey]) => mergedKey === key)
    .reduce<unknown>((stored, [, change, replaceNullPatches]) => {
      const patched = jsonPatch(
        stored,
        JSON.parse(
          JSON.stringify(change, (field: string, value: unknown) =>
            field.startsWith('ONYX_INTERNALS__') ? undefined : value,
          ),
        ),
      ) as Record<string, unknown>;
      replaceNullPatches?.forEach(([path, value]) => {
        if (has(patched, path)) {
          set(patched, path, JSON.parse(JSON.stringify(value)));
        }
      });
      return patched;
    }, before);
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
  // A request the last test left unanswered would still count as in flight.
  await PersistedRequests.clear();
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

  describe.each([
    {
      field: 'name',
      before: {name: 'Before'},
      after: {name: 'After'},
      change: (session?: DrinkingSession) =>
        DS.updateSessionName(SESSION_ID, session, 'After'),
    },
    {
      field: 'visibility',
      before: {visibility: CONST.SESSION.VISIBILITY.FRIENDS},
      after: {visibility: CONST.SESSION.VISIBILITY.PRIVATE},
      change: (session?: DrinkingSession) =>
        DS.updateSessionVisibility(
          SESSION_ID,
          session,
          CONST.SESSION.VISIBILITY.PRIVATE,
        ),
    },
  ])('a new $field for a saved session', ({before, after, change}) => {
    const ended = {ongoing: false, end_time: START + 1000};

    it('is not undone by a read', async () => {
      const session = liveSession({...ended, ...before});
      await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
        [ME]: {[SESSION_ID]: session},
      });
      const held = holdRequests(
        READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS,
        WRITE_COMMANDS.UPDATE_SESSION,
      );
      const read = DS.openFriendDrinkingSessions(ME, 0);
      await waitFor(() => held.length === 1);

      change(await cachedSession());
      await waitFor(() => held.length === 2);
      expect(await cachedSession()).toMatchObject(after);

      held.at(0)?.(staleHistory(session));
      await read;
      expect(await cachedSession()).toMatchObject(after);

      held.at(1)?.(ok());
      await waitFor(() => PersistedRequests.getLength() === 0);
    });

    it('is not undone by the save still pending before it, once a read lands', async () => {
      await seedLiveSession(liveSession(before));
      const held = holdRequests(
        READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS,
        WRITE_COMMANDS.UPDATE_SESSION,
      );
      const read = DS.openFriendDrinkingSessions(ME, 0);
      await waitFor(() => held.length === 1);

      // The user ends the session, then changes it from its summary while the
      // save is out.
      await DS.saveDrinkingSessionData(
        ME,
        liveSession({...ended, ...before}),
        SESSION_ID,
        ONYXKEYS.ONGOING_SESSION_DATA,
        true,
      );
      await waitFor(() => held.length === 2);
      change(await cachedSession());
      expect(await cachedSession()).toMatchObject({...ended, ...after});

      held.at(0)?.(staleHistory(liveSession(before)));
      await read;
      expect(await cachedSession()).toMatchObject({...ended, ...after});

      held.at(1)?.(ok());
      await waitFor(() => held.length === 3);
      held.at(2)?.(ok());
      await waitFor(() => PersistedRequests.getLength() === 0);
    });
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

describe('a session write that is pending when a full snapshot lands', () => {
  const OTHER_ID = '-Nother';
  const other = liveSession({id: OTHER_ID, ongoing: false});
  const ended = {ongoing: false, end_time: START + 1000};

  /**
   * Send a read, make the write while it is out, then answer the read.
   * Returns the user's sessions as the app sees them and as a phone stores
   * them, and the requests still held.
   */
  async function answerWhilePending(
    write: () => unknown,
    onyxData: OnyxUpdate[],
  ) {
    const key = ONYXKEYS.CACHED_DRINKING_SESSIONS;
    const held = holdRequests(
      READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS,
      WRITE_COMMANDS.UPDATE_SESSION,
      WRITE_COMMANDS.SESSION_OP,
      WRITE_COMMANDS.DELETE_SESSION,
    );
    const read = DS.openFriendDrinkingSessions(ME, 0);
    await waitFor(() => held.length === 1);
    await write();
    await waitFor(() => held.length === 2);
    await settle();

    const before = cloneDeep(StorageMock.getMockStore()[key]);
    jest.mocked(StorageMock.mergeItem).mockClear();
    held.at(0)?.(ok(onyxData));
    await read;
    await settle();
    const cached = await readOnce<UserDrinkingSessionsList>(key);
    const stored = storedOnNative(key, before) as UserDrinkingSessionsList;
    return {cached: cached?.[ME], stored: stored[ME], held};
  }

  function endSession(session: DrinkingSession) {
    return DS.saveDrinkingSessionData(
      ME,
      {...session, ...ended},
      SESSION_ID,
      ONYXKEYS.ONGOING_SESSION_DATA,
      true,
    );
  }

  it('a save is kept in storage too when the snapshot leaves the session out', async () => {
    await seedLiveSession(liveSession());
    const {cached, stored} = await answerWhilePending(
      () => endSession(liveSession()),
      fullSnapshot({[OTHER_ID]: other}),
    );

    expect(cached?.[SESSION_ID]).toMatchObject(ended);
    expect(Object.keys(cached ?? {}).sort()).toEqual([OTHER_ID, SESSION_ID]);
    expect(stored).toEqual(cached);
  });

  it('a save leaves no field of Onyx behind, on the device or in the next save', async () => {
    await seedLiveSession(liveSession());
    const {cached, stored, held} = await answerWhilePending(
      () => endSession(liveSession()),
      fullSnapshot({[SESSION_ID]: liveSession(), [OTHER_ID]: other}),
    );

    expect(cached?.[SESSION_ID]).toMatchObject(ended);
    expect(JSON.stringify(cached)).not.toContain('ONYX_INTERNALS__');
    expect(stored).toEqual(cached);

    // The next whole save is built from the cached session.
    DS.updateSessionName(SESSION_ID, cached?.[SESSION_ID], 'After');
    held.at(1)?.(ok());
    await waitFor(() => held.length === 3);
    const [, data] = mockXhr.mock.calls.at(-1) as [
      string,
      {session?: DrinkingSession},
    ];
    expect(data.session).toMatchObject({...ended, name: 'After'});
    expect(JSON.stringify(data.session)).not.toContain('ONYX_INTERNALS__');
  });

  it('a delete is kept in storage too', async () => {
    const session = liveSession({ongoing: false});
    await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
      [ME]: {[SESSION_ID]: session, [OTHER_ID]: other},
    });
    const {cached, stored} = await answerWhilePending(
      () =>
        DS.removeDrinkingSessionData(
          ME,
          SESSION_ID,
          ONYXKEYS.EDIT_SESSION_DATA,
        ),
      // The new note makes it differ from the cache, or nothing is stored.
      fullSnapshot({
        [SESSION_ID]: session,
        [OTHER_ID]: {...other, note: 'new'},
      }),
    );

    expect(cached).toEqual({[OTHER_ID]: {...other, note: 'new'}});
    expect(stored).toEqual(cached);
  });

  describe('SESSION_OPS', () => {
    beforeEach(() => {
      mockFlags = {SESSION_OPS: true, SESSIONS_V2_SCHEMA: true};
    });

    it('ops are kept in storage too', async () => {
      await seedLiveSession(liveSessionV2());
      const {cached, stored} = await answerWhilePending(
        () => endSession(liveSessionV2({note: 'done'})),
        fullSnapshot({[SESSION_ID]: liveSessionV2(), [OTHER_ID]: other}),
      );

      expect(cached?.[SESSION_ID]).toMatchObject({...ended, note: 'done'});
      expect(stored).toEqual(cached);
    });

    it('ops are kept in storage too when older sessions stay in place', async () => {
      await seedLiveSession(liveSessionV2());
      const {cached, stored} = await answerWhilePending(
        () => endSession(liveSessionV2({note: 'done'})),
        // `SessionHistory` turns the user's `null` into one per session then.
        // Only app open is answered that way so far, once nothing is pending.
        [
          sessionsMerge({[SESSION_ID]: null}),
          sessionsMerge({[SESSION_ID]: liveSessionV2(), [OTHER_ID]: other}),
        ],
      );

      expect(cached?.[SESSION_ID]).toMatchObject({...ended, note: 'done'});
      expect(stored).toEqual(cached);
    });

    it('ops for a session the snapshot leaves out keep the whole session', async () => {
      const session = liveSessionV2({drinks: {[START]: {beer: 3}}});
      await seedLiveSession(session);
      const {cached, stored} = await answerWhilePending(
        () => endSession({...session, note: 'done'}),
        fullSnapshot({[OTHER_ID]: other}),
      );

      expect(cached).toEqual({
        [OTHER_ID]: other,
        [SESSION_ID]: {...session, ...ended, note: 'done'},
      });
      expect(stored).toEqual(cached);
    });

    it.each([
      {
        answer: 'a full snapshot',
        getOnyxData: (session: DrinkingSession) =>
          fullSnapshot({[SESSION_ID]: session, [OTHER_ID]: other}),
      },
      {
        answer: 'a history read',
        getOnyxData: (session: DrinkingSession) => [
          sessionsMerge({[SESSION_ID]: session, [OTHER_ID]: other}),
        ],
      },
    ])(
      'an op queued behind a whole save survives $answer',
      async ({getOnyxData}) => {
        const session = liveSessionV2({ongoing: false});
        await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
          [ME]: {[SESSION_ID]: session},
        });
        const save = (changes: Partial<DrinkingSession>) =>
          DS.saveDrinkingSessionData(
            ME,
            {...session, ...changes},
            SESSION_ID,
            ONYXKEYS.EDIT_SESSION_DATA,
          );
        const {cached, stored} = await answerWhilePending(async () => {
          mockFlags = {};
          await save({note: 'saved whole'});
          await settle();
          mockFlags = {SESSION_OPS: true, SESSIONS_V2_SCHEMA: true};
          await save({note: 'saved whole', blackout: true});
        }, getOnyxData(session));

        expect(cached?.[SESSION_ID]).toMatchObject({
          note: 'saved whole',
          blackout: true,
        });
        expect(stored).toEqual(cached);
      },
    );
  });
});

describe('photos that change while a save of their session is pending', () => {
  const realFetch = global.fetch;
  const realXMLHttpRequest = global.XMLHttpRequest;

  /** The bucket, which takes every upload at once. */
  class BucketRequest {
    status = 200;

    upload = {};

    onload?: () => void;

    open = jest.fn();

    setRequestHeader = jest.fn();

    send() {
      this.onload?.();
    }
  }

  beforeEach(() => {
    global.fetch = jest.fn(() =>
      Promise.resolve({blob: () => Promise.resolve({})}),
    ) as unknown as typeof fetch;
    global.XMLHttpRequest = BucketRequest as unknown as typeof XMLHttpRequest;
  });

  afterEach(async () => {
    await setNetwork(false);
    global.fetch = realFetch;
    global.XMLHttpRequest = realXMLHttpRequest;
  });

  function photo(id: string): SessionPhoto {
    return {
      path: `session-photos/${ME}/${SESSION_ID}/${id}.jpg`,
      w: 1080,
      h: 720,
      added_at: START,
      added_by: ME,
    };
  }

  /** What finalize answers: the one photo it stored, as a merge. */
  function stored(id: string): unknown {
    return ok([
      {
        onyxMethod: Onyx.METHOD.MERGE,
        key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
        value: {[ME]: {[SESSION_ID]: {photos: {[id]: photo(id)}}}},
      },
    ]);
  }

  /**
   * Hold the saves, the photo finalizes and the history reads until the test
   * answers them. Everything else, the upload url included, is answered at once.
   */
  function holdRequestsAroundPhotos() {
    const saves: Answer[] = [];
    const finalizes: Answer[] = [];
    const reads: Answer[] = [];
    mockXhr.mockImplementation((command: string) => {
      if (command === WRITE_COMMANDS.UPDATE_SESSION) {
        return new Promise(resolve => {
          saves.push(resolve);
        });
      }
      if (command === WRITE_COMMANDS.FINALIZE_IMAGE) {
        return new Promise(resolve => {
          finalizes.push(resolve);
        });
      }
      if (command === READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS) {
        return new Promise(resolve => {
          reads.push(resolve);
        });
      }
      if (command === READ_COMMANDS.GET_IMAGE_UPLOAD_URL) {
        return Promise.resolve({
          ...ok(),
          uploadUrl: 'https://bucket.test/put',
          objectPath: 'path',
        });
      }
      return Promise.resolve(ok());
    });
    return {saves, finalizes, reads};
  }

  function sentSessions(): Array<DrinkingSession | undefined> {
    return mockXhr.mock.calls
      .filter(([command]) => command === WRITE_COMMANDS.UPDATE_SESSION)
      .map(([, data]) => (data as {session?: DrinkingSession}).session);
  }

  function endSession() {
    return DS.saveDrinkingSessionData(
      ME,
      liveSession({ongoing: false, end_time: START + 1000}),
      SESSION_ID,
      ONYXKEYS.ONGOING_SESSION_DATA,
      true,
    );
  }

  it('keeps a photo stored meanwhile, and sends it with the write that follows', async () => {
    await seedLiveSession(liveSession());
    const {saves, finalizes} = holdRequestsAroundPhotos();

    // The user ends the session. The save is out, built without the photo.
    await endSession();
    await waitFor(() => saves.length === 1);
    expect(sentSessions().at(0)?.photos).toBeUndefined();

    // A photo added from the summary is stored before the save is answered.
    addSessionPhotos(SESSION_ID, [{uri: 'file:///new.jpg'}]);
    await waitFor(() => finalizes.length === 1);
    finalizes.at(0)?.(stored('new'));

    expect(await cachedSession()).toMatchObject({
      ongoing: false,
      photos: {new: photo('new')},
    });

    // The save replaces the stored session without the photo, so the write
    // queued behind it has to carry the photo back.
    saves.at(0)?.(ok());
    await waitFor(() => saves.length === 2);
    expect(sentSessions().at(1)?.photos).toEqual({new: photo('new')});
    saves.at(1)?.(ok());
    await waitFor(() => PersistedRequests.getLength() === 0);
  });

  it('keeps both of two photos stored at the same moment', async () => {
    await seedLiveSession(liveSession());
    const {saves, finalizes} = holdRequestsAroundPhotos();
    await endSession();
    await waitFor(() => saves.length === 1);

    addSessionPhotos(SESSION_ID, [
      {uri: 'file:///a.jpg'},
      {uri: 'file:///b.jpg'},
    ]);
    await waitFor(() => finalizes.length === 2);
    finalizes.at(0)?.(stored('a'));
    finalizes.at(1)?.(stored('b'));

    expect((await cachedSession())?.photos).toEqual({
      a: photo('a'),
      b: photo('b'),
    });
  });

  it('puts the save back over a history read with the photos as they are now', async () => {
    const photos = {
      kept: photo('kept'),
      removedBefore: photo('removedBefore'),
      removedAfter: photo('removedAfter'),
    };
    await seedLiveSession(liveSession({photos}));
    const {saves, finalizes, reads} = holdRequestsAroundPhotos();
    const read = DS.openFriendDrinkingSessions(ME, 0);
    await waitFor(() => reads.length === 1);

    // One photo goes before the save, one after it, and a new one is stored.
    deleteSessionPhoto(SESSION_ID, 'removedBefore');
    await settle();
    await endSession();
    await waitFor(() => saves.length === 1);
    deleteSessionPhoto(SESSION_ID, 'removedAfter');
    addSessionPhotos(SESSION_ID, [{uri: 'file:///new.jpg'}]);
    await waitFor(() => finalizes.length === 1);
    finalizes.at(0)?.(stored('new'));
    await settle();

    // The server's copy is from before all of that.
    reads.at(0)?.(staleHistory(liveSession({photos})));
    await read;

    const cached = await cachedSession();
    expect(cached).toMatchObject({ongoing: false, end_time: START + 1000});
    expect(cached?.photos).toEqual({kept: photo('kept'), new: photo('new')});
  });

  it('puts the save back with its photos when a snapshot leaves the session out', async () => {
    await seedLiveSession(liveSession({photos: {kept: photo('kept')}}));
    const {saves, reads} = holdRequestsAroundPhotos();
    const read = DS.openFriendDrinkingSessions(ME, 0);
    await waitFor(() => reads.length === 1);
    await endSession();
    await waitFor(() => saves.length === 1);

    reads.at(0)?.(
      ok([
        {
          onyxMethod: Onyx.METHOD.MERGE,
          key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
          value: {[ME]: null},
        },
      ]),
    );
    await read;

    expect(await cachedSession()).toMatchObject({
      ongoing: false,
      photos: {kept: photo('kept')},
    });
  });

  it('does the same for a parked save that is sent again', async () => {
    const saved = liveSession({ongoing: false, end_time: START + 1000});
    await Onyx.multiSet({
      [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {
        [ME]: {[SESSION_ID]: {...saved, photos: {new: photo('new')}}},
      },
      [ONYXKEYS.UNSYNCED_SESSION_WRITES]: {
        [SESSION_ID]: {
          sessionId: SESSION_ID,
          userID: ME,
          // Parked in an earlier run, before the photos changed.
          session: {...saved, photos: {removed: photo('removed')}},
          sessionIsLive: false,
          enqueuedAt: START,
        },
      },
    });
    await settle();
    const {saves, reads} = holdRequestsAroundPhotos();
    const read = DS.openFriendDrinkingSessions(ME, 0);
    await waitFor(() => reads.length === 1);

    DS.resendUnsyncedSessionWrites();
    await waitFor(() => saves.length === 1);
    reads.at(0)?.(staleHistory(liveSession()));
    await read;

    const cached = await cachedSession();
    expect(cached).toMatchObject({ongoing: false});
    expect(cached?.photos).toEqual({new: photo('new')});
  });

  it('puts the save back when only the write that carries the photo is left', async () => {
    await seedLiveSession(liveSession());
    const {saves, finalizes, reads} = holdRequestsAroundPhotos();
    const read = DS.openFriendDrinkingSessions(ME, 0);
    await waitFor(() => reads.length === 1);
    await endSession();
    await waitFor(() => saves.length === 1);
    addSessionPhotos(SESSION_ID, [{uri: 'file:///new.jpg'}]);
    await waitFor(() => finalizes.length === 1);
    finalizes.at(0)?.(stored('new'));
    await settle();

    // The save is answered and out of the queue. The one behind it, with the
    // photo, is out when the read answers with the session still running.
    saves.at(0)?.(ok());
    await waitFor(() => saves.length === 2);
    reads.at(0)?.(staleHistory(liveSession()));
    await read;

    expect(await cachedSession()).toMatchObject({
      ongoing: false,
      end_time: START + 1000,
      photos: {new: photo('new')},
    });
    saves.at(1)?.(ok());
    await waitFor(() => PersistedRequests.getLength() === 0);
  });

  describe('a photo whose removal is still queued', () => {
    const photos = {kept: photo('kept'), removed: photo('removed')};
    const session = liveSession({ongoing: false, photos});

    /** Remove the photo while a read is out, then answer the read. */
    async function removePhotoThenAnswer(onyxData: OnyxUpdate[]) {
      await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
        [ME]: {[SESSION_ID]: session},
      });
      const {saves, reads} = holdRequestsAroundPhotos();
      const read = DS.openFriendDrinkingSessions(ME, 0);
      await waitFor(() => reads.length === 1);
      await setNetwork(true);
      deleteSessionPhoto(SESSION_ID, 'removed');
      expect((await cachedSession())?.photos).toEqual({kept: photo('kept')});

      jest.mocked(StorageMock.mergeItem).mockClear();
      reads.at(0)?.(ok(onyxData));
      await read;
      await settle();
      return {saves};
    }

    function mergeOf(value: unknown): OnyxUpdate {
      return {
        onyxMethod: Onyx.METHOD.MERGE,
        key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
        value,
      } as OnyxUpdate;
    }

    it('does not come back with a history read, nor go out with the next save', async () => {
      const {saves} = await removePhotoThenAnswer([
        mergeOf({[ME]: {[SESSION_ID]: session}}),
      ]);
      expect((await cachedSession())?.photos).toEqual({kept: photo('kept')});

      await DS.saveDrinkingSessionData(
        ME,
        {...session, note: 'edited'},
        SESSION_ID,
        ONYXKEYS.EDIT_SESSION_DATA,
      );
      await setNetwork(false);
      await waitFor(() => saves.length === 1);
      expect(sentSessions().at(0)?.photos).toEqual({kept: photo('kept')});
      saves.at(0)?.(ok());
      await waitFor(() => PersistedRequests.getLength() === 0);
    });

    it('does not come back with a replay of the update that added it', async () => {
      await removePhotoThenAnswer([
        mergeOf({
          [ME]: {[SESSION_ID]: {photos: {removed: photo('removed')}}},
        }),
      ]);
      expect((await cachedSession())?.photos).toEqual({kept: photo('kept')});
    });

    it('does not come back with a full snapshot, in memory or in storage', async () => {
      // The new note makes it differ from the cache, or nothing is stored.
      await removePhotoThenAnswer([
        mergeOf({[ME]: null}),
        mergeOf({[ME]: {[SESSION_ID]: {...session, note: 'new'}}}),
      ]);
      const cached = await cachedSession();
      expect(cached?.note).toBe('new');
      expect(cached?.photos).toEqual({kept: photo('kept')});

      // On native, Onyx stores what follows a `null` as it was in that one
      // update: a later merge in the same batch would reach memory only.
      const written = JSON.stringify(
        jest.mocked(StorageMock.mergeItem).mock.calls,
      );
      expect(written).toContain(photo('kept').path);
      expect(written).not.toContain(photo('removed').path);
    });

    it('leaves no trace of a session the snapshot no longer holds', async () => {
      await removePhotoThenAnswer([
        mergeOf({[ME]: null}),
        mergeOf({[ME]: {'-Nother': liveSession({ongoing: false})}}),
      ]);
      expect(await cachedSession()).toBeUndefined();
    });
  });

  it('does not re-apply an older op on its own when only a photo changes', async () => {
    // Both write paths have a request queued: an edit went out as ops, then
    // the flag was turned off and the next edit was saved whole. Leaving out
    // the save alone would put the op's note back over the save's.
    const session = liveSessionV2({ongoing: false, end_time: START + 1000});
    await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
      [ME]: {[SESSION_ID]: session},
    });
    const {finalizes} = holdRequestsAroundPhotos();
    await setNetwork(true);
    mockFlags = {SESSION_OPS: true, SESSIONS_V2_SCHEMA: true};
    const save = (note: string) =>
      DS.saveDrinkingSessionData(
        ME,
        {...session, note},
        SESSION_ID,
        ONYXKEYS.EDIT_SESSION_DATA,
      );
    await save('first');
    await settle();
    mockFlags = {};
    await save('second');
    await settle();
    expect(PersistedRequests.getAll().map(({command}) => command)).toEqual([
      WRITE_COMMANDS.SESSION_OP,
      WRITE_COMMANDS.UPDATE_SESSION,
    ]);

    addSessionPhotos(SESSION_ID, [{uri: 'file:///new.jpg'}]);
    await waitFor(() => finalizes.length === 1);
    finalizes.at(0)?.(stored('new'));

    expect(await cachedSession()).toMatchObject({
      note: 'second',
      photos: {new: photo('new')},
    });
  });

  it('does not bring back a deleted session when its photo is stored', async () => {
    await seedLiveSession(liveSession());
    const {saves, finalizes} = holdRequestsAroundPhotos();
    await endSession();
    await waitFor(() => saves.length === 1);
    addSessionPhotos(SESSION_ID, [{uri: 'file:///new.jpg'}]);
    await waitFor(() => finalizes.length === 1);
    await DS.removeDrinkingSessionData(
      ME,
      SESSION_ID,
      ONYXKEYS.EDIT_SESSION_DATA,
    );

    finalizes.at(0)?.(stored('new'));

    expect(await cachedSession()).toBeUndefined();
  });
});
