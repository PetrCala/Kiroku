/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds/asserts Onyx directly to model what the device holds */
/* eslint-disable rulesdir/no-onyx-connect, rulesdir/prefer-onyx-connect-in-libs -- test-only: stands in for Home's subscriptions, and reads the final Onyx state */

/**
 * A live session that was ended on another device stops being live on this one,
 * and no drink is lost on the way.
 *
 * Runs the real actions, request queue, middleware and Onyx against a small
 * server (`server` below) that answers the way kiroku-api does: a numbered
 * update per write, an echo of just what changed, a log to catch up from. The
 * other devices write to the same server.
 */
import Onyx from 'react-native-onyx';
import type {OnyxKey, OnyxUpdate} from 'react-native-onyx';
import {WRITE_COMMANDS, SIDE_EFFECT_REQUEST_COMMANDS} from '@libs/API/types';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import HttpsError from '@libs/Errors/HttpsError';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import PusherUtils from '@libs/PusherUtils';
import * as App from '@userActions/App';
import * as DS from '@userActions/DrinkingSession';
import * as OnyxUpdates from '@userActions/OnyxUpdates';
import registerOnyxUpdateManager from '@userActions/OnyxUpdateManager';
import * as PersistedRequests from '@userActions/PersistedRequests';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  DrinkingSessionList,
  UserDrinkingSessionsList,
} from '@src/types/onyx';
import type {SessionEntry} from '@src/types/onyx/SessionEntries';
import type {User} from 'firebase/auth';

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

const UID = 'user-1';
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: 'user-1'}}),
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

let mockPushIdCounter = 0;
jest.mock('@libs/generatePushID', () => ({
  __esModule: true,
  default: () => {
    mockPushIdCounter += 1;
    return `-Nid${mockPushIdCounter}`;
  },
}));

jest.mock('@libs/Navigation/Navigation', () => ({
  navigate: jest.fn(),
  goBack: jest.fn(),
}));

jest.mock('@libs/Localize', () => ({
  translateLocal: (key: string) => key,
  translate: (_locale: string, key: string) => key,
}));

jest.setTimeout(30000);

const DRINKS_TO_UNITS = {
  small_beer: 0.5,
  beer: 1,
  cocktail: 1.5,
  other: 1,
  strong_shot: 1,
  weak_shot: 0.5,
  wine: 1,
};

// Ids sort by when they were made. The ones this device makes in the tests are
// `-Nid<n>`.
const EARLIER = '-Na';
const LATER = '-Nz';

type Patch = Record<string, unknown>;

/** One update in the user's log. */
type LoggedUpdate = {id: number; data: OnyxUpdate[]};

const server = {
  updateID: 0,
  log: [] as LoggedUpdate[],
  sessions: {} as Record<string, DrinkingSession>,
};

/** kiroku-api's echo of an op: only what the op changed. */
function echo(sessionId: string, patch: Patch): OnyxUpdate {
  return {
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
    value: {[UID]: {[sessionId]: patch}},
  };
}

function publish(data: OnyxUpdate[]) {
  server.updateID += 1;
  server.log.push({id: server.updateID, data});
  return {lastUpdateID: server.updateID, previousUpdateID: server.updateID - 1};
}

/** What the server makes of a session it closes by itself. */
function closeByItself(sessionId: string): Patch {
  const session = server.sessions[sessionId];
  const closed = {
    ongoing: false,
    end_time: Math.max(
      session.start_time,
      ...Object.values(session.entries ?? {}).map(({ts}) => ts),
    ),
    auto_closed: true,
  };
  server.sessions[sessionId] = {...session, ...closed};
  return {start_time: session.start_time, ...closed};
}

/** Apply an op to the server's session, whoever sends it. */
function applyOp(sessionId: string, type: string, payload: Patch) {
  const session = server.sessions[sessionId];
  let patch: Patch = {};
  let closedOthers: OnyxUpdate[] = [];
  if (type === CONST.SESSION_OP.TYPE.START) {
    // A user has one live session: a new one closes the others, whichever of
    // them started first.
    closedOthers = Object.keys(server.sessions)
      .filter(id => id !== sessionId && server.sessions[id].ongoing)
      .map(id => echo(id, closeByItself(id)));
    patch = {
      ...payload,
      id: sessionId,
      schema_version: CONST.SESSION.SCHEMA_VERSION,
      ongoing: true,
      end_time: payload.start_time,
    };
  } else if (type === CONST.SESSION_OP.TYPE.ADD_ENTRY) {
    const {entryId, ...entry} = payload as {entryId: string} & SessionEntry;
    patch = {
      entries: {
        [entryId]: {
          ...entry,
          author_uid: UID,
          target_uid: UID,
          created_at: Date.now(),
        },
      },
    };
  } else if (type === CONST.SESSION_OP.TYPE.DELETE_ENTRY) {
    const entryId = String(payload.entryId);
    const entry = session.entries?.[entryId];
    patch = {entries: {[entryId]: {...entry, deleted: true}}};
  } else if (type === CONST.SESSION_OP.TYPE.END) {
    patch = {ongoing: false, end_time: payload.end_time};
  } else {
    patch = payload;
  }
  server.sessions[sessionId] = {
    ...session,
    ...patch,
    entries: {
      ...session?.entries,
      ...(patch.entries as DrinkingSession['entries']),
    },
  };
  const data = [...closedOthers, echo(sessionId, patch)];
  return {onyxData: data, ...publish(data)};
}

