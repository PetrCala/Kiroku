/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds/asserts Onyx directly to model what the device holds */

/**
 * Going from one live shared session to another (Sessions v2 W6b, contract
 * 1.3), through the real pipeline with only the HTTP layer stubbed. The server
 * takes no drinks from someone who has left, so what this pins down is the
 * order: the drinks still on this device reach the old session, and only then
 * does the join or the share go out. And that nothing here says the old session
 * is over before the server does.
 */
import Onyx from 'react-native-onyx';
import type {OnyxKey, OnyxUpdate} from 'react-native-onyx';
import HttpsError from '@libs/Errors/HttpsError';
import {SIDE_EFFECT_REQUEST_COMMANDS, WRITE_COMMANDS} from '@libs/API/types';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import * as DS from '@userActions/DrinkingSession';
import * as DrinkRemoval from '@userActions/DrinkRemoval';
import {leaveSession} from '@userActions/SessionLeave';
import {
  getJoinErrorKind,
  joinAndOpenSharedSession,
  shareSession,
  shareWithFriends,
} from '@userActions/SharedSessionJoin';
import * as SharedSessionOps from '@userActions/SharedSessionOps';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  DrinkingSessionId,
  SessionEntry,
  SharedSession,
  UserDrinkingSessionsList,
} from '@src/types/onyx';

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

jest.mock('@libs/FeatureFlags', () => ({
  isEnabled: (flag: string) =>
    ['SHARED_SESSIONS', 'SESSION_OPS', 'SESSIONS_V2_SCHEMA'].includes(flag),
}));

jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: 'me'}}),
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
    return `-Nid${String(mockPushIdCounter).padStart(4, '0')}`;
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

const ME = 'me';
const SAM = 'sam';
const KIM = 'kim';
const OLD = '-Nold';
const NEW = '-Nnew';
const START = 1_700_000_000_000;
const {JOIN_SHARED_SESSION, GET_SESSION_JOIN_CODE, INVITE_TO_SHARED_SESSION} =
  SIDE_EFFECT_REQUEST_COMMANDS;
const OP = CONST.SESSION_OP.TYPE;

const DRINKS_TO_UNITS = {
  small_beer: 0.5,
  beer: 1,
  cocktail: 1.5,
  other: 1,
  strong_shot: 1,
  weak_shot: 0.5,
  wine: 1,
};

const sharedKey = (id: DrinkingSessionId) =>
  `${ONYXKEYS.COLLECTION.SHARED_SESSION}${id}` as const;

/** A shared session of `host`'s with the user in it. */
function sharedSession(host: string): SharedSession {
  return {
    start_time: START,
    end_time: START,
    timezone: 'Europe/Prague',
    ongoing: true,
    admin_uid: host,
    members: {
      [host]: {role: 'admin', status: 'active', joined_at: 1},
      [ME]: {role: 'member', status: 'active', joined_at: 2},
    },
  } as unknown as SharedSession;
}

/** The user's own copy of a session. */
function ownCopy(
  id: DrinkingSessionId,
  overrides: Partial<DrinkingSession> = {},
): DrinkingSession {
  return {
    id,
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    start_time: START,
    end_time: START,
    blackout: false,
    note: '',
    timezone: 'Europe/Prague',
    type: CONST.SESSION.TYPES.LIVE,
    ongoing: true,
    shared: true,
    ...overrides,
  };
}

/** What the server sends about the session it took the user out of. */
const LEFT_OLD: OnyxUpdate[] = [
  {onyxMethod: Onyx.METHOD.SET, key: sharedKey(OLD), value: null},
  {
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
    value: {
      [ME]: {
        [OLD]: {member_status: 'left', ongoing: false, end_time: START + 5000},
      },
    } as unknown as UserDrinkingSessionsList,
  },
];

const JOINED_NEW: OnyxUpdate[] = [
  {
    onyxMethod: Onyx.METHOD.SET,
    key: sharedKey(NEW),
    value: sharedSession(KIM),
  },
  {
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
    value: {[ME]: {[NEW]: ownCopy(NEW)}},
  },
];

const JOIN_ANSWER = {
  jsonCode: 200,
  sessionId: NEW,
  lastUpdateID: 50,
  onyxData: [...LEFT_OLD, ...JOINED_NEW],
};

async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise<void>(resolve => {
      setTimeout(resolve, 0);
    });
  }
}

function readOnyx<T>(key: OnyxKey): Promise<T | undefined> {
  return new Promise<T | undefined>(resolve => {
    // eslint-disable-next-line rulesdir/no-onyx-connect, rulesdir/prefer-onyx-connect-in-libs -- test-only Onyx read; useOnyx() requires a React render this node test doesn't have
    const connection = Onyx.connect({
      key,
      reuseConnection: false,
      callback: (value: unknown) => {
        Onyx.disconnect(connection);
        resolve(value as T | undefined);
      },
    });
  });
}