function getUpdatesAfter(from: number, to = server.updateID): OnyxUpdate[] {
  return server.log
    .filter(({id}) => id > from && id <= to)
    .flatMap(({data}) => data);
}

function answer(command: string, data: Patch): Promise<unknown> {
  if (command === WRITE_COMMANDS.SESSION_OP) {
    const {sessionId, type, payload} = data as {
      sessionId: string;
      type: string;
      payload: Patch;
    };
    return Promise.resolve({
      jsonCode: 200,
      ...applyOp(sessionId, type, payload),
    });
  }
  if (command === SIDE_EFFECT_REQUEST_COMMANDS.GET_MISSING_ONYX_MESSAGES) {
    return Promise.resolve({
      jsonCode: 200,
      onyxData: getUpdatesAfter(
        Number(data.updateIDFrom),
        Number(data.updateIDTo),
      ),
      lastUpdateID: Number(data.updateIDTo),
    });
  }
  if (command === WRITE_COMMANDS.RECONNECT_APP && data.updateIDFrom) {
    const missed = getUpdatesAfter(Number(data.updateIDFrom));
    return Promise.resolve({
      jsonCode: 200,
      onyxData: missed,
      ...(missed.length > 0 && {lastUpdateID: server.updateID}),
    });
  }
  if (
    command === WRITE_COMMANDS.OPEN_APP ||
    command === WRITE_COMMANDS.RECONNECT_APP
  ) {
    const merge = (value: unknown) =>
      ({
        onyxMethod: Onyx.METHOD.MERGE,
        key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
        value: {[UID]: value},
      }) as OnyxUpdate;
    return Promise.resolve({
      jsonCode: 200,
      onyxData: [merge(null), merge({...server.sessions})],
      lastUpdateID: server.updateID,
    });
  }
  return Promise.resolve({jsonCode: 200, onyxData: []});
}

async function settle(): Promise<void> {
  for (let i = 0; i < 12; i++) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise<void>(resolve => {
      setTimeout(resolve, 1);
    });
  }
}

async function setOffline(isOffline: boolean): Promise<void> {
  await Onyx.merge(ONYXKEYS.NETWORK, {isOffline});
  await settle();
}

function readOnyx<T>(key: OnyxKey): Promise<T | undefined> {
  return new Promise<T | undefined>(resolve => {
    const connection = Onyx.connect({
      key: key as never,
      callback: (value: unknown) => {
        Onyx.disconnect(connection);
        resolve(value as T | undefined);
      },
    });
  });
}

/** The session the app shows as live, if any. */
async function getLive(): Promise<DrinkingSession | undefined> {
  const live = await readOnyx<DrinkingSession>(ONYXKEYS.ONGOING_SESSION_DATA);
  return live?.ongoing ? live : undefined;
}

/** The session as the app's lists and statistics show it. */
async function getStored(
  sessionId: string,
): Promise<DrinkingSession | undefined> {
  const stored = await readOnyx<UserDrinkingSessionsList>(
    ONYXKEYS.CACHED_DRINKING_SESSIONS,
  );
  return stored?.[UID]?.[sessionId];
}

const drinkIds = (session: DrinkingSession | undefined) =>
  Object.keys(session?.entries ?? {}).sort();

/**
 * Hand over to the sync whatever changes, the way Home's effect does.
 *
 * @param isLate Whether what the change sets off elsewhere goes first. Home's
 *   effect waits for a render.
 */
function followLikeHome(isLate = false): () => void {
  let sessions: DrinkingSessionList | undefined;
  let snapshotUpdateID: number | undefined;
  const sync = () => {
    if (isLate) {
      setTimeout(() => {
        DS.syncLocalLiveSessionData(sessions, snapshotUpdateID);
      }, 0);
      return;
    }
    DS.syncLocalLiveSessionData(sessions, snapshotUpdateID);
  };
  const connections = [
    Onyx.connect({
      key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
      callback: value => {
        sessions = value?.[UID] ?? undefined;
        sync();
      },
    }),
    Onyx.connect({
      key: ONYXKEYS.SESSIONS_SNAPSHOT_UPDATE_ID,
      callback: value => {
        snapshotUpdateID = value;
        sync();
      },
    }),
  ];
  return () => connections.forEach(connection => Onyx.disconnect(connection));
}

/** Open the app: a full load of everything the server has. */
async function openApp(): Promise<void> {
  App.openApp();
  await settle();
}

/** What the app does when it comes back to the front. */
async function comeBack(): Promise<void> {
  App.reconnectApp(
    await readOnyx<number>(
      ONYXKEYS.ONYX_UPDATES_LAST_UPDATE_ID_APPLIED_TO_CLIENT,
    ),
  );
  await settle();
}

async function startSession(): Promise<string> {
  const id = await DS.startLiveDrinkingSession(
    {uid: UID} as User,
    'Europe/Prague',
    'plus_live',
  );
  await settle();
  return id;
}

function tapDrink(sessionId: string): string | undefined {
  return DS.addSessionEntry(sessionId, {
    drinkKey: 'beer',
    drinksToUnits: DRINKS_TO_UNITS,
  })?.entryId;
}

/** A tap that has to log a drink. */
function logDrink(sessionId: string): string {
  const entryId = tapDrink(sessionId);
  if (!entryId) {
    throw new Error('the tap was dropped');
  }
  return entryId;
}

function endOnOtherDevice(sessionId: string) {
  return applyOp(sessionId, CONST.SESSION_OP.TYPE.END, {
    end_time: Date.now() + 1,
  });
}

/** Another device starts a session. */
function startOnOtherDevice(sessionId: string, startTime = Date.now()) {
  return applyOp(sessionId, CONST.SESSION_OP.TYPE.START, {
    start_time: startTime,
    type: CONST.SESSION.TYPES.LIVE,
  });
}

/** The server closes a session nothing was logged in for long. */
function sweep(sessionId: string) {
  return publish([echo(sessionId, closeByItself(sessionId))]);
}

/** The realtime push of the server's newest update. */
async function push(): Promise<void> {
  const update = server.log.at(-1);
  if (!update) {
    throw new Error('the server has published nothing');
  }
  const params = {
    type: CONST.ONYX_UPDATE_TYPES.PUSHER,
    lastUpdateID: update.id,
    previousUpdateID: update.id - 1,
    updates: [{eventType: 'onyxApiUpdate', data: update.data}],
  };
  if (OnyxUpdates.doesClientNeedToBeUpdated(params.previousUpdateID)) {
    OnyxUpdates.saveUpdateInformation(params);
  } else {
    OnyxUpdates.apply(params);
  }
  await settle();
}

let stopFollowing: () => void = () => {};

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
  registerOnyxUpdateManager();
  PusherUtils.subscribeToMultiEvent('onyxApiUpdate', updates =>
    Onyx.update(updates),
  );
});

beforeEach(async () => {
  mockFlags = {SESSION_OPS: true, SESSIONS_V2_SCHEMA: true};
  server.updateID = 10;
  server.log = [];
  server.sessions = {};
  mockXhr.mockReset();
  mockXhr.mockImplementation(answer);
  SequentialQueue.resetQueue();
  DSUtils.clearOngoingSessionCache();
  await Onyx.clear();
  await PersistedRequests.clear();
  await Onyx.multiSet({
    [ONYXKEYS.SESSION]: {authToken: 'tok', userID: UID},
    [ONYXKEYS.CREDENTIALS]: {},
    [ONYXKEYS.PREFERENCES]: {drinks_to_units: DRINKS_TO_UNITS},
  });
  await settle();
  stopFollowing = followLikeHome();
  await openApp();
});

afterEach(() => {
  stopFollowing();
});

/** Hold back the answer to the next `command` until the test lets it go. */
function holdNext(command: string): () => void {
  let release: () => void = () => {};
  const gate = new Promise<void>(resolve => {
    release = resolve;
  });
  let isHeld = false;
  mockXhr.mockImplementation((sent: string, data: Patch) => {
    if (sent !== command || isHeld) {
      return answer(sent, data);
    }
    isHeld = true;
    // The server has done it. Only the answer is late.
    const response = answer(sent, data);
    return gate.then(() => response);
  });
  return release;
}

/** The server refuses the next `command` for good. */
function refuseNext(command: string) {
  let isRefused = false;
  mockXhr.mockImplementation((sent: string, data: Patch) => {
    if (sent !== command || isRefused) {
      return answer(sent, data);
    }
    isRefused = true;
    return Promise.reject(
      new HttpsError({message: 'Bad Request', status: '400', title: 'Refused'}),
    );
  });
}

function getSentOps(type: string) {
  return (mockXhr.mock.calls as Array<[string, Patch]>).filter(
    ([command, data]) =>
      command === WRITE_COMMANDS.SESSION_OP && data.type === type,
  );
}

describe('a session ended on another device', () => {
  it('stops being live here when the app comes back, although this phone logged a drink since the last full load', async () => {
    const sessionId = await startSession();
    const drink = logDrink(sessionId);
    await settle();
    expect((await getLive())?.id).toBe(sessionId);

    endOnOtherDevice(sessionId);
    await comeBack();

    expect(await getLive()).toBeUndefined();
    const stored = await getStored(sessionId);
    expect(stored?.ongoing).toBe(false);
    expect(drinkIds(stored)).toEqual([drink]);
  });

  it('stops being live here as soon as the end is pushed', async () => {
    const sessionId = await startSession();
    logDrink(sessionId);
    await settle();

    endOnOtherDevice(sessionId);
    await push();

    expect(await getLive()).toBeUndefined();
  });

  it('makes room for the session the other device started, which is what ended this one', async () => {
    const sessionId = await startSession();
    logDrink(sessionId);
    await settle();

    startOnOtherDevice(LATER);
    await comeBack();

    expect((await getStored(sessionId))?.ongoing).toBe(false);
    expect((await getLive())?.id).toBe(LATER);
  });

  it('is over for good: a drink the other device adds later does not bring it back', async () => {
    const sessionId = await startSession();
    const mine = logDrink(sessionId);
    await settle();
    endOnOtherDevice(sessionId);
    await comeBack();

    applyOp(sessionId, CONST.SESSION_OP.TYPE.ADD_ENTRY, {
      entryId: '-Ntheirs',
      key: 'wine',
      count: 1,
      ts: Date.now(),
      source: 'watch',
    });
    await push();

    expect(await getLive()).toBeUndefined();
    expect(drinkIds(await getStored(sessionId))).toEqual(
      [mine, '-Ntheirs'].sort(),
    );
  });
});