/** Everything the device says about the session the user is in now. */
async function readOld() {
  const stored = await readOnyx<UserDrinkingSessionsList>(
    ONYXKEYS.CACHED_DRINKING_SESSIONS,
  );
  return {
    shared: await readOnyx<SharedSession>(sharedKey(OLD)),
    stored: stored?.[ME]?.[OLD],
    live: await readOnyx<DrinkingSession>(ONYXKEYS.ONGOING_SESSION_DATA),
    // As the next tap reads it, before Onyx has a say.
    cached: DSUtils.getDrinkingSessionData(OLD),
  };
}

/** What went out, in order: an op by its type, the rest by the command. */
function sent(): unknown[] {
  return (mockXhr.mock.calls as Array<[string, {type?: string}]>).map(
    ([command, data]) =>
      command === WRITE_COMMANDS.SESSION_OP ? data.type : command,
  );
}

function sentData(command: string): unknown {
  return (mockXhr.mock.calls as Array<[string, unknown]>).find(
    ([name]) => name === command,
  )?.[1];
}

type Answer = Record<string, unknown> | Error | Promise<unknown>;

type OpData = {
  type: string;
  sessionId: DrinkingSessionId;
  payload: SessionEntry & {entryId: string};
};

/** The yes to an op. A logged drink comes back in the user's own copy. */
function acceptOp({type, sessionId, payload}: OpData) {
  const onyxData: OnyxUpdate[] = [];
  if (type === OP.ADD_ENTRY) {
    const {entryId, ...entry} = payload;
    onyxData.push({
      onyxMethod: Onyx.METHOD.MERGE,
      key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
      value: {
        [ME]: {[sessionId]: {entries: {[entryId]: entry}}},
      } as unknown as UserDrinkingSessionsList,
    });
  }
  return {jsonCode: 200, onyxData};
}

/** Answer each command as told, and everything else with a yes. */
function answer(answers: Record<string, Answer>): void {
  mockXhr.mockImplementation((command: string, data: OpData) => {
    const given =
      answers[command] ??
      (command === WRITE_COMMANDS.SESSION_OP
        ? acceptOp(data)
        : {jsonCode: 200, onyxData: []});
    return given instanceof Error
      ? Promise.reject(given)
      : Promise.resolve(given);
  });
}

async function setOffline(isOffline: boolean): Promise<void> {
  await Onyx.merge(ONYXKEYS.NETWORK, {isOffline});
  await settle();
}

/** A drink that hasn't left the device: it was logged offline. */
async function logDrinkOffline(sessionId = OLD): Promise<void> {
  await setOffline(true);
  DS.addSessionEntry(sessionId, {
    drinkKey: 'beer',
    drinksToUnits: DRINKS_TO_UNITS,
  });
  await settle();
  expect(DS.hasPendingSessionWrite(sessionId)).toBe(true);
}

/** Back online, before the app has got round to the queue by itself. */
async function backOnline(): Promise<void> {
  await Onyx.merge(ONYXKEYS.NETWORK, {isOffline: false});
}

/** A drink the user has just removed, with the undo for it still open. */
async function holdRemoval(shared = sharedSession(SAM)): Promise<void> {
  const mine = {
    ts: START,
    key: 'beer',
    count: 1,
    author_uid: ME,
    target_uid: ME,
    created_at: START,
  } as SessionEntry;
  await Onyx.set(sharedKey(OLD), {
    ...shared,
    entries: {mine},
  });
  await settle();
  DrinkRemoval.holdDrinkRemoval(OLD, 'mine', ['mine']);
  await settle();
}

const join = () =>
  joinAndOpenSharedSession({code: 'ABC234'}, {leaveSessionId: OLD});

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  mockXhr.mockReset();
  answer({[JOIN_SHARED_SESSION]: JOIN_ANSWER});
  SequentialQueue.resetQueue();
  DrinkRemoval.forgetHeldDrinkRemoval();
  DSUtils.clearOngoingSessionCache();
  await Onyx.clear();
  await Onyx.multiSet({
    // Resolve NetworkStore readiness (it waits for SESSION + CREDENTIALS).
    [ONYXKEYS.SESSION]: {authToken: 'tok', userID: ME},
    [ONYXKEYS.CREDENTIALS]: {autoGeneratedLogin: 'x'},
    [ONYXKEYS.NETWORK]: {isOffline: false},
    [ONYXKEYS.PREFERENCES]: {drinks_to_units: DRINKS_TO_UNITS},
  });
  DSUtils.setLocalSessionCache(ONYXKEYS.ONGOING_SESSION_DATA, ownCopy(OLD));
  await Onyx.set(sharedKey(OLD), sharedSession(SAM));
  await Onyx.multiSet({
    [ONYXKEYS.ONGOING_SESSION_DATA]: ownCopy(OLD),
    [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {[ME]: {[OLD]: ownCopy(OLD)}},
  });
  await settle();
});