describe('a session the server closed by itself', () => {
  it('stops being live here when nothing was logged in it since', async () => {
    const sessionId = await startSession();
    logDrink(sessionId);
    await settle();

    sweep(sessionId);
    await comeBack();

    expect((await getStored(sessionId))?.auto_closed).toBe(true);
    expect(await getLive()).toBeUndefined();
  });

  it('stays live when this phone was offline and has drinks from after the close', async () => {
    const sessionId = await startSession();
    const early = logDrink(sessionId);
    await settle();
    await setOffline(true);
    const late = logDrink(sessionId);

    sweep(sessionId);
    await setOffline(false);
    await comeBack();

    expect((await getStored(sessionId))?.ongoing).toBe(false);
    expect(drinkIds(await getLive())).toEqual([early, late].sort());
    expect(drinkIds(server.sessions[sessionId])).toEqual([early, late].sort());
  });

  it('goes when the user has moved on to a session and ended that one too', async () => {
    const sessionId = await startSession();
    const early = logDrink(sessionId);
    await settle();
    await setOffline(true);
    const late = logDrink(sessionId);

    startOnOtherDevice(LATER);
    endOnOtherDevice(LATER);
    await setOffline(false);
    await comeBack();

    expect(await getLive()).toBeUndefined();
    expect(drinkIds(await getStored(sessionId))).toEqual([early, late].sort());
  });

  it('goes when the session the user moved on to had its start moved back', async () => {
    const sessionId = await startSession();
    logDrink(sessionId);
    await settle();

    startOnOtherDevice(LATER);
    applyOp(LATER, CONST.SESSION_OP.TYPE.SET_TIMES, {
      start_time: Date.now() - 60 * 60 * 1000,
    });
    await comeBack();

    expect((await getLive())?.id).toBe(LATER);
  });

  it('gives way to the session the user moved on to all the same', async () => {
    const sessionId = await startSession();
    const early = logDrink(sessionId);
    await settle();
    await setOffline(true);
    const late = logDrink(sessionId);

    startOnOtherDevice(LATER);
    await setOffline(false);
    await comeBack();

    expect((await getLive())?.id).toBe(LATER);
    expect(drinkIds(await getStored(sessionId))).toEqual([early, late].sort());
  });

  it('stays live when what closed it is an older session, sent late from a device that was offline', async () => {
    const sessionId = await startSession();
    const drink = logDrink(sessionId);
    await settle();

    startOnOtherDevice(EARLIER, Date.now() - 24 * 60 * 60 * 1000);
    await push();
    expect((await getStored(sessionId))?.ongoing).toBe(false);
    expect((await getLive())?.id).toBe(sessionId);

    // The next drink is still tonight's.
    const next = logDrink(sessionId);
    await settle();
    expect(drinkIds(server.sessions[sessionId])).toEqual([drink, next].sort());

    // Nor does it go when the drink the server closed it at is removed.
    DS.removeSessionEntry(sessionId, next);
    DS.removeSessionEntry(sessionId, drink);
    await settle();
    expect((await getLive())?.id).toBe(sessionId);

    // And the user can still end it on the other device.
    endOnOtherDevice(sessionId);
    await push();
    expect((await getLive())?.id).not.toBe(sessionId);
  });
});