describe('joining while in another live shared session', () => {
  it('sends the drinks still waiting for it before the join', async () => {
    await logDrinkOffline();
    await backOnline();
    await join();

    expect(sent()).toEqual([OP.ADD_ENTRY, JOIN_SHARED_SESSION]);
    expect(sentData(WRITE_COMMANDS.SESSION_OP)).toMatchObject({
      sessionId: OLD,
    });
    expect(sentData(JOIN_SHARED_SESSION)).toMatchObject({leaveSessionId: OLD});
  });

  it('holds the join until the server has answered the last of them', async () => {
    let takeDrink: (value: unknown) => void = () => {};
    answer({
      [WRITE_COMMANDS.SESSION_OP]: new Promise(resolve => {
        takeDrink = resolve;
      }),
      [JOIN_SHARED_SESSION]: JOIN_ANSWER,
    });
    await logDrinkOffline();
    await backOnline();
    const joining = join();
    await settle();
    expect(sent()).toEqual([OP.ADD_ENTRY]);

    takeDrink({jsonCode: 200, onyxData: []});
    await joining;
    expect(sent()).toEqual([OP.ADD_ENTRY, JOIN_SHARED_SESSION]);
  });

  it('leaves nothing while they cannot get out', async () => {
    await logDrinkOffline();
    const before = await readOld();

    const error: unknown = await join().catch((caught: unknown) => caught);

    expect(getJoinErrorKind(error)).toBe('still_saving');
    expect(sent()).toEqual([]);
    expect(await readOld()).toEqual(before);
    expect(DS.hasPendingSessionWrite(OLD)).toBe(true);
  });

  it('lets a leave already on its way go first', async () => {
    await setOffline(true);
    SharedSessionOps.leaveSharedSession(OLD);
    await settle();
    await backOnline();
    await join();
    expect(sent()).toEqual([OP.LEAVE, JOIN_SHARED_SESSION]);
  });

  it('sends a removal that still waits for its undo before the join', async () => {
    await holdRemoval();
    expect(sent()).toEqual([]);
    await join();
    expect(sent()).toEqual([OP.DELETE_ENTRY, JOIN_SHARED_SESSION]);
    expect(sentData(WRITE_COMMANDS.SESSION_OP)).toMatchObject({
      sessionId: OLD,
      payload: {entryId: 'mine'},
    });
  });

  it('changes nothing about it when the join is refused', async () => {
    const before = await readOld();
    let refuse: (reason: Error) => void = () => {};
    answer({
      [JOIN_SHARED_SESSION]: new Promise((_resolve, reject) => {
        refuse = reject;
      }),
    });

    const joining = join().catch((caught: unknown) => caught);
    await settle();
    // Not on the way either: the user is in it until the server says so.
    expect(sent()).toEqual([JOIN_SHARED_SESSION]);
    expect(await readOld()).toEqual(before);

    refuse(new HttpsError({message: 'Session is full', status: '409'}));
    expect(getJoinErrorKind(await joining)).toBe('conflict');
    await settle();
    expect(await readOld()).toEqual(before);
  });

  it('puts the new one in the live buffer, and the old one in history', async () => {
    await logDrinkOffline();
    await backOnline();
    await expect(join()).resolves.toEqual({sessionId: NEW, isOpen: true});
    await settle();

    const old = await readOld();
    // Home, the live screen and the lock screen all go by the live buffer, and
    // the next tap by the cache in front of it.
    expect(old.live).toMatchObject({id: NEW, ongoing: true});
    expect(old.cached).toBeUndefined();
    expect(DSUtils.getDrinkingSessionData(NEW)).toMatchObject({id: NEW});
    expect(old.shared).toBeUndefined();
    expect(old.stored).toMatchObject({
      ongoing: false,
      member_status: 'left',
      end_time: START + 5000,
    });
    expect(Object.values(old.stored?.entries ?? {})).toMatchObject([
      {key: 'beer', count: 1},
    ]);

    // And the next drink goes to the new one.
    mockXhr.mockClear();
    DS.addSessionEntry(NEW, {
      drinkKey: 'wine',
      drinksToUnits: DRINKS_TO_UNITS,
    });
    await settle();
    expect(sentData(WRITE_COMMANDS.SESSION_OP)).toMatchObject({
      type: OP.ADD_ENTRY,
      sessionId: NEW,
    });
  });

  it('empties the live buffer when the new one is not live here', async () => {
    answer({
      [JOIN_SHARED_SESSION]: {
        ...JOIN_ANSWER,
        onyxData: [
          ...LEFT_OLD,
          {
            onyxMethod: Onyx.METHOD.MERGE,
            key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
            value: {[ME]: {[NEW]: ownCopy(NEW, {ongoing: false})}},
          },
        ],
      },
    });
    await expect(join()).resolves.toEqual({sessionId: NEW, isOpen: false});
    await settle();
    expect((await readOld()).live).toBeUndefined();
    expect(DSUtils.getDrinkingSessionData(OLD)).toBeUndefined();
  });

  it('keeps a solo session apart and still leaves the shared one', async () => {
    const SOLO = '-Nsolo';
    const solo = ownCopy(SOLO, {shared: undefined});
    DSUtils.setLocalSessionCache(ONYXKEYS.ONGOING_SESSION_DATA, solo);
    await Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, solo);
    await settle();
    const ownSession = {
      sessionId: SOLO,
      mode: CONST.SHARED_SESSION.OWN_SESSION_MODE.KEEP,
    };

    await joinAndOpenSharedSession(
      {code: 'ABC234'},
      {ownSession, leaveSessionId: OLD},
    );

    expect(sentData(JOIN_SHARED_SESSION)).toMatchObject({
      ownSession,
      leaveSessionId: OLD,
    });
    expect((await readOld()).live).toMatchObject({id: NEW});
  });
});