describe('what the user still does to it as it goes', () => {
  /** A live session this phone logged a drink in, just ended elsewhere. */
  async function haveSessionEnded() {
    const sessionId = await startSession();
    const drink = logDrink(sessionId);
    await settle();
    const seen = await getLive();
    endOnOtherDevice(sessionId);
    await push();
    expect(await getLive()).toBeUndefined();
    return {sessionId, drink, seen};
  }

  it('logs the drink that was tapped while the screen was closing', async () => {
    const {sessionId, drink} = await haveSessionEnded();

    const late = logDrink(sessionId);
    const later = logDrink(sessionId);
    await settle();

    const all = [drink, late, later].sort();
    expect(drinkIds(server.sessions[sessionId])).toEqual(all);
    expect(drinkIds(await getStored(sessionId))).toEqual(all);
    expect((await getStored(sessionId))?.ongoing).toBe(false);
    expect(await getLive()).toBeUndefined();
  });

  it('logs it too when the sync of the stored sessions took the session away', async () => {
    const sessionId = await startSession();
    const drink = logDrink(sessionId);
    await settle();
    // Nothing was written here since this full load, so the sync goes by any
    // newer copy, and has no exception for a session still in use.
    await openApp();
    startOnOtherDevice(EARLIER, Date.now() - 24 * 60 * 60 * 1000);
    await push();
    expect((await getLive())?.id).not.toBe(sessionId);

    const late = logDrink(sessionId);
    await settle();

    expect(drinkIds(server.sessions[sessionId])).toEqual([drink, late].sort());
  });

  it('takes the drink back out when the server refuses it', async () => {
    const {sessionId, drink} = await haveSessionEnded();

    refuseNext(WRITE_COMMANDS.SESSION_OP);
    logDrink(sessionId);
    await settle();

    expect(drinkIds(await getStored(sessionId))).toEqual([drink]);
  });

  it('leaves no session without a start when it was deleted before the refusal', async () => {
    const {sessionId} = await haveSessionEnded();
    await setOffline(true);
    logDrink(sessionId);
    await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
      [UID]: {[sessionId]: null},
    });

    refuseNext(WRITE_COMMANDS.SESSION_OP);
    await setOffline(false);

    // The calendar throws on one.
    const stored = await getStored(sessionId);
    expect(stored?.start_time ?? null).toEqual(expect.any(Number));
  });

  it('saves the note and the caption that were open on top of it', async () => {
    const {sessionId, seen} = await haveSessionEnded();

    DS.updateNote(seen, 'Home by two');
    DS.updateCaption(seen, 'What a night');
    await settle();

    const expected = {note: 'Home by two', caption: 'What a night'};
    expect(server.sessions[sessionId]).toMatchObject(expected);
    expect(await getStored(sessionId)).toMatchObject({
      ...expected,
      ongoing: false,
    });
    expect(await getLive()).toBeUndefined();
  });

  it('does not log a stray tap after the user ended the session here', async () => {
    const sessionId = await startSession();
    const drink = logDrink(sessionId);
    await settle();
    const live = await getLive();

    await DS.saveDrinkingSessionData(
      UID,
      {...live, ongoing: false, end_time: Date.now()} as DrinkingSession,
      sessionId,
      ONYXKEYS.ONGOING_SESSION_DATA,
      true,
    );
    expect(tapDrink(sessionId)).toBeUndefined();
    await settle();

    expect(drinkIds(server.sessions[sessionId])).toEqual([drink]);
  });
});

describe('drinks this phone has not sent yet', () => {
  it('keep the session live until the server has them, and end up in the ended session', async () => {
    const sessionId = await startSession();
    const first = logDrink(sessionId);
    await settle();

    await setOffline(true);
    const second = logDrink(sessionId);
    const third = logDrink(sessionId);
    endOnOtherDevice(sessionId);
    // The end reaches the phone before its own drinks reach the server.
    await push();
    expect(drinkIds(await getLive())).toEqual([first, second, third].sort());

    await setOffline(false);
    await settle();

    expect(drinkIds(server.sessions[sessionId])).toEqual(
      [first, second, third].sort(),
    );
    expect(await getLive()).toBeUndefined();
    expect(drinkIds(await getStored(sessionId))).toEqual(
      [first, second, third].sort(),
    );
  });

  it('do not keep it live once they are in, although the user logged them after ending it there', async () => {
    const sessionId = await startSession();
    const before = logDrink(sessionId);
    await settle();
    await setOffline(true);
    endOnOtherDevice(sessionId);
    await settle();
    const after = logDrink(sessionId);

    await setOffline(false);
    await comeBack();

    expect(await getLive()).toBeUndefined();
    expect(drinkIds(await getStored(sessionId))).toEqual(
      [before, after].sort(),
    );
  });

  it('keep it live while the answer to one is on its way, and let go once it is in', async () => {
    const sessionId = await startSession();
    await settle();

    const release = holdNext(WRITE_COMMANDS.SESSION_OP);
    const drink = logDrink(sessionId);
    await settle();
    endOnOtherDevice(sessionId);
    await push();
    expect(drinkIds(await getLive())).toEqual([drink]);

    release();
    await settle();

    expect(await getLive()).toBeUndefined();
    expect(drinkIds(await getStored(sessionId))).toEqual([drink]);
  });

  it('keep it live until a refused one is settled', async () => {
    const sessionId = await startSession();
    const kept = logDrink(sessionId);
    await settle();

    await setOffline(true);
    logDrink(sessionId);
    endOnOtherDevice(sessionId);
    await push();
    expect((await getLive())?.id).toBe(sessionId);

    refuseNext(WRITE_COMMANDS.SESSION_OP);
    await setOffline(false);
    await settle();

    expect(await getLive()).toBeUndefined();
    expect(drinkIds(await getStored(sessionId))).toContain(kept);
  });
});

describe('a session the server says nothing about', () => {
  it('stays live when it is newer than the last full load, which does not have it', async () => {
    await setOffline(true);
    // Asked before the session was there, answered after.
    App.reconnectApp();
    const sessionId = await startSession();
    const drink = logDrink(sessionId);
    const release = holdNext(WRITE_COMMANDS.RECONNECT_APP);
    await setOffline(false);
    expect((await getLive())?.id).toBe(sessionId);

    release();
    await settle();

    expect((await getLive())?.id).toBe(sessionId);
    expect(drinkIds(await getLive())).toEqual([drink]);
    expect(drinkIds(server.sessions[sessionId])).toEqual([drink]);
  });

  it('stays live when it is missing from the list altogether', async () => {
    const sessionId = await startSession();
    const drink = logDrink(sessionId);
    await settle();

    await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
      [UID]: {[sessionId]: null},
    });
    await settle();

    expect(await getStored(sessionId)).toBeUndefined();
    expect(drinkIds(await getLive())).toEqual([drink]);
  });

  it('stays live when its copy does not say whether it is running', async () => {
    const sessionId = await startSession();
    logDrink(sessionId);
    await settle();

    await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
      [UID]: {[sessionId]: {ongoing: null}},
    });
    await settle();

    expect((await getLive())?.id).toBe(sessionId);
  });
});

describe('an ended copy that is behind on a drink', () => {
  it('does not take the live session away while the drink exists only here', async () => {
    const sessionId = await startSession();
    const sent = logDrink(sessionId);
    await settle();
    // Killed between keeping a drink and queueing its write: nothing is
    // waiting, and nobody else knows of the drink.
    const lost = {
      ts: Date.now(),
      key: 'beer',
      count: 1,
      source: 'phone',
      author_uid: UID,
      target_uid: UID,
      created_at: Date.now(),
    } as SessionEntry;
    const live = await getLive();
    DSUtils.clearOngoingSessionCache();
    await Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, {
      ...live,
      entries: {...live?.entries, '-Nlost': lost},
    });

    endOnOtherDevice(sessionId);
    await push();

    expect((await getStored(sessionId))?.ongoing).toBe(false);
    expect(drinkIds(await getLive())).toEqual([sent, '-Nlost'].sort());
  });

  it('does not take it away while the copy has an older version of the drink', async () => {
    const sessionId = await startSession();
    const drink = logDrink(sessionId);
    await settle();
    const live = await getLive();
    const entry = live?.entries?.[drink];
    DSUtils.clearOngoingSessionCache();
    await Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, {
      ...live,
      entries: {[drink]: {...entry, count: 3, edited_at: Date.now() + 1000}},
    });

    endOnOtherDevice(sessionId);
    await push();

    expect((await getLive())?.entries?.[drink]?.count).toBe(3);
  });

  it('does not take it away while a tap has not reached the stored live session', async () => {
    const sessionId = await startSession();
    logDrink(sessionId);
    await settle();
    const live = await getLive();
    const [entry] = Object.values(live?.entries ?? {});
    DSUtils.setLocalSessionCache(ONYXKEYS.ONGOING_SESSION_DATA, {
      ...live,
      entries: {...live?.entries, '-Ntapped': entry},
    } as DrinkingSession);

    endOnOtherDevice(sessionId);
    await push();

    expect((await getLive())?.id).toBe(sessionId);
  });

  it('does not take it away while another browser tab has put a drink in it', async () => {
    const sessionId = await startSession();
    logDrink(sessionId);
    await settle();
    // The other tab's taps arrive in the stored live session only: the copy
    // taps are read from follows this tab's own.
    await Onyx.merge(ONYXKEYS.ONGOING_SESSION_DATA, {
      entries: {
        '-NotherTab': {
          ts: Date.now(),
          key: 'wine',
          count: 1,
          source: 'web',
          author_uid: UID,
          target_uid: UID,
          created_at: Date.now(),
        },
      },
    });
    await settle();

    endOnOtherDevice(sessionId);
    await push();

    expect(drinkIds(await getLive())).toContain('-NotherTab');
  });

  it('does not wait for a drink that was removed here before the server ever had it', async () => {
    const sessionId = await startSession();
    const kept = logDrink(sessionId);
    await settle();
    const live = await getLive();
    const removed = {
      ...Object.values(live?.entries ?? {}).at(0),
      deleted: true,
    } as SessionEntry;
    DSUtils.clearOngoingSessionCache();
    await Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, {
      ...live,
      entries: {...live?.entries, '-Nremoved': removed},
    });

    endOnOtherDevice(sessionId);
    await push();

    expect(await getLive()).toBeUndefined();
    expect(drinkIds(await getStored(sessionId))).toEqual([kept]);
  });

  it('keeps the session through a gap in the updates, until the drink behind it is in', async () => {
    const sessionId = await startSession();
    await settle();
    // The end never arrives by itself: the answer to the next drink is what
    // tells the phone it missed something.
    endOnOtherDevice(sessionId);
    const release = holdNext(
      SIDE_EFFECT_REQUEST_COMMANDS.GET_MISSING_ONYX_MESSAGES,
    );
    const drink = logDrink(sessionId);
    await settle();
    // The server has the drink, and its answer is set aside until the gap is
    // filled: nothing here but the live session shows the drink.
    expect(drinkIds(server.sessions[sessionId])).toEqual([drink]);
    expect(drinkIds(await getStored(sessionId))).toEqual([]);
    expect(drinkIds(await getLive())).toEqual([drink]);

    release();
    await settle();

    expect(await getLive()).toBeUndefined();
    expect(drinkIds(await getStored(sessionId))).toEqual([drink]);
  });
});