describe('sharing a solo session while in another live shared session', () => {
  const solo = ownCopy(NEW, {shared: undefined});
  const PROMOTED: OnyxUpdate[] = [
    ...LEFT_OLD,
    {
      onyxMethod: Onyx.METHOD.MERGE,
      key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
      value: {[ME]: {[NEW]: ownCopy(NEW)}},
    },
  ];

  beforeEach(async () => {
    // Logged in the shared one, before the user went on by themself.
    await logDrinkOffline();
    DSUtils.setLocalSessionCache(ONYXKEYS.ONGOING_SESSION_DATA, solo);
    await Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, solo);
    await settle();
  });

  it('sends the waiting drinks before it fetches the code', async () => {
    answer({
      [GET_SESSION_JOIN_CODE]: {
        jsonCode: 200,
        joinCode: 'XYZ789',
        onyxData: PROMOTED,
      },
    });
    await backOnline();
    await expect(shareSession(NEW, OLD)).resolves.toBe('XYZ789');
    await settle();

    expect(sent()).toEqual([OP.ADD_ENTRY, GET_SESSION_JOIN_CODE]);
    expect(sentData(GET_SESSION_JOIN_CODE)).toMatchObject({
      sessionId: NEW,
      leaveSessionId: OLD,
    });
    const old = await readOld();
    expect(old.live).toMatchObject({id: NEW});
    expect(old.stored).toMatchObject({member_status: 'left', ongoing: false});
  });

  it('sends the waiting drinks before it invites anyone', async () => {
    answer({
      [INVITE_TO_SHARED_SESSION]: {
        jsonCode: 200,
        invites: {[KIM]: 'invited'},
        onyxData: PROMOTED,
      },
    });
    await backOnline();
    await expect(shareWithFriends(NEW, [KIM], OLD)).resolves.toEqual({
      [KIM]: 'invited',
    });

    expect(sent()).toEqual([OP.ADD_ENTRY, INVITE_TO_SHARED_SESSION]);
    expect(sentData(INVITE_TO_SHARED_SESSION)).toMatchObject({
      userIds: [KIM],
      leaveSessionId: OLD,
    });
  });

  it('shares nothing while they cannot get out', async () => {
    const codeError: unknown = await shareSession(NEW, OLD).catch(
      (caught: unknown) => caught,
    );
    const inviteError: unknown = await shareWithFriends(NEW, [KIM], OLD).catch(
      (caught: unknown) => caught,
    );
    expect(getJoinErrorKind(codeError)).toBe('still_saving');
    expect(getJoinErrorKind(inviteError)).toBe('still_saving');
    expect(sent()).toEqual([]);
  });
});

describe('leaving with a removal that still waits for its undo', () => {
  it('sends the removal before the leave', async () => {
    await holdRemoval();
    leaveSession(OLD);
    await settle();
    expect(sent()).toEqual([OP.DELETE_ENTRY, OP.LEAVE]);
  });

  it('sends it before the host hands the session on', async () => {
    const {members, ...hosted} = sharedSession(SAM);
    await holdRemoval({
      ...hosted,
      admin_uid: ME,
      members: {
        [ME]: {...members[ME], role: 'admin'},
        [SAM]: {...members[SAM], role: 'member'},
      },
    });
    leaveSession(OLD, SAM);
    await settle();
    expect(sent()).toEqual([OP.DELETE_ENTRY, OP.TRANSFER_ADMIN, OP.LEAVE]);
  });
});