describe('sessions that go their own way', () => {
  it('leaves a session alone that was started here since', async () => {
    const endedId = await startSession();
    logDrink(endedId);
    await settle();
    endOnOtherDevice(endedId);
    await comeBack();

    const newId = await startSession();
    const drink = logDrink(newId);
    await comeBack();

    expect((await getLive())?.id).toBe(newId);
    expect(drinkIds(await getLive())).toEqual([drink]);
  });

  it('waits for the next full load with a legacy session, whose drinks have no ids', async () => {
    const legacy = {
      id: '-Nlegacy',
      start_time: Date.now(),
      end_time: Date.now(),
      type: CONST.SESSION.TYPES.LIVE,
      ongoing: true,
      blackout: false,
      note: '',
      drinks: {[Date.now()]: {beer: 2}},
    } as DrinkingSession;
    await Onyx.merge(ONYXKEYS.SESSION_WRITE_ACKS, {'-Nlegacy': 11});
    await Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, legacy);

    await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
      [UID]: {'-Nlegacy': {...legacy, drinks: undefined, ongoing: false}},
    });
    await settle();

    expect((await getLive())?.id).toBe('-Nlegacy');
  });

  it('leaves a shared session to its own way out', async () => {
    const sessionId = await startSession();
    logDrink(sessionId);
    await settle();
    await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
      [UID]: {[sessionId]: {shared: true}},
    });

    endOnOtherDevice(sessionId);
    await push();

    // With SHARED_SESSIONS off nothing closes it before the next full load.
    expect((await getLive())?.id).toBe(sessionId);
  });

  it('sends the server nothing on its way out: the session has been ended already', async () => {
    const sessionId = await startSession();
    logDrink(sessionId);
    await settle();
    mockXhr.mockClear();

    endOnOtherDevice(sessionId);
    await comeBack();

    expect(await getLive()).toBeUndefined();
    expect(getSentOps(CONST.SESSION_OP.TYPE.END)).toHaveLength(0);
    expect(mockXhr.mock.calls.map(([command]: [string]) => command)).toEqual([
      WRITE_COMMANDS.RECONNECT_APP,
    ]);
  });
});

// Nothing was written here since the last full load, so the sync goes by any
// newer copy. Home asks for it once per change of the list, and the session that
// runs instead is in the same change.
describe('a session that runs instead of the one ended elsewhere, after a full load', () => {
  /** A live session with one drink, and everything the server has loaded. */
  async function haveLoadedSession() {
    const sessionId = await startSession();
    const drink = logDrink(sessionId);
    await settle();
    await openApp();
    expect((await getLive())?.id).toBe(sessionId);
    return {sessionId, drink};
  }

  /** Every session Home shows as live from here on, and `null` for none. */
  function watchLive() {
    const ids: Array<string | null> = [];
    const connection = Onyx.connect({
      key: ONYXKEYS.ONGOING_SESSION_DATA,
      callback: value => {
        const id = value?.ongoing ? (value.id ?? null) : null;
        if (id !== ids.at(-1)) {
          ids.push(id);
        }
      },
    });
    return {ids, stop: () => Onyx.disconnect(connection)};
  }

  it('is live here when the other device ended the first one and started another', async () => {
    const {sessionId, drink} = await haveLoadedSession();
    const live = watchLive();

    endOnOtherDevice(sessionId);
    startOnOtherDevice(LATER);
    await comeBack();

    expect((await getLive())?.id).toBe(LATER);
    // Without a moment in which Home offers to start one.
    expect(live.ids).toEqual([sessionId, LATER]);
    live.stop();
    const stored = await getStored(sessionId);
    expect(stored?.ongoing).toBe(false);
    expect(drinkIds(stored)).toEqual([drink]);
  });

  it('is live here when starting it is what ended the first one', async () => {
    await haveLoadedSession();

    startOnOtherDevice(LATER);
    await push();

    expect((await getLive())?.id).toBe(LATER);
  });

  it('is live here when the next full load brings the news', async () => {
    const {sessionId} = await haveLoadedSession();

    endOnOtherDevice(sessionId);
    startOnOtherDevice(LATER);
    await openApp();

    expect((await getLive())?.id).toBe(LATER);
  });

  it('is live here when the first one was deleted', async () => {
    const {sessionId} = await haveLoadedSession();

    delete server.sessions[sessionId];
    publish([
      {
        onyxMethod: Onyx.METHOD.MERGE,
        key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
        value: {[UID]: {[sessionId]: null}},
      },
    ]);
    startOnOtherDevice(LATER);
    await comeBack();

    expect((await getLive())?.id).toBe(LATER);
  });

  it('takes the next drink, while a late tap still goes to the first one', async () => {
    const {sessionId, drink} = await haveLoadedSession();
    startOnOtherDevice(LATER);
    await comeBack();

    const late = logDrink(sessionId);
    const next = logDrink(LATER);
    await settle();

    expect(drinkIds(server.sessions[sessionId])).toEqual([drink, late].sort());
    expect(drinkIds(server.sessions[LATER])).toEqual([next]);
    expect((await getLive())?.id).toBe(LATER);
    expect(drinkIds(await getLive())).toEqual([next]);
  });

  it('waits until the server has the drinks this phone logged in the first one', async () => {
    const {sessionId, drink} = await haveLoadedSession();
    await setOffline(true);
    const unsent = logDrink(sessionId);

    startOnOtherDevice(LATER);
    await push();
    expect((await getLive())?.id).toBe(sessionId);
    expect(drinkIds(await getLive())).toEqual([drink, unsent].sort());

    await setOffline(false);
    await comeBack();
    expect((await getLive())?.id).toBe(LATER);
    expect(drinkIds(await getStored(sessionId))).toEqual(
      [drink, unsent].sort(),
    );
  });

  it('stays out while it is open in the edit screen', async () => {
    await haveLoadedSession();
    const closeEditor = DS.holdForEditing(LATER);

    startOnOtherDevice(LATER);
    await comeBack();

    expect(await getLive()).toBeUndefined();
    closeEditor();
  });

  it('leaves Home without a live session when that one is over too', async () => {
    await haveLoadedSession();

    startOnOtherDevice(LATER);
    endOnOtherDevice(LATER);
    await comeBack();

    expect(await getLive()).toBeUndefined();
  });
});

describe('a joined session ended on another device', () => {
  /** Somebody in the link logs a round: the drink lands in the user's session. */
  function pour(sessionId: string, entryId: string) {
    const drink = {
      key: 'wine',
      count: 1,
      ts: Date.now(),
      created_at: Date.now(),
      author_uid: 'user-2',
      target_uid: UID,
      poured_by: 'user-2',
      round_id: '-Nround',
    } as unknown as SessionEntry;
    const session = server.sessions[sessionId];
    server.sessions[sessionId] = {
      ...session,
      entries: {...session.entries, [entryId]: drink},
    };
    return publish([echo(sessionId, {entries: {[entryId]: drink}})]);
  }

  async function startJoinedSession(): Promise<string> {
    const sessionId = await startSession();
    server.sessions[sessionId] = {
      ...server.sessions[sessionId],
      joined_id: '-Njoined',
    };
    publish([echo(sessionId, {joined_id: '-Njoined'})]);
    await push();
    return sessionId;
  }

  beforeEach(() => {
    mockFlags = {...mockFlags, JOINED_SESSIONS: true};
  });

  it("leaves nothing behind when a friend's round arrives with the end", async () => {
    const sessionId = await startJoinedSession();
    const mine = logDrink(sessionId);
    await settle();

    pour(sessionId, '-Nround1');
    endOnOtherDevice(sessionId);
    await comeBack();

    // Not even a piece of it: the round is written into the buffer too.
    expect(await readOnyx(ONYXKEYS.ONGOING_SESSION_DATA)).toBeFalsy();
    expect(DSUtils.getDrinkingSessionData(sessionId)).toBeUndefined();
    const stored = await getStored(sessionId);
    expect(stored?.ongoing).toBe(false);
    expect(drinkIds(stored)).toEqual([mine, '-Nround1'].sort());
  });

  it("takes in a friend's round while it goes on", async () => {
    const sessionId = await startJoinedSession();
    const mine = logDrink(sessionId);
    await settle();

    pour(sessionId, '-Nround1');
    await push();

    const live = await getLive();
    expect(live?.id).toBe(sessionId);
    expect(drinkIds(live)).toEqual([mine, '-Nround1'].sort());
  });

  it('makes room for the session the other device started, with a round on the way', async () => {
    const sessionId = await startJoinedSession();
    logDrink(sessionId);
    await settle();

    pour(sessionId, '-Nround1');
    startOnOtherDevice(LATER);
    await comeBack();

    const live = await getLive();
    expect(live?.id).toBe(LATER);
    expect(drinkIds(live)).toEqual([]);
  });

  it.each([
    ['before', false],
    ['after', true],
  ])(
    'makes room after a full load too, with Home hearing of it %s the round is taken in',
    async (_when, isLate) => {
      stopFollowing();
      stopFollowing = followLikeHome(isLate);
      const sessionId = await startJoinedSession();
      const mine = logDrink(sessionId);
      await settle();
      await openApp();

      pour(sessionId, '-Nround1');
      startOnOtherDevice(LATER);
      await comeBack();

      const live = await getLive();
      expect(live?.id).toBe(LATER);
      // The round belongs to the night that is over.
      expect(drinkIds(live)).toEqual([]);
      expect(live?.joined_id).toBeUndefined();
      expect(drinkIds(await getStored(sessionId))).toEqual(
        [mine, '-Nround1'].sort(),
      );
    },
  );

  it('takes over a joined session with its rounds, and the ones after', async () => {
    await startSession();
    await openApp();

    startOnOtherDevice(LATER);
    server.sessions[LATER] = {
      ...server.sessions[LATER],
      joined_id: '-Njoined',
    };
    publish([echo(LATER, {joined_id: '-Njoined'})]);
    pour(LATER, '-Nround1');
    await comeBack();

    const live = await getLive();
    expect(live?.id).toBe(LATER);
    expect(live?.joined_id).toBe('-Njoined');
    expect(drinkIds(live)).toEqual(['-Nround1']);

    const mine = logDrink(LATER);
    await settle();
    pour(LATER, '-Nround2');
    await push();

    expect((await getLive())?.id).toBe(LATER);
    expect(drinkIds(await getLive())).toEqual(
      ['-Nround1', '-Nround2', mine].sort(),
    );
  });
});
