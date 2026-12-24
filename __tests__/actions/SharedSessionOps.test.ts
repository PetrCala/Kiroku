/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds/asserts Onyx directly to model what the device holds */

/**
 * The shared session ops of Sessions v2 W6b, end to end through the real
 * pipeline (`SharedSessionOps` -> `SessionOps` -> `API.write` ->
 * `SequentialQueue` -> middleware) with only the HTTP layer stubbed. What it
 * pins down is the app's side of RFC §6: what shows at once, what the server's
 * no takes back and leaves on record, and that no answer at all takes back
 * nothing.
 */
import Onyx from 'react-native-onyx';
import type {OnyxKey, OnyxUpdate} from 'react-native-onyx';
import HttpsError from '@libs/Errors/HttpsError';
import {WRITE_COMMANDS} from '@libs/API/types';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import {getLateDrinkOffer} from '@libs/LateDrinks';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import * as SessionHistory from '@libs/SessionHistory';
import {getClaimableCount} from '@libs/SharedSessionRights';
import * as DS from '@userActions/DrinkingSession';
import {discardLateDrinks, saveLateDrinks} from '@userActions/LateDrinks';
import * as PersistedRequests from '@userActions/PersistedRequests';
import * as SessionDelete from '@userActions/SessionDelete';
import {leaveSession} from '@userActions/SessionLeave';
import {openSharedSession} from '@userActions/SharedSession';
import * as SharedSessionOps from '@userActions/SharedSessionOps';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  SessionEntry,
  SessionOpRejection,
  SessionOpRejectionList,
  SharedSession,
  UserDrinkingSessionsList,
} from '@src/types/onyx';
import type {DrinkKey} from '@src/types/onyx/Drinks';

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
    untilSignOut: (promise: Promise<unknown>) => promise,
  },
}));

let mockAreSharedSessionsOn = true;
jest.mock('@libs/FeatureFlags', () => ({
  isEnabled: (flag: string) =>
    flag === 'SHARED_SESSIONS'
      ? mockAreSharedSessionsOn
      : flag === 'SESSION_OPS' || flag === 'SESSIONS_V2_SCHEMA',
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

jest.setTimeout(30000);

const ME = 'me';
const SAM = 'sam';
const KIM = 'kim';
const SESSION_ID = '-Nshared';
const OTHER_SESSION_ID = '-Nother';
const START = 1_700_000_000_000;
const SHARED_KEY =
  `${ONYXKEYS.COLLECTION.SHARED_SESSION}${SESSION_ID}` as const;
const CODE = CONST.SHARED_SESSION.OP_ERROR_CODE;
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

function drink(overrides: Partial<SessionEntry> = {}): SessionEntry {
  return {
    ts: START + 1000,
    key: 'beer',
    count: 1,
    source: 'phone',
    author_uid: ME,
    target_uid: ME,
    created_at: START + 1000,
    ...overrides,
  };
}

const MY_DRINK = drink();
const ROUND_DRINK = drink({
  ts: START + 2000,
  author_uid: SAM,
  round_id: '-Nround',
});
const SAMS_DRINK = drink({
  ts: START + 3000,
  author_uid: ME,
  target_uid: SAM,
});
const TABLE_DRINK = drink({
  ts: START + 4000,
  author_uid: SAM,
  target_uid: CONST.SHARED_SESSION.UNCLAIMED_TARGET,
});

/** The session as every member sees it. The user is its admin by default. */
function sharedSession(overrides: Partial<SharedSession> = {}): SharedSession {
  return {
    name: 'Friday',
    start_time: START,
    end_time: START,
    timezone: 'Europe/Prague',
    ongoing: true,
    admin_uid: ME,
    members: {
      [ME]: {role: 'admin', status: 'active', joined_at: 1},
      [SAM]: {role: 'member', status: 'active', joined_at: 2},
      [KIM]: {role: 'member', status: 'invited', invited_by: ME},
    },
    entries: {
      mine: MY_DRINK,
      round: ROUND_DRINK,
      sams: SAMS_DRINK,
      table: TABLE_DRINK,
    },
    ...overrides,
  } as SharedSession;
}

/** The user's own copy of it: the same session with only their drinks. */
function ownCopy(overrides: Partial<DrinkingSession> = {}): DrinkingSession {
  return {
    id: SESSION_ID,
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    name: 'Friday',
    start_time: START,
    end_time: START,
    blackout: false,
    note: '',
    timezone: 'Europe/Prague',
    type: CONST.SESSION.TYPES.LIVE,
    ongoing: true,
    shared: true,
    entries: {mine: MY_DRINK, round: ROUND_DRINK},
    ...overrides,
  };
}

const samAsAdmin: Partial<SharedSession> = {
  admin_uid: SAM,
  members: {
    [ME]: {role: 'member', status: 'active', joined_at: 1},
    [SAM]: {role: 'admin', status: 'active', joined_at: 2},
  },
};

/** What an action returns when it did something. */
function done<T>(result: T | undefined): T {
  if (result === undefined) {
    throw new Error('The action did nothing');
  }
  return result;
}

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

const readShared = () => readOnyx<SharedSession>(SHARED_KEY);
const readLive = () => readOnyx<DrinkingSession>(ONYXKEYS.ONGOING_SESSION_DATA);
async function readStored(): Promise<DrinkingSession | undefined> {
  const all = await readOnyx<UserDrinkingSessionsList>(
    ONYXKEYS.CACHED_DRINKING_SESSIONS,
  );
  return all?.[ME]?.[SESSION_ID];
}
/** The live session as the next tap reads it, before Onyx has a say. */
const readCache = () => DSUtils.getDrinkingSessionData(SESSION_ID);
async function readRejections(): Promise<SessionOpRejection[]> {
  const all = await readOnyx<SessionOpRejectionList>(
    ONYXKEYS.SESSION_OP_REJECTIONS,
  );
  return Object.values(all ?? {});
}

/** Everything the device holds about the session, to compare before and after. */
async function readAllCopies() {
  return {
    shared: await readShared(),
    stored: await readStored(),
    live: await readLive(),
  };
}

type SentOp = {
  opId: string;
  type: string;
  payload: Record<string, unknown>;
  sessionId: string;
};

function sentOps(): SentOp[] {
  return mockXhr.mock.calls
    .filter(([command]) => command === WRITE_COMMANDS.SESSION_OP)
    .map(([, data]: [string, SentOp]) => data);
}

function queuedOpTypes(): unknown[] {
  return PersistedRequests.getAll()
    .filter(request => request.command === WRITE_COMMANDS.SESSION_OP)
    .map(request => (request.data as SentOp).type);
}

/** The server says yes, with the changes it sends the caller. */
function accept(onyxData: OnyxUpdate[] = [], lastUpdateID?: number): void {
  mockXhr.mockImplementation(() =>
    Promise.resolve({
      jsonCode: 200,
      onyxData,
      ...(lastUpdateID !== undefined && {lastUpdateID}),
    }),
  );
}

/** A refusal as `HttpUtils` throws it. */
function refusal(
  status: number,
  code?: string,
  details: Record<string, unknown> = {},
): HttpsError {
  return new HttpsError({
    message: `HTTP ${status}`,
    status: String(status),
    data: {
      jsonCode: status,
      onyxData: [],
      message: 'No',
      ...(code && {code}),
      ...details,
    },
  });
}

function refuse(
  status: number,
  code?: string,
  details?: Record<string, unknown>,
): void {
  mockXhr.mockImplementation(() =>
    Promise.reject(refusal(status, code, details)),
  );
}

async function setOffline(isOffline: boolean): Promise<void> {
  await Onyx.merge(ONYXKEYS.NETWORK, {isOffline});
  await settle();
}

/** Let the queue send what it holds, and everything it answers land. */
async function goOnline(): Promise<void> {
  await setOffline(false);
  SequentialQueue.flush();
  await SequentialQueue.waitForIdle();
  await settle();
}

async function seed({
  shared = sharedSession(),
  stored = ownCopy(),
  live = ownCopy(),
}: {
  shared?: SharedSession | null;
  stored?: DrinkingSession | null;
  live?: DrinkingSession | null;
} = {}): Promise<void> {
  DSUtils.setLocalSessionCache(
    ONYXKEYS.ONGOING_SESSION_DATA,
    live ?? undefined,
  );
  await Onyx.multiSet({
    [SHARED_KEY]: shared,
    [ONYXKEYS.ONGOING_SESSION_DATA]: live,
    [ONYXKEYS.CACHED_DRINKING_SESSIONS]: stored
      ? {[ME]: {[SESSION_ID]: stored}}
      : null,
  });
  await settle();
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  mockAreSharedSessionsOn = true;
  mockPushIdCounter = 0;
  mockXhr.mockReset();
  accept();
  SequentialQueue.resetQueue();
  DSUtils.clearOngoingSessionCache();
  await Onyx.clear();
  await Onyx.multiSet({
    // Resolve NetworkStore readiness (it waits for SESSION + CREDENTIALS).
    [ONYXKEYS.SESSION]: {authToken: 'tok', userID: ME},
    [ONYXKEYS.CREDENTIALS]: {autoGeneratedLogin: 'x'},
    [ONYXKEYS.NETWORK]: {isOffline: true},
    [ONYXKEYS.PREFERENCES]: {drinks_to_units: DRINKS_TO_UNITS},
  });
  await settle();
  // Every test starts offline, so what shows before any answer can be told
  // from what the answer changes.
  await seed();
});

describe('a round', () => {
  it('shows for everyone at once and goes out as one op', async () => {
    const logged = done(
      SharedSessionOps.addRound(SESSION_ID, {
        drinkKey: 'wine',
        volume_ml: 200,
        unclaimedCount: 2,
      }),
    );
    await settle();

    // Two people in the session and two not here yet. The invited one isn't in
    // it, so nobody logs a drink for them.
    expect(logged.entryIds).toHaveLength(4);
    const {shared, stored, live} = await readAllCopies();
    const added = logged.entryIds.map(id => shared?.entries?.[id]);
    expect(added.map(entry => entry?.target_uid)).toEqual([
      ME,
      SAM,
      'unclaimed',
      'unclaimed',
    ]);
    added.forEach(entry =>
      expect(entry).toMatchObject({
        key: 'wine',
        count: 1,
        volume_ml: 200,
        author_uid: ME,
        round_id: logged.roundId,
        ts: logged.ts,
      }),
    );
    // Only the user's own counts for them, in history and on the live screen.
    const [mine, ...others] = logged.entryIds;
    expect(stored?.entries?.[mine]).toEqual(shared?.entries?.[mine]);
    expect(live?.entries?.[mine]).toEqual(shared?.entries?.[mine]);
    others.forEach(id => {
      expect(stored?.entries).not.toHaveProperty(id);
      expect(live?.entries).not.toHaveProperty(id);
    });

    await goOnline();
    expect(sentOps()).toHaveLength(1);
    expect(sentOps()[0]).toMatchObject({
      type: OP.ADD_ROUND,
      sessionId: SESSION_ID,
      payload: {
        round_id: logged.roundId,
        ts: logged.ts,
        key: 'wine',
        count: 1,
        source: 'phone',
        volume_ml: 200,
        entries: Object.fromEntries(
          logged.entryIds.map((id, index) => [id, added[index]?.target_uid]),
        ),
      },
    });
    expect(await readRejections()).toEqual([]);
  });

  it('is taken back whole when the server refuses it', async () => {
    const before = await readAllCopies();
    SharedSessionOps.addRound(SESSION_ID, {drinkKey: 'beer'});
    await settle();
    expect(await readAllCopies()).not.toEqual(before);

    refuse(CONST.HTTP_STATUS.PERMISSION_DENIED, CODE.NOT_MEMBER);
    await goOnline();

    expect(await readAllCopies()).toEqual(before);
    expect(await readRejections()).toMatchObject([
      {type: OP.ADD_ROUND, status: 460, code: CODE.NOT_MEMBER},
    ]);
  });

  it('never carries more drinks than the server takes', () => {
    const logged = done(
      SharedSessionOps.addRound(SESSION_ID, {
        drinkKey: 'beer',
        unclaimedCount: 60,
      }),
    );
    expect(logged.entryIds).toHaveLength(CONST.SHARED_SESSION.MAX_MEMBERS);
  });

  it("isn't logged past the user's own limit", async () => {
    expect(
      SharedSessionOps.addRound(SESSION_ID, {
        drinkKey: 'beer',
        amount: CONST.MAX_ALLOWED_UNITS,
      }),
    ).toBeUndefined();
    expect(queuedOpTypes()).toEqual([]);
  });

  it('can be undone, and a drink the server keeps comes back alone', async () => {
    const before = await readAllCopies();
    const logged = done(
      SharedSessionOps.addRound(SESSION_ID, {drinkKey: 'beer'}),
    );
    await settle();
    SharedSessionOps.removeSharedEntries(SESSION_ID, logged.entryIds);
    await settle();

    const [mine, sams] = logged.entryIds;
    let copies = await readAllCopies();
    expect(copies.shared?.entries?.[mine]?.deleted).toBe(true);
    expect(copies.shared?.entries?.[sams]?.deleted).toBe(true);
    expect(copies.live?.entries?.[mine]?.deleted).toBe(true);
    expect(copies.stored?.entries?.[mine]?.deleted).toBe(true);
    expect(copies.live?.entries).not.toHaveProperty(sams);

    mockXhr.mockImplementation((_command: string, data: SentOp) =>
      data.type === OP.DELETE_ENTRY && data.payload.entryId === sams
        ? Promise.reject(refusal(460, CODE.NOT_ALLOWED))
        : Promise.resolve({jsonCode: 200, onyxData: []}),
    );
    await goOnline();

    // Undone while the round itself was still waiting to go out: the server
    // hears of the drinks before it hears that they are gone.
    expect(sentOps().map(({type, payload}) => [type, payload.entryId])).toEqual(
      [
        [OP.ADD_ROUND, undefined],
        [OP.DELETE_ENTRY, mine],
        [OP.DELETE_ENTRY, sams],
      ],
    );
    copies = await readAllCopies();
    expect(copies.shared?.entries?.[mine]?.deleted).toBe(true);
    expect(copies.shared?.entries?.[sams]).toMatchObject({target_uid: SAM});
    expect(copies.shared?.entries?.[sams]).not.toHaveProperty('deleted');
    expect(copies.shared?.entries?.round).toEqual(
      before.shared?.entries?.round,
    );
    expect(await readRejections()).toMatchObject([
      {type: OP.DELETE_ENTRY, code: CODE.NOT_ALLOWED},
    ]);
  });
});

describe('a round undone before the server refused it', () => {
  it('leaves nothing behind and nothing to tell', async () => {
    const before = await readAllCopies();
    const {entryIds} = done(
      SharedSessionOps.addRound(SESSION_ID, {drinkKey: 'beer'}),
    );
    await settle();
    SharedSessionOps.removeSharedEntries(SESSION_ID, entryIds);
    await settle();
    mockXhr.mockImplementation((_command: string, {type}: SentOp) =>
      Promise.reject(
        type === OP.ADD_ROUND
          ? refusal(CONST.HTTP_STATUS.UNPROCESSABLE, CODE.OUTSIDE_WINDOW)
          : refusal(CONST.HTTP_STATUS.UNPROCESSABLE, CODE.NO_ENTRY),
      ),
    );
    await goOnline();

    expect(sentOps()).toHaveLength(1 + entryIds.length);
    expect(await readAllCopies()).toEqual(before);
    expect(readCache()).toEqual(before.live);
    expect(await readRejections()).toEqual([]);
  });

  it('is still on record when a drink of it was kept', async () => {
    const {entryIds} = done(
      SharedSessionOps.addRound(SESSION_ID, {drinkKey: 'beer'}),
    );
    await settle();
    SharedSessionOps.removeSharedEntries(SESSION_ID, entryIds.slice(1));
    await settle();
    refuse(CONST.HTTP_STATUS.UNPROCESSABLE, CODE.OUTSIDE_WINDOW);
    await goOnline();
    expect(await readRejections()).toContainEqual(
      expect.objectContaining({type: OP.ADD_ROUND, code: CODE.OUTSIDE_WINDOW}),
    );
  });
});

describe('a drink nobody has claimed yet', () => {
  it("counts for the table and not for the user's own copies", async () => {
    const before = await readAllCopies();
    const logged = done(
      SharedSessionOps.addUnclaimedDrink(SESSION_ID, {
        drinkKey: 'cocktail',
      }),
    );
    await settle();

    const after = await readAllCopies();
    expect(after.shared?.entries?.[logged.entryId]).toMatchObject({
      key: 'cocktail',
      author_uid: ME,
      target_uid: 'unclaimed',
    });
    expect(after.stored).toEqual(before.stored);
    expect(after.live).toEqual(before.live);

    refuse(CONST.HTTP_STATUS.UNPROCESSABLE);
    await goOnline();
    expect(sentOps()[0]).toMatchObject({
      type: OP.ADD_ENTRY,
      payload: {entryId: logged.entryId, target_uid: 'unclaimed'},
    });
    expect(await readAllCopies()).toEqual(before);
  });
});

describe('a drink that arrives after the session has ended', () => {
  it('outside its times is taken back, with the times it still takes and the drink', async () => {
    const before = await readAllCopies();
    const window = {start: START, end: START + 43_200_000};
    const added = done(
      DS.addSessionEntry(SESSION_ID, {
        drinkKey: 'beer',
        drinksToUnits: DRINKS_TO_UNITS,
        ts: START - 5000,
      }),
    );
    await settle();
    expect((await readLive())?.entries).toHaveProperty(added.entryId);

    refuse(CONST.HTTP_STATUS.UNPROCESSABLE, CODE.OUTSIDE_WINDOW, {window});
    await goOnline();

    expect(await readAllCopies()).toEqual(before);
    expect(await readRejections()).toMatchObject([
      {
        sessionId: SESSION_ID,
        type: OP.ADD_ENTRY,
        status: 422,
        code: CODE.OUTSIDE_WINDOW,
        window,
        payload: {entryId: added.entryId, key: 'beer', ts: START - 5000},
      },
    ]);
  });

  it("leaves no trace in another session's live buffer", async () => {
    DS.addSessionEntry(SESSION_ID, {
      drinkKey: 'beer',
      drinksToUnits: DRINKS_TO_UNITS,
    });
    await settle();
    const other = ownCopy({id: OTHER_SESSION_ID, entries: {}});
    delete other.shared;
    await Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, other);
    await settle();

    refuse(CONST.HTTP_STATUS.UNPROCESSABLE, CODE.OUTSIDE_WINDOW);
    await goOnline();
    expect(await readLive()).toEqual(other);
  });

  it('leaves no fragment in an empty live buffer', async () => {
    DS.addSessionEntry(SESSION_ID, {
      drinkKey: 'beer',
      drinksToUnits: DRINKS_TO_UNITS,
    });
    await settle();
    await Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, null);
    await settle();

    refuse(CONST.HTTP_STATUS.UNPROCESSABLE, CODE.OUTSIDE_WINDOW);
    await goOnline();
    expect(await readLive()).toBeUndefined();
  });
});

describe('a drink the host deletes while its author is changing it', () => {
  it('is deleted on the live screen too, not back as it was', async () => {
    DS.editSessionEntry(SESSION_ID, 'mine', {count: 3});
    await settle();
    expect((await readLive())?.entries?.mine?.count).toBe(3);

    // The answer comes before the news of the deletion.
    refuse(CONST.HTTP_STATUS.UNPROCESSABLE, CODE.ENTRY_DELETED);
    await goOnline();

    const live = await readLive();
    expect(sentOps()[0]).toMatchObject({
      type: OP.EDIT_ENTRY,
      payload: {entryId: 'mine', count: 3},
    });
    expect(live?.entries?.mine).toMatchObject({count: 1, deleted: true});
    expect(live?.entries?.round).toEqual(ROUND_DRINK);
    expect(await readRejections()).toMatchObject([
      {type: OP.EDIT_ENTRY, status: 422, code: CODE.ENTRY_DELETED},
    ]);
  });

  it('stays deleted when the news of it came first', async () => {
    DS.editSessionEntry(SESSION_ID, 'mine', {count: 3});
    await settle();
    await Onyx.merge(SHARED_KEY, {
      entries: {mine: {deleted: true, edited_at: START + 9000}},
    });
    await settle();
    refuse(CONST.HTTP_STATUS.UNPROCESSABLE, CODE.ENTRY_DELETED);
    await goOnline();
    const {shared, live} = await readAllCopies();
    expect(shared?.entries?.mine.deleted).toBe(true);
    expect(live?.entries?.mine.deleted).toBe(true);
  });
});

describe('declining a drink', () => {
  it('hands it back to the table at once', async () => {
    SharedSessionOps.declineEntry(SESSION_ID, 'round');
    await settle();

    const {shared, stored, live} = await readAllCopies();
    expect(shared?.entries?.round).toMatchObject({
      target_uid: 'unclaimed',
      declined: true,
      round_id: '-Nround',
    });
    expect(stored?.entries).toEqual({mine: MY_DRINK});
    expect(live?.entries).toEqual({mine: MY_DRINK});

    await goOnline();
    expect(sentOps()).toMatchObject([
      {type: OP.DECLINE_ENTRY, payload: {entryId: 'round'}},
    ]);
  });

  it('works on a drink the user has just logged for themself, and claiming takes it back', async () => {
    const {entryId} = done(
      DS.addSessionEntry(SESSION_ID, {
        drinkKey: 'beer',
        drinksToUnits: DRINKS_TO_UNITS,
      }),
    );
    await settle();
    SharedSessionOps.declineEntry(SESSION_ID, entryId);
    await settle();
    let copies = await readAllCopies();
    expect(copies.shared?.entries?.[entryId]).toMatchObject({
      author_uid: ME,
      target_uid: 'unclaimed',
      declined: true,
    });
    expect(copies.live?.entries).not.toHaveProperty(entryId);

    SharedSessionOps.claimEntries(SESSION_ID, [entryId]);
    await settle();
    copies = await readAllCopies();
    expect(copies.shared?.entries?.[entryId]?.target_uid).toBe(ME);
    expect(copies.live?.entries?.[entryId]?.target_uid).toBe(ME);

    await goOnline();
    expect(sentOps().map(({type}) => type)).toEqual([
      OP.ADD_ENTRY,
      OP.DECLINE_ENTRY,
      OP.CLAIM_ENTRY,
    ]);
    copies = await readAllCopies();
    expect(copies.shared?.entries?.[entryId]?.target_uid).toBe(ME);
    expect(copies.live?.entries?.[entryId]?.target_uid).toBe(ME);
  });

  it('gives it back to the user when the server refuses', async () => {
    const before = await readAllCopies();
    SharedSessionOps.declineEntry(SESSION_ID, 'round');
    await settle();
    refuse(CONST.HTTP_STATUS.PERMISSION_DENIED, CODE.NOT_MEMBER);
    await goOnline();

    expect(await readAllCopies()).toEqual(before);
    expect(await readRejections()).toMatchObject([
      {type: OP.DECLINE_ENTRY, status: 460, code: CODE.NOT_MEMBER},
    ]);
  });

  it("doesn't give back a drink that has been deleted", async () => {
    SharedSessionOps.declineEntry(SESSION_ID, 'round');
    await settle();
    refuse(CONST.HTTP_STATUS.UNPROCESSABLE, CODE.ENTRY_DELETED);
    await goOnline();

    const {shared, stored, live} = await readAllCopies();
    [shared, stored, live].forEach(copy =>
      expect(copy?.entries?.round).toMatchObject({
        target_uid: ME,
        deleted: true,
      }),
    );
  });

  it("doesn't give back a drink the server says isn't theirs", async () => {
    SharedSessionOps.declineEntry(SESSION_ID, 'round');
    await settle();
    refuse(CONST.HTTP_STATUS.PERMISSION_DENIED, CODE.NOT_TARGET);
    await goOnline();

    const {shared, stored, live} = await readAllCopies();
    expect(shared?.entries?.round?.target_uid).toBe('unclaimed');
    expect(stored?.entries).not.toHaveProperty('round');
    expect(live?.entries).not.toHaveProperty('round');
  });

  it("isn't offered for someone else's drink", () => {
    SharedSessionOps.declineEntry(SESSION_ID, 'sams');
    expect(queuedOpTypes()).toEqual([]);
  });
});

describe('claiming a drink', () => {
  it('makes it the user’s at once, one op each', async () => {
    await seed({
      shared: sharedSession({
        entries: {
          table: TABLE_DRINK,
          declined: {...TABLE_DRINK, declined: true},
          sams: SAMS_DRINK,
        },
      }),
    });
    SharedSessionOps.claimEntries(SESSION_ID, ['table', 'declined', 'sams']);
    await settle();

    const {shared, stored, live} = await readAllCopies();
    for (const id of ['table', 'declined']) {
      expect(shared?.entries?.[id].target_uid).toBe(ME);
      expect(shared?.entries?.[id]).not.toHaveProperty('declined');
      expect(stored?.entries?.[id]).toEqual(shared?.entries?.[id]);
      expect(live?.entries?.[id]).toEqual(shared?.entries?.[id]);
    }
    await goOnline();
    expect(sentOps().map(({type, payload}) => [type, payload])).toEqual([
      [OP.CLAIM_ENTRY, {entryId: 'table'}],
      [OP.CLAIM_ENTRY, {entryId: 'declined'}],
    ]);
  });

  it('that someone else got first goes to them, on record', async () => {
    const before = await readAllCopies();
    SharedSessionOps.claimEntries(SESSION_ID, ['table']);
    await settle();
    refuse(CONST.HTTP_STATUS.CONFLICT, CODE.ALREADY_CLAIMED, {claimed_by: SAM});
    await goOnline();

    const {shared, stored, live} = await readAllCopies();
    expect(shared?.entries?.table).toEqual({...TABLE_DRINK, target_uid: SAM});
    expect(stored).toEqual(before.stored);
    expect(live).toEqual(before.live);
    expect(await readRejections()).toMatchObject([
      {
        sessionId: SESSION_ID,
        type: OP.CLAIM_ENTRY,
        status: 409,
        code: CODE.ALREADY_CLAIMED,
        claimed_by: SAM,
      },
    ]);
  });

  it("doesn't undo past the winner's claim when that arrives first", async () => {
    SharedSessionOps.claimEntries(SESSION_ID, ['table']);
    await settle();
    // Sam's claim reaches every member's phone on its own.
    const samsClaim = {target_uid: SAM, edited_at: START + 9000};
    await Onyx.merge(SHARED_KEY, {entries: {table: samsClaim}});
    await settle();
    refuse(CONST.HTTP_STATUS.CONFLICT, CODE.ALREADY_CLAIMED, {claimed_by: SAM});
    await goOnline();

    const {shared, stored, live} = await readAllCopies();
    expect(shared?.entries?.table).toEqual({...TABLE_DRINK, ...samsClaim});
    expect(stored?.entries).not.toHaveProperty('table');
    expect(live?.entries).not.toHaveProperty('table');
  });

  it.each([
    ['before', true],
    ['after', false],
  ])(
    'leaves a declined drink with whoever got it, told %s the answer',
    async (_when, isToldFirst) => {
      const samsClaim = {
        target_uid: SAM,
        declined: null,
        edited_at: START + 9000,
      };
      await seed({
        shared: sharedSession({
          entries: {table: {...TABLE_DRINK, declined: true}},
        }),
      });
      SharedSessionOps.claimEntries(SESSION_ID, ['table']);
      await settle();
      if (isToldFirst) {
        await Onyx.merge(SHARED_KEY, {entries: {table: samsClaim}});
        await settle();
      }
      refuse(CONST.HTTP_STATUS.CONFLICT, CODE.ALREADY_CLAIMED, {
        claimed_by: SAM,
      });
      await goOnline();

      const {shared, live} = await readAllCopies();
      expect(shared?.entries?.table?.target_uid).toBe(SAM);
      expect(shared?.entries?.table).not.toHaveProperty('declined');
      expect(live?.entries).not.toHaveProperty('table');
    },
  );

  it('puts a declined drink back as declined when nobody got it', async () => {
    const declined: SessionEntry = {...TABLE_DRINK, declined: true};
    await seed({shared: sharedSession({entries: {table: declined}})});
    SharedSessionOps.claimEntries(SESSION_ID, ['table']);
    await settle();
    refuse(CONST.HTTP_STATUS.PERMISSION_DENIED, CODE.NOT_MEMBER);
    await goOnline();
    expect((await readShared())?.entries?.table).toEqual(declined);
  });

  it('works on a session that has ended, from history alone', async () => {
    await seed({
      shared: sharedSession({ongoing: false}),
      stored: ownCopy({ongoing: false}),
      live: null,
    });
    SharedSessionOps.claimEntries(SESSION_ID, ['table']);
    await settle();
    const {stored, live} = await readAllCopies();
    expect(stored?.entries?.table?.target_uid).toBe(ME);
    expect(live).toBeUndefined();
  });
});

describe('editing a drink logged for someone else', () => {
  it('changes only what was edited, and goes back on a refusal', async () => {
    const before = await readAllCopies();
    SharedSessionOps.editSharedEntry(SESSION_ID, 'sams', {
      count: 2,
      drinkKey: 'wine',
    });
    await settle();
    let copies = await readAllCopies();
    expect(copies.shared?.entries?.sams).toMatchObject({
      count: 2,
      key: 'wine',
      target_uid: SAM,
    });
    expect(copies.stored).toEqual(before.stored);
    expect(copies.live).toEqual(before.live);

    // Sam hands it back while the edit is on its way: that stands.
    await Onyx.merge(SHARED_KEY, {
      entries: {sams: {target_uid: 'unclaimed', declined: true}},
    });
    refuse(CONST.HTTP_STATUS.PERMISSION_DENIED, CODE.NOT_ALLOWED);
    await goOnline();
    copies = await readAllCopies();
    expect(sentOps()[0]).toMatchObject({
      type: OP.EDIT_ENTRY,
      payload: {entryId: 'sams', count: 2, key: 'wine'},
    });
    expect(copies.shared?.entries?.sams).toEqual({
      ...SAMS_DRINK,
      target_uid: 'unclaimed',
      declined: true,
    });
  });

  it("builds on an edit of the user's own drink that is still on its way", async () => {
    DS.editSessionEntry(SESSION_ID, 'mine', {count: 3});
    await settle();
    // One is what the shared session still says, and not what was asked for.
    SharedSessionOps.editSharedEntry(SESSION_ID, 'mine', {count: 1});
    await settle();
    await goOnline();
    expect(sentOps().at(-1)).toMatchObject({
      type: OP.EDIT_ENTRY,
      payload: {entryId: 'mine', count: 1},
    });
    expect((await readLive())?.entries?.mine?.count).toBe(1);
  });

  it('goes back in one piece when two edits went out as one', async () => {
    const before = await readAllCopies();
    SharedSessionOps.editSharedEntry(SESSION_ID, 'sams', {count: 2});
    await settle();
    SharedSessionOps.editSharedEntry(SESSION_ID, 'sams', {count: 3});
    await settle();
    expect(queuedOpTypes()).toEqual([OP.EDIT_ENTRY]);
    refuse(CONST.HTTP_STATUS.PERMISSION_DENIED, CODE.NOT_ALLOWED);
    await goOnline();
    expect(await readAllCopies()).toEqual(before);
  });
});

describe('a drink someone else poured for the user', () => {
  it('is theirs to take out, also when they are not the host', async () => {
    await seed({shared: sharedSession(samAsAdmin)});
    SharedSessionOps.removeSharedEntries(SESSION_ID, ['round']);
    await settle();
    const {shared, stored, live} = await readAllCopies();
    [shared, stored, live, readCache()].forEach(copy =>
      expect(copy?.entries?.round).toMatchObject({
        author_uid: SAM,
        deleted: true,
      }),
    );
    await goOnline();
    expect(sentOps()).toMatchObject([
      {type: OP.DELETE_ENTRY, payload: {entryId: 'round'}},
    ]);
  });
});

describe('leaving', () => {
  const leaveAnswer: OnyxUpdate[] = [
    {onyxMethod: Onyx.METHOD.SET, key: SHARED_KEY, value: null},
    {
      onyxMethod: Onyx.METHOD.MERGE,
      key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
      value: {
        [ME]: {
          [SESSION_ID]: {
            member_status: 'left',
            ongoing: false,
            end_time: START + 5000,
          },
        },
      } as unknown as UserDrinkingSessionsList,
    },
  ];

  it('is only marked until the server confirms it, then the session is history', async () => {
    const before = await readAllCopies();
    SharedSessionOps.leaveSharedSession(SESSION_ID);
    await settle();

    let copies = await readAllCopies();
    expect(copies.shared).toEqual({
      ...before.shared,
      members: {
        ...before.shared?.members,
        [ME]: {...before.shared?.members[ME], pending_removal: true},
      },
    });
    expect(copies.stored).toEqual(before.stored);
    expect(copies.live).toEqual(before.live);

    accept(leaveAnswer);
    await goOnline();
    copies = await readAllCopies();
    expect(sentOps()).toMatchObject([{type: OP.LEAVE, payload: {}}]);
    expect(copies.shared).toBeUndefined();
    expect(copies.stored).toMatchObject({
      member_status: 'left',
      ongoing: false,
      end_time: START + 5000,
      entries: before.stored?.entries,
    });
    expect(copies.live).toBeUndefined();
  });

  it('is unmarked when the server refuses it', async () => {
    const before = await readAllCopies();
    SharedSessionOps.leaveSharedSession(SESSION_ID);
    await settle();
    refuse(CONST.HTTP_STATUS.UNPROCESSABLE, CODE.SESSION_ENDED);
    await goOnline();

    expect(await readAllCopies()).toEqual(before);
    expect(await readRejections()).toMatchObject([
      {type: OP.LEAVE, status: 422, code: CODE.SESSION_ENDED},
    ]);
  });

  it('leaves alone a session started while it was on its way', async () => {
    SharedSessionOps.leaveSharedSession(SESSION_ID);
    await settle();
    const other = ownCopy({id: OTHER_SESSION_ID, entries: {}});
    delete other.shared;
    await Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, other);
    await settle();

    accept(leaveAnswer);
    await goOnline();
    expect(await readLive()).toEqual(other);
  });

  it('goes out once, after the drinks logged before it', async () => {
    DS.addSessionEntry(SESSION_ID, {
      drinkKey: 'beer',
      drinksToUnits: DRINKS_TO_UNITS,
    });
    await settle();
    SharedSessionOps.leaveSharedSession(SESSION_ID);
    await settle();
    SharedSessionOps.leaveSharedSession(SESSION_ID);
    await settle();
    expect(queuedOpTypes()).toEqual([OP.ADD_ENTRY, OP.LEAVE]);
  });
});

describe('the host leaving', () => {
  const left = [
    {onyxMethod: Onyx.METHOD.SET, key: SHARED_KEY, value: null},
  ] as OnyxUpdate[];

  it('hands the session to whoever they picked, then leaves', async () => {
    leaveSession(SESSION_ID, SAM);
    await settle();
    expect(queuedOpTypes()).toEqual([OP.TRANSFER_ADMIN, OP.LEAVE]);
    const shared = await readShared();
    expect(shared?.admin_uid).toBe(SAM);
    expect(shared?.members[ME].pending_removal).toBe(true);

    accept(left);
    await goOnline();
    expect(sentOps()).toMatchObject([
      {type: OP.TRANSFER_ADMIN, payload: {uid: SAM}},
      {type: OP.LEAVE, payload: {}},
    ]);
    expect(await readShared()).toBeUndefined();
    expect(await readLive()).toBeUndefined();
    expect(await readStored()).toMatchObject({
      member_status: 'left',
      ongoing: false,
    });
  });

  it('still leaves when the one they picked is gone, and the server picks', async () => {
    leaveSession(SESSION_ID, SAM);
    await settle();
    mockXhr.mockImplementation((_command: string, data: SentOp) =>
      data.type === OP.TRANSFER_ADMIN
        ? Promise.reject(
            refusal(CONST.HTTP_STATUS.UNPROCESSABLE, CODE.BAD_TARGET),
          )
        : Promise.resolve({jsonCode: 200, onyxData: left}),
    );
    await goOnline();
    expect(sentOps().map(({type}) => type)).toEqual([
      OP.TRANSFER_ADMIN,
      OP.LEAVE,
    ]);
    expect(await readLive()).toBeUndefined();
    expect(await readStored()).toMatchObject({member_status: 'left'});
  });

  it('is the host again when the server refuses both', async () => {
    const before = await readAllCopies();
    leaveSession(SESSION_ID, SAM);
    await settle();
    refuse(CONST.HTTP_STATUS.UNPROCESSABLE, CODE.SESSION_ENDED);
    await goOnline();
    expect(await readAllCopies()).toEqual(before);
  });

  it('hands it to nobody when they are the last one there', async () => {
    leaveSession(SESSION_ID);
    await settle();
    expect(queuedOpTypes()).toEqual([OP.LEAVE]);
  });
});

describe('a new name or new times from the host', () => {
  it('reach the live session of everyone in it', async () => {
    await seed({shared: sharedSession(samAsAdmin)});
    // Once this device has written to the session, a snapshot no longer
    // replaces the live buffer.
    DS.addSessionEntry(SESSION_ID, {
      drinkKey: 'beer',
      drinksToUnits: DRINKS_TO_UNITS,
    });
    await settle();
    const entries = (await readLive())?.entries;

    await Onyx.merge(SHARED_KEY, {
      name: 'Pub quiz',
      start_time: START - 1000,
    });
    await settle();
    // They wait for what the user did meanwhile to land.
    expect((await readLive())?.name).toBe('Friday');
    await goOnline();
    expect(await readLive()).toMatchObject({
      name: 'Pub quiz',
      start_time: START - 1000,
      timezone: 'Europe/Prague',
    });
    expect((await readLive())?.entries).toEqual(entries);
    // The next tap builds on them too, and doesn't put the old ones back.
    expect(readCache()).toMatchObject({
      name: 'Pub quiz',
      start_time: START - 1000,
    });
  });

  it('take a name away as well', async () => {
    await seed({shared: sharedSession(samAsAdmin)});
    await Onyx.merge(SHARED_KEY, {name: null});
    await settle();
    expect((await readLive())?.name).toBeUndefined();
    expect(readCache()?.name).toBeUndefined();
  });

  it("don't undo the host's own rename while it is on its way", async () => {
    DS.updateSessionName(SESSION_ID, ownCopy(), 'Pub quiz');
    await settle();
    expect((await readLive())?.name).toBe('Pub quiz');
    expect((await readShared())?.name).toBe('Pub quiz');
    expect(readCache()?.name).toBe('Pub quiz');
  });
});

describe('being removed by the host', () => {
  it('closes the live session here, and keeps it in history', async () => {
    await Onyx.multiSet({
      [SHARED_KEY]: null,
      [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {
        [ME]: {
          [SESSION_ID]: ownCopy({ongoing: false, member_status: 'removed'}),
        },
      },
    });
    await settle();
    expect(await readLive()).toBeUndefined();
    expect((await readStored())?.entries).toEqual(ownCopy().entries);
  });

  it('waits for the drinks still on their way', async () => {
    DS.addSessionEntry(SESSION_ID, {
      drinkKey: 'beer',
      drinksToUnits: DRINKS_TO_UNITS,
    });
    await settle();
    await Onyx.multiSet({
      [SHARED_KEY]: null,
      [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {
        [ME]: {
          [SESSION_ID]: ownCopy({ongoing: false, member_status: 'removed'}),
        },
      },
    });
    await settle();
    expect((await readLive())?.id).toBe(SESSION_ID);

    refuse(CONST.HTTP_STATUS.PERMISSION_DENIED, CODE.NOT_MEMBER);
    await goOnline();
    expect(await readLive()).toBeUndefined();
    expect(await readRejections()).toMatchObject([
      {type: OP.ADD_ENTRY, status: 460, code: CODE.NOT_MEMBER},
    ]);
  });
});

describe('removing a member', () => {
  it('is only marked until the server confirms it', async () => {
    const before = await readAllCopies();
    SharedSessionOps.removeSessionMember(SESSION_ID, SAM);
    await settle();
    expect((await readShared())?.members[SAM]).toEqual({
      ...before.shared?.members[SAM],
      pending_removal: true,
    });

    await goOnline();
    expect(sentOps()).toMatchObject([
      {type: OP.REMOVE_MEMBER, payload: {uid: SAM}},
    ]);
    const after = await readShared();
    expect(after?.members[SAM]).toEqual({
      ...before.shared?.members[SAM],
      status: 'removed',
    });
    // Their drinks are their history, and stay in the session's.
    expect(after?.entries).toEqual(before.shared?.entries);
  });

  it('is unmarked when the server refuses it', async () => {
    const before = await readAllCopies();
    SharedSessionOps.removeSessionMember(SESSION_ID, SAM);
    await settle();
    refuse(CONST.HTTP_STATUS.PERMISSION_DENIED, CODE.NOT_ADMIN);
    await goOnline();
    expect(await readAllCopies()).toEqual(before);
    expect(await readRejections()).toMatchObject([
      {type: OP.REMOVE_MEMBER, status: 460, code: CODE.NOT_ADMIN},
    ]);
  });

  it('takes back an invite without a trace', async () => {
    SharedSessionOps.removeSessionMember(SESSION_ID, KIM);
    await goOnline();
    expect((await readShared())?.members).not.toHaveProperty(KIM);
  });

  it("is the admin's alone, and never of themself", async () => {
    SharedSessionOps.removeSessionMember(SESSION_ID, ME);
    await seed({shared: sharedSession(samAsAdmin)});
    SharedSessionOps.removeSessionMember(SESSION_ID, SAM);
    expect(queuedOpTypes()).toEqual([]);
  });
});

describe('an admin op from someone who is no longer the admin', () => {
  async function refuseAsStaleAdmin(): Promise<void> {
    refuse(CONST.HTTP_STATUS.PERMISSION_DENIED, CODE.NOT_ADMIN);
    await goOnline();
  }

  it('rolls back a handover', async () => {
    const before = await readAllCopies();
    SharedSessionOps.transferSessionAdmin(SESSION_ID, SAM);
    await settle();
    expect(await readShared()).toMatchObject({
      admin_uid: SAM,
      members: {[ME]: {role: 'member'}, [SAM]: {role: 'admin'}},
    });
    await refuseAsStaleAdmin();
    expect(sentOps()[0]).toMatchObject({
      type: OP.TRANSFER_ADMIN,
      payload: {uid: SAM},
    });
    expect(await readAllCopies()).toEqual(before);
    expect(await readRejections()).toMatchObject([
      {type: OP.TRANSFER_ADMIN, status: 460, code: CODE.NOT_ADMIN},
    ]);
  });

  it("doesn't undo a handover past the one that really happened", async () => {
    const withKim = sharedSession();
    withKim.members[KIM] = {role: 'member', status: 'active', joined_at: 3};
    await seed({shared: withKim});
    SharedSessionOps.transferSessionAdmin(SESSION_ID, SAM);
    await settle();
    // The user's other phone had already made Kim the host.
    await Onyx.merge(SHARED_KEY, {
      admin_uid: KIM,
      members: {[ME]: {role: 'member'}, [KIM]: {role: 'admin'}},
    });
    await settle();
    await refuseAsStaleAdmin();
    expect(await readShared()).toMatchObject({
      admin_uid: KIM,
      members: {
        [ME]: {role: 'member'},
        [SAM]: {role: 'member'},
        [KIM]: {role: 'admin'},
      },
    });
  });

  it('rolls back who may invite', async () => {
    const before = await readAllCopies();
    SharedSessionOps.setMembersCanInvite(SESSION_ID, false);
    await settle();
    expect((await readShared())?.members_can_invite).toBe(false);
    await refuseAsStaleAdmin();
    expect(sentOps()[0]).toMatchObject({
      type: OP.SET_MEMBERS_CAN_INVITE,
      payload: {members_can_invite: false},
    });
    expect(await readAllCopies()).toEqual(before);
  });

  it('rolls back a new name, for everyone and for the user', async () => {
    const before = await readAllCopies();
    DS.updateSessionName(SESSION_ID, ownCopy(), 'Saturday');
    await settle();
    let copies = await readAllCopies();
    expect(copies.shared?.name).toBe('Saturday');
    expect(copies.live?.name).toBe('Saturday');
    await refuseAsStaleAdmin();
    copies = await readAllCopies();
    expect(sentOps()[0]).toMatchObject({
      type: OP.RENAME,
      payload: {name: 'Saturday'},
    });
    expect(copies).toEqual(before);
    expect(await readRejections()).toMatchObject([
      {type: OP.RENAME, status: 460, code: CODE.NOT_ADMIN},
    ]);
  });

  it('keeps the name the new host gave it', async () => {
    DS.updateSessionName(SESSION_ID, ownCopy(), 'Saturday');
    await settle();
    await Onyx.merge(SHARED_KEY, {name: "Sam's"});
    await settle();
    await refuseAsStaleAdmin();
    expect((await readShared())?.name).toBe("Sam's");
  });

  it('rolls back new times', async () => {
    const before = await readAllCopies();
    DS.setSessionTimes(SESSION_ID, START - 60_000, START);
    await settle();
    expect((await readShared())?.start_time).toBe(START - 60_000);
    expect((await readLive())?.start_time).toBe(START - 60_000);
    await refuseAsStaleAdmin();
    expect(sentOps()[0]).toMatchObject({
      type: OP.SET_TIMES,
      payload: {start_time: START - 60_000, end_time: START},
    });
    expect(await readAllCopies()).toEqual(before);
  });
});

describe('the name and the times', () => {
  it("aren't a member's to change", async () => {
    await seed({shared: sharedSession(samAsAdmin)});
    const before = await readAllCopies();
    DS.updateSessionName(SESSION_ID, ownCopy(), 'Saturday');
    DS.setSessionTimes(SESSION_ID, START - 60_000, START);
    await settle();
    expect(queuedOpTypes()).toEqual([]);
    expect(await readAllCopies()).toEqual(before);
  });
});

describe("deleting the user's copy", () => {
  const ended = {
    shared: sharedSession({ongoing: false}),
    stored: ownCopy({ongoing: false}),
    live: null,
  };

  it('takes it out of history at once, and for good on a yes', async () => {
    await seed(ended);
    await Onyx.merge(
      `${ONYXKEYS.COLLECTION.SESSION_LOCATIONS}${SESSION_ID}`,
      {},
    );
    SharedSessionOps.deleteSharedSessionCopy(SESSION_ID);
    await settle();
    expect(await readStored()).toBeUndefined();
    // The others' session is not the user's to hide before the server says so.
    expect(await readShared()).toEqual(ended.shared);

    await goOnline();
    expect(sentOps()).toMatchObject([{type: OP.DELETE_COPY, payload: {}}]);
    expect(await readStored()).toBeUndefined();
    expect(await readShared()).toBeUndefined();
  });

  it('brings it back when the server refuses', async () => {
    await seed(ended);
    const before = await readAllCopies();
    SharedSessionOps.deleteSharedSessionCopy(SESSION_ID);
    await settle();
    refuse(CONST.HTTP_STATUS.PERMISSION_DENIED, CODE.NOT_MEMBER);
    await goOnline();
    expect(await readAllCopies()).toEqual(before);
    expect(await readRejections()).toMatchObject([
      {type: OP.DELETE_COPY, status: 460, code: CODE.NOT_MEMBER},
    ]);
  });

  it('leaves a session that is still running, and comes back to it on a refusal', async () => {
    const before = await readAllCopies();
    SharedSessionOps.deleteSharedSessionCopy(SESSION_ID);
    await settle();
    const {shared, stored, live} = await readAllCopies();
    expect(shared?.members[ME].pending_removal).toBe(true);
    expect(stored).toBeUndefined();
    expect(live).toBeUndefined();

    refuse(CONST.HTTP_STATUS.PERMISSION_DENIED, CODE.NOT_MEMBER);
    await goOnline();
    expect(await readAllCopies()).toEqual(before);
  });

  it('can be undone for a few seconds first, like any session', async () => {
    const before = await readAllCopies();
    SessionDelete.holdSessionDelete(SESSION_ID, ownCopy());
    await settle();
    expect(queuedOpTypes()).toEqual([]);
    expect(await readLive()).toBeUndefined();
    SessionDelete.undoSessionDelete();
    await settle();
    expect(await readAllCopies()).toEqual(before);

    SessionDelete.holdSessionDelete(SESSION_ID, ownCopy());
    await settle();
    SessionDelete.sendHeldSessionDelete();
    await settle();
    expect(queuedOpTypes()).toEqual([OP.DELETE_COPY]);
    expect(await readStored()).toBeUndefined();
  });
});

describe('no answer from the server', () => {
  it('keeps the op queued, its change on screen and nothing on record', async () => {
    SharedSessionOps.claimEntries(SESSION_ID, ['table']);
    SharedSessionOps.leaveSharedSession(SESSION_ID);
    await settle();
    const before = await readAllCopies();

    const waits = jest
      .spyOn(SequentialQueue.sequentialQueueRequestThrottle, 'sleep')
      // The retry budget is spent at once, so the queue stalls with the op in it.
      .mockImplementation(() => Promise.reject(new Error('spent')));
    mockXhr.mockImplementation(() =>
      Promise.reject(new HttpsError({message: CONST.ERROR.FAILED_TO_FETCH})),
    );
    await goOnline();
    expect(sentOps().length).toBeGreaterThan(0);
    expect(queuedOpTypes()).toEqual([OP.CLAIM_ENTRY, OP.LEAVE]);
    expect(await readAllCopies()).toEqual(before);
    expect(await readRejections()).toEqual([]);

    // A server that is down is no refusal either.
    refuse(500);
    await goOnline();
    expect(queuedOpTypes()).toEqual([OP.CLAIM_ENTRY, OP.LEAVE]);
    expect(await readRejections()).toEqual([]);
    waits.mockRestore();
  });
});

describe('the live session the next tap reads, after a refusal', () => {
  const undone: Array<[string, () => void]> = [
    [
      'a round',
      () => SharedSessionOps.addRound(SESSION_ID, {drinkKey: 'beer'}),
    ],
    ['a claim', () => SharedSessionOps.claimEntries(SESSION_ID, ['table'])],
    ['a decline', () => SharedSessionOps.declineEntry(SESSION_ID, 'round')],
    [
      'a removal',
      () => SharedSessionOps.removeSharedEntries(SESSION_ID, ['mine', 'round']),
    ],
    [
      'an edit',
      () => SharedSessionOps.editSharedEntry(SESSION_ID, 'mine', {count: 4}),
    ],
    [
      "a drink of the user's own",
      () =>
        DS.addSessionEntry(SESSION_ID, {
          drinkKey: 'wine',
          drinksToUnits: DRINKS_TO_UNITS,
        }),
    ],
    [
      "an edit of the user's own",
      () => DS.editSessionEntry(SESSION_ID, 'mine', {count: 4}),
    ],
    [
      "a removal of the user's own",
      () => DS.removeSessionEntry(SESSION_ID, 'round'),
    ],
    [
      'a new name',
      () => DS.updateSessionName(SESSION_ID, ownCopy(), 'Saturday'),
    ],
  ];

  it.each(undone)('is as it was before %s', async (_what, act) => {
    act();
    await settle();
    expect(readCache()).not.toEqual(ownCopy());
    refuse(CONST.HTTP_STATUS.PERMISSION_DENIED, CODE.NOT_MEMBER);
    await goOnline();
    expect(sentOps()).not.toHaveLength(0);
    expect(await readLive()).toEqual(ownCopy());
    expect(readCache()).toEqual(ownCopy());
  });

  it('lets a drink that came back be taken out again', async () => {
    SharedSessionOps.declineEntry(SESSION_ID, 'round');
    await settle();
    refuse(CONST.HTTP_STATUS.PERMISSION_DENIED, CODE.NOT_MEMBER);
    await goOnline();
    mockXhr.mockClear();
    accept();
    DS.removeSessionEntry(SESSION_ID, 'round');
    await goOnline();
    expect(sentOps()).toMatchObject([
      {type: OP.DELETE_ENTRY, payload: {entryId: 'round'}},
    ]);
  });

  it('keeps what the user did meanwhile', async () => {
    SharedSessionOps.declineEntry(SESSION_ID, 'round');
    await settle();
    mockXhr.mockImplementation((_command: string, {type}: SentOp) => {
      if (type !== OP.DECLINE_ENTRY) {
        return Promise.resolve({jsonCode: 200, onyxData: []});
      }
      // A tap while the answer is on its way.
      DS.editSessionEntry(SESSION_ID, 'mine', {count: 7});
      return Promise.reject(
        refusal(CONST.HTTP_STATUS.PERMISSION_DENIED, CODE.NOT_MEMBER),
      );
    });
    await goOnline();
    expect(readCache()?.entries).toMatchObject({
      mine: {count: 7},
      round: ROUND_DRINK,
    });
    expect((await readLive())?.entries).toEqual(readCache()?.entries);
  });
});

describe('what a refusal leaves', () => {
  it('goes once the user has seen it', async () => {
    SharedSessionOps.claimEntries(SESSION_ID, ['table']);
    refuse(CONST.HTTP_STATUS.CONFLICT, CODE.ALREADY_CLAIMED, {claimed_by: SAM});
    await goOnline();
    const [opId] = Object.keys(
      (await readOnyx<SessionOpRejectionList>(
        ONYXKEYS.SESSION_OP_REJECTIONS,
      )) ?? {},
    );
    expect(opId).toBe(sentOps()[0].opId);
    SharedSessionOps.dismissSessionOpRejection(opId);
    await settle();
    expect(await readRejections()).toEqual([]);
  });

  it('is nothing for a request the server could not read', async () => {
    const before = await readAllCopies();
    SharedSessionOps.claimEntries(SESSION_ID, ['table']);
    await settle();
    refuse(400);
    await goOnline();
    expect(await readAllCopies()).toEqual(before);
    expect(await readRejections()).toEqual([]);
  });

  it("isn't put on top of a session that is gone from the device", async () => {
    SharedSessionOps.claimEntries(SESSION_ID, ['table']);
    await settle();
    await Onyx.set(SHARED_KEY, null);
    await settle();
    refuse(CONST.HTTP_STATUS.PERMISSION_DENIED, CODE.NOT_MEMBER);
    await goOnline();
    expect(await readShared()).toBeUndefined();
  });
});

describe('what others do to the drinks of the user', () => {
  it('reaches their live buffer without a new snapshot', async () => {
    // This device has written to the session, so snapshots are held back.
    await Onyx.merge(ONYXKEYS.SESSION_WRITE_ACKS, {[SESSION_ID]: 50});
    const poured = drink({ts: START + 6000, author_uid: SAM, round_id: 'r2'});
    await Onyx.merge(SHARED_KEY, {entries: {poured}});
    await settle();
    expect((await readLive())?.entries?.poured).toEqual(poured);

    // Whoever logged it changes it, then takes it out.
    await Onyx.merge(SHARED_KEY, {entries: {poured: {count: 2}}});
    await settle();
    expect((await readLive())?.entries?.poured?.count).toBe(2);
    await Onyx.merge(SHARED_KEY, {entries: {poured: {deleted: true}}});
    await settle();
    expect((await readLive())?.entries?.poured?.deleted).toBe(true);
    // Nobody else's drinks come along.
    expect((await readLive())?.entries).not.toHaveProperty('sams');
  });

  it('can be changed and taken out like a drink of their own', async () => {
    const poured = drink({ts: START + 6000, author_uid: SAM, round_id: 'r2'});
    await Onyx.merge(SHARED_KEY, {entries: {poured}});
    await settle();
    expect(readCache()?.entries?.poured).toEqual(poured);

    DS.editSessionEntry(SESSION_ID, 'poured', {count: 2});
    DS.removeSessionEntry(SESSION_ID, 'poured');
    await settle();
    expect((await readLive())?.entries?.poured).toMatchObject({
      count: 2,
      deleted: true,
    });
    await goOnline();
    expect(sentOps().map(({type, payload}) => [type, payload.entryId])).toEqual(
      [
        [OP.EDIT_ENTRY, 'poured'],
        [OP.DELETE_ENTRY, 'poured'],
      ],
    );
  });

  it('leaves the cache too when it is taken away or handed back elsewhere', async () => {
    await Onyx.merge(SHARED_KEY, {
      entries: {
        mine: {deleted: true, edited_at: START + 9000},
        round: {target_uid: 'unclaimed', edited_at: START + 9000},
      },
    });
    await settle();
    expect(readCache()?.entries?.mine?.deleted).toBe(true);
    expect(readCache()?.entries).not.toHaveProperty('round');
    expect(readCache()).toEqual(await readLive());
  });

  it.each([
    ['accepted', () => accept([], 60)],
    [
      'refused',
      () => refuse(CONST.HTTP_STATUS.PERMISSION_DENIED, CODE.NOT_ALLOWED),
    ],
  ])(
    "gets through once the user's own change is %s",
    async (_outcome, answer) => {
      DS.addSessionEntry(SESSION_ID, {
        drinkKey: 'wine',
        drinksToUnits: DRINKS_TO_UNITS,
      });
      await settle();
      // The host takes out one of the user's drinks and changes another.
      await Onyx.merge(SHARED_KEY, {
        entries: {
          mine: {deleted: true, edited_at: START + 9000},
          round: {count: 2, edited_at: START + 9000},
        },
      });
      await settle();
      expect((await readLive())?.entries?.mine).toEqual(MY_DRINK);

      answer();
      await goOnline();
      const live = await readLive();
      expect(live?.entries?.mine?.deleted).toBe(true);
      expect(live?.entries?.round?.count).toBe(2);
      expect(readCache()).toEqual(live);
    },
  );

  it('gets through when a refusal leaves nothing here to take back', async () => {
    SharedSessionOps.setMembersCanInvite(SESSION_ID, false);
    await settle();
    // By the time of the answer the setting is someone else's.
    await Onyx.merge(SHARED_KEY, {
      members_can_invite: true,
      entries: {round: {count: 2, edited_at: START + 9000}},
    });
    await settle();
    expect((await readLive())?.entries?.round?.count).toBe(1);
    refuse(CONST.HTTP_STATUS.PERMISSION_DENIED, CODE.NOT_ADMIN);
    await goOnline();
    expect((await readLive())?.entries?.round?.count).toBe(2);
    expect(readCache()?.entries?.round?.count).toBe(2);
  });

  it("doesn't undo the user's own change from an older shared session", async () => {
    DS.editSessionEntry(SESSION_ID, 'mine', {count: 3});
    DS.removeSessionEntry(SESSION_ID, 'round');
    accept([], 60);
    await goOnline();
    // Something else changes in a copy that hasn't heard of either.
    await Onyx.merge(SHARED_KEY, {name: 'Renamed'});
    await settle();
    let live = await readLive();
    expect(live?.entries?.mine?.count).toBe(3);
    expect(live?.entries?.round?.deleted).toBe(true);

    // And a later change to the same drink counts again.
    await Onyx.merge(SHARED_KEY, {
      entries: {mine: {count: 5, edited_at: Date.now() + 1000}},
    });
    await settle();
    live = await readLive();
    expect(live?.entries?.mine?.count).toBe(5);
    expect(readCache()).toEqual(live);
  });

  it('takes nothing into the buffer of a session that has just ended', async () => {
    await Onyx.merge(SHARED_KEY, {
      ongoing: false,
      entries: {poured: drink({author_uid: SAM})},
    });
    await settle();
    expect(await readLive()).toBeUndefined();
    expect(readCache()).toBeUndefined();
  });

  it("waits for the user's own changes to land", async () => {
    DS.editSessionEntry(SESSION_ID, 'mine', {count: 3});
    await settle();
    await Onyx.merge(SHARED_KEY, {name: 'Renamed'});
    await settle();
    expect((await readLive())?.entries?.mine?.count).toBe(3);
  });
});

describe('claims that a slow read of the session overlaps', () => {
  const IDS = ['one', 'two', 'three', 'four'];
  const TAKEN = IDS.slice(0, 3);
  let serverDoc: SharedSession;
  let answerOp: Array<() => void>;
  let answerRead: Array<(doc: SharedSession) => void>;
  let failRead: Array<() => void>;

  const toClaim = async () => getClaimableCount(await readShared(), ME);

  async function waitFor(isDone: () => boolean): Promise<void> {
    for (let i = 0; i < 40 && !isDone(); i++) {
      // eslint-disable-next-line no-await-in-loop
      await settle();
    }
    expect(isDone()).toBe(true);
  }

  /** The server takes the next claim, and its answer lands. */
  async function answerClaim(index: number): Promise<void> {
    await waitFor(() => answerOp.length > index);
    answerOp[index]();
    await settle();
  }

  beforeEach(async () => {
    serverDoc = sharedSession({
      entries: Object.fromEntries(IDS.map(id => [id, TABLE_DRINK])),
    });
    await seed({shared: serverDoc});
    answerOp = [];
    answerRead = [];
    failRead = [];
    mockXhr.mockImplementation(
      (command: string, {type, payload}: SentOp) =>
        new Promise((resolve, reject) => {
          if (command !== WRITE_COMMANDS.SESSION_OP) {
            failRead.push(() => reject(refusal(CONST.HTTP_STATUS.NOT_FOUND)));
            answerRead.push(doc =>
              resolve({
                jsonCode: 200,
                onyxData: [
                  {
                    onyxMethod: Onyx.METHOD.MERGE,
                    key: SHARED_KEY,
                    value: doc,
                  },
                ],
              }),
            );
            return;
          }
          if (type === OP.SET_MEMBERS_CAN_INVITE) {
            // One the server could not publish, so it has no number.
            answerOp.push(() =>
              resolve({
                jsonCode: 200,
                onyxData: [
                  {
                    onyxMethod: Onyx.METHOD.MERGE,
                    key: SHARED_KEY,
                    value: {members_can_invite: false},
                  },
                ],
              }),
            );
            return;
          }
          answerOp.push(() => {
            const entryId = String(payload.entryId);
            const entry = {...TABLE_DRINK, target_uid: ME};
            serverDoc = {
              ...serverDoc,
              entries: {...serverDoc.entries, [entryId]: entry},
            };
            resolve({
              jsonCode: 200,
              lastUpdateID: 100 + answerOp.length,
              onyxData: [
                {
                  onyxMethod: Onyx.METHOD.MERGE,
                  key: SHARED_KEY,
                  value: {entries: {[entryId]: {target_uid: ME}}},
                },
                {
                  onyxMethod: Onyx.METHOD.MERGE,
                  key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
                  value: {[ME]: {[SESSION_ID]: {entries: {[entryId]: entry}}}},
                },
              ],
            });
          });
        }),
    );
    await setOffline(false);
    openSharedSession(SESSION_ID);
    await waitFor(() => answerRead.length === 1);
  });

  it.each([0, 1, 2, 3])(
    'stay claimed when it lands after the server took %d of 3',
    async taken => {
      const old = serverDoc;
      SharedSessionOps.claimEntries(SESSION_ID, TAKEN);
      await settle();
      expect(await toClaim()).toBe(1);
      for (let i = 0; i < taken; i++) {
        // eslint-disable-next-line no-await-in-loop
        await answerClaim(i);
      }
      answerRead[0](old);
      await settle();
      expect(await toClaim()).toBe(1);

      for (let i = taken; i < TAKEN.length; i++) {
        // eslint-disable-next-line no-await-in-loop
        await answerClaim(i);
      }
      await SequentialQueue.waitForIdle();
      await settle();
      expect(await toClaim()).toBe(1);

      // An answer that nothing overtook is good. Any other is asked for again,
      // once the claims are through, and what is new in it shows.
      expect(answerRead).toHaveLength(taken === 0 ? 1 : 2);
      if (taken > 0) {
        answerRead[1]({...serverDoc, name: 'Renamed'});
        await settle();
        expect(await toClaim()).toBe(1);
        expect((await readShared())?.name).toBe('Renamed');
        expect(answerRead).toHaveLength(2);
      }
    },
  );

  it('stay claimed when it lands after the connection went', async () => {
    const old = serverDoc;
    await setOffline(true);
    SharedSessionOps.claimEntries(SESSION_ID, TAKEN);
    await settle();
    answerRead[0](old);
    await settle();
    expect(await toClaim()).toBe(1);
    expect(queuedOpTypes()).toHaveLength(3);
  });

  it('stay claimed when the new read fails', async () => {
    const old = serverDoc;
    SharedSessionOps.claimEntries(SESSION_ID, ['one']);
    await answerClaim(0);
    answerRead[0](old);
    await waitFor(() => failRead.length === 2);
    failRead[1]();
    await settle();
    expect(await toClaim()).toBe(3);
    expect(answerRead).toHaveLength(2);
  });

  it('are not all it could undo: a setting the host changed stays too', async () => {
    const old = {...serverDoc, members_can_invite: true};
    SharedSessionOps.setMembersCanInvite(SESSION_ID, false);
    await answerClaim(0);
    answerRead[0](old);
    await settle();
    expect((await readShared())?.members_can_invite).toBe(false);
  });

  it('do not matter to a device that has yet to get the session', async () => {
    await Onyx.set(SHARED_KEY, null);
    await Onyx.merge(SHARED_KEY, {name: 'Pushed'});
    openSharedSession(SESSION_ID);
    await waitFor(() => answerRead.length === 2);
    SessionHistory.noteAppliedUpdate();
    answerRead[1](serverDoc);
    await settle();
    expect(await toClaim()).toBe(4);
    expect(answerRead).toHaveLength(2);
  });

  it('do not bring back a session the user is out of by then', async () => {
    await Onyx.set(SHARED_KEY, null);
    SessionHistory.noteAppliedUpdate();
    answerRead[0](serverDoc);
    await settle();
    expect(await readShared()).toBeUndefined();
    expect(answerRead).toHaveLength(1);
  });

  it('do not keep it from ever landing', async () => {
    for (let i = 0; i < TAKEN.length; i++) {
      SharedSessionOps.claimEntries(SESSION_ID, [TAKEN[i]]);
      // eslint-disable-next-line no-await-in-loop
      await answerClaim(i);
      answerRead[i]({...serverDoc, name: `Read ${i + 1}`});
      // eslint-disable-next-line no-await-in-loop
      await settle();
    }
    expect((await readShared())?.name).toBe('Read 3');
    expect(answerRead).toHaveLength(3);
  });
});

describe('drinks that came too late for the session', () => {
  const readAllRejections = () =>
    readOnyx<SessionOpRejectionList>(ONYXKEYS.SESSION_OP_REJECTIONS);

  /** What the server no longer takes, and it takes everything else. */
  function refuseLateDrinks(): void {
    mockXhr.mockImplementation((_command: string, {type, sessionId}: SentOp) =>
      sessionId === SESSION_ID &&
      (type === OP.ADD_ENTRY || type === OP.ADD_ROUND)
        ? Promise.reject(
            refusal(CONST.HTTP_STATUS.UNPROCESSABLE, CODE.OUTSIDE_WINDOW),
          )
        : Promise.resolve({jsonCode: 200, onyxData: []}),
    );
  }

  /** One beer an hour and a half before the session, and a round of wine. */
  async function logLateDrinks(): Promise<{ts: number; roundTs: number}> {
    const ts = START - 5_400_000;
    DS.addSessionEntry(SESSION_ID, {
      drinkKey: 'beer',
      amount: 2,
      drinksToUnits: DRINKS_TO_UNITS,
      ts,
      volume_ml: 400,
      abv: 0.05,
    });
    const {ts: roundTs} = done(
      SharedSessionOps.addRound(SESSION_ID, {drinkKey: 'wine'}),
    );
    await settle();
    refuseLateDrinks();
    await goOnline();
    mockXhr.mockClear();
    return {ts, roundTs};
  }

  it("become a session of the user's own, which leaves the live one alone", async () => {
    const {ts, roundTs} = await logLateDrinks();
    const before = await readAllCopies();
    const offer = done(getLateDrinkOffer(await readAllRejections()));
    expect(offer.sessionId).toBe(SESSION_ID);

    const newId = done(await saveLateDrinks(offer));
    await goOnline();

    const ops = sentOps();
    expect(ops.map(({type}) => type)).toEqual([
      OP.START,
      OP.ADD_ENTRY,
      OP.ADD_ENTRY,
    ]);
    expect(new Set(ops.map(({sessionId}) => sessionId))).toEqual(
      new Set([newId]),
    );
    expect(ops[0].payload).toMatchObject({
      start_time: ts,
      end_time: roundTs,
      timezone: 'Europe/Prague',
      type: CONST.SESSION.TYPES.EDIT,
    });
    expect(ops[1].payload).toMatchObject({
      key: 'beer',
      count: 2,
      ts,
      volume_ml: 400,
      abv: 0.05,
    });
    // Of the round, only the user's own drink.
    expect(ops[2].payload).toMatchObject({key: 'wine', count: 1, ts: roundTs});

    const saved = (
      await readOnyx<UserDrinkingSessionsList>(
        ONYXKEYS.CACHED_DRINKING_SESSIONS,
      )
    )?.[ME]?.[newId];
    expect(saved).toMatchObject({start_time: ts, end_time: roundTs});
    expect(saved?.ongoing).toBeFalsy();
    expect(saved?.shared).toBeFalsy();
    expect(Object.values(saved?.entries ?? {})).toHaveLength(2);
    expect(await readAllCopies()).toEqual(before);
    expect(await readRejections()).toEqual([]);
  });

  it('are offered as the user left them, not as they first logged them', async () => {
    const logRound = (drinkKey: DrinkKey) =>
      done(SharedSessionOps.addRound(SESSION_ID, {drinkKey})).entryIds;
    const [removed, given, changed] = [
      logRound('wine'),
      logRound('beer'),
      logRound('cocktail'),
    ];
    const {entryId: claimed} = done(
      SharedSessionOps.addUnclaimedDrink(SESSION_ID, {drinkKey: 'other'}),
    );
    await settle();
    const entries = (await readAllCopies()).shared?.entries;
    const mineIn = (ids: string[]) =>
      done(ids.find(id => entries?.[id]?.target_uid === ME));
    DS.removeSessionEntry(SESSION_ID, mineIn(removed));
    SharedSessionOps.declineEntry(SESSION_ID, mineIn(given));
    DS.editSessionEntry(SESSION_ID, mineIn(changed), {count: 3});
    SharedSessionOps.claimEntries(SESSION_ID, [claimed]);
    await settle();

    // The server never had the drinks, so what was done to them fails too.
    mockXhr.mockImplementation((_command: string, {type}: SentOp) =>
      Promise.reject(
        type === OP.ADD_ENTRY || type === OP.ADD_ROUND
          ? refusal(CONST.HTTP_STATUS.UNPROCESSABLE, CODE.OUTSIDE_WINDOW)
          : refusal(CONST.HTTP_STATUS.PERMISSION_DENIED, CODE.NO_ENTRY),
      ),
    );
    await goOnline();

    const rejections = await readAllRejections();
    const {drinks} = done(getLateDrinkOffer(rejections));
    expect(drinks.map(({key, count}) => [key, count])).toEqual([
      ['cocktail', 3],
      ['other', 1],
    ]);
    // Nothing on record but the four refused drinks and rounds themselves.
    expect(Object.values(rejections ?? {}).map(({type}) => type)).toEqual([
      OP.ADD_ROUND,
      OP.ADD_ROUND,
      OP.ADD_ROUND,
      OP.ADD_ENTRY,
    ]);
  });

  describe('and that the user changed in the meantime', () => {
    /** The server never had the drinks, so whatever else is done to them fails. */
    function refuseDrinksItNeverHad(): void {
      const entryOps = [
        OP.EDIT_ENTRY,
        OP.DELETE_ENTRY,
        OP.DECLINE_ENTRY,
        OP.CLAIM_ENTRY,
      ];
      mockXhr.mockImplementation((_command: string, {type}: SentOp) => {
        if (type === OP.ADD_ENTRY || type === OP.ADD_ROUND) {
          return Promise.reject(
            refusal(CONST.HTTP_STATUS.UNPROCESSABLE, CODE.OUTSIDE_WINDOW),
          );
        }
        return entryOps.some(entryOp => entryOp === type)
          ? Promise.reject(
              refusal(CONST.HTTP_STATUS.PERMISSION_DENIED, CODE.NO_ENTRY),
            )
          : Promise.resolve({jsonCode: 200, onyxData: []});
      });
    }

    const logDrink = (drinkKey: DrinkKey) =>
      done(
        DS.addSessionEntry(SESSION_ID, {
          drinkKey,
          amount: 1,
          drinksToUnits: DRINKS_TO_UNITS,
        }),
      ).entryId;

    /** Two drinks, and an op after them, so no edit is folded into its add. */
    async function logTwoDrinks() {
      const drinks = {beer: logDrink('beer'), wine: logDrink('wine')};
      SharedSessionOps.setMembersCanInvite(SESSION_ID, false);
      await settle();
      return drinks;
    }

    it('are as the user left them after ending the session too', async () => {
      const {beer, wine} = await logTwoDrinks();
      DS.removeSessionEntry(SESSION_ID, wine);
      DS.editSessionEntry(SESSION_ID, beer, {count: 3});
      await settle();
      await DS.saveDrinkingSessionData(
        ME,
        {...done(await readLive()), ongoing: false, end_time: START + 1000},
        SESSION_ID,
        ONYXKEYS.ONGOING_SESSION_DATA,
        true,
      );
      await settle();
      expect(await readLive()).toBeUndefined();

      refuseDrinksItNeverHad();
      await goOnline();
      const offer = getLateDrinkOffer(await readAllRejections());
      expect(offer?.drinks).toMatchObject([{key: 'beer', count: 3}]);
    });

    it('are not offered when only the removal itself still knows', async () => {
      const {beer, wine} = await logTwoDrinks();
      DS.removeSessionEntry(SESSION_ID, beer);
      SharedSessionOps.declineEntry(SESSION_ID, wine);
      await settle();
      await seed();

      refuseDrinksItNeverHad();
      await goOnline();
      expect(getLateDrinkOffer(await readAllRejections())).toBeUndefined();
    });

    it('are offered when the user took them back after handing them on', async () => {
      const {beer, wine} = await logTwoDrinks();
      SharedSessionOps.declineEntry(SESSION_ID, beer);
      SharedSessionOps.declineEntry(SESSION_ID, wine);
      await settle();
      SharedSessionOps.claimEntries(SESSION_ID, [beer]);
      await settle();
      expect(queuedOpTypes().slice(-3)).toEqual([
        OP.DECLINE_ENTRY,
        OP.DECLINE_ENTRY,
        OP.CLAIM_ENTRY,
      ]);

      refuseDrinksItNeverHad();
      await goOnline();
      const offer = getLateDrinkOffer(await readAllRejections());
      expect(offer?.drinks).toMatchObject([{key: 'beer', count: 1}]);
      // Nothing on record but the refusals of the drinks themselves.
      expect((await readRejections()).map(({type}) => type)).toEqual([
        OP.ADD_ENTRY,
        OP.ADD_ENTRY,
      ]);
    });

    it('leave no word of a drink they took out again', async () => {
      const {beer, wine} = await logTwoDrinks();
      [beer, wine].forEach(id =>
        DS.editSessionEntry(SESSION_ID, id, {count: 2}),
      );
      SharedSessionOps.setMembersCanInvite(SESSION_ID, true);
      [beer, wine].forEach(id => DS.removeSessionEntry(SESSION_ID, id));
      await settle();

      refuseDrinksItNeverHad();
      await goOnline();
      expect(await readRejections()).toEqual([]);
    });
  });

  it('are saved once, however often the button is tapped', async () => {
    await logLateDrinks();
    const offer = done(getLateDrinkOffer(await readAllRejections()));
    const [first, second] = await Promise.all([
      saveLateDrinks(offer),
      saveLateDrinks(offer),
    ]);
    expect(first).toBeDefined();
    expect(second).toBeUndefined();
    await goOnline();
    expect(sentOps().filter(({type}) => type === OP.START)).toHaveLength(1);
  });

  it('are gone once the user lets them go', async () => {
    await logLateDrinks();
    discardLateDrinks(done(getLateDrinkOffer(await readAllRejections())));
    await goOnline();
    expect(await readRejections()).toEqual([]);
    expect(sentOps()).toEqual([]);
  });
});

describe('room for a claim', () => {
  it('is what the user has left before the limit of one session', async () => {
    expect(SharedSessionOps.hasRoomToClaim(SESSION_ID, ['table'])).toBe(true);

    // The two drinks they have, 96 more, and the one to claim: 99 in all.
    const fill = (count: number) =>
      seed({
        live: ownCopy({
          entries: {mine: MY_DRINK, round: ROUND_DRINK, more: drink({count})},
        }),
      });
    await fill(96);
    expect(SharedSessionOps.hasRoomToClaim(SESSION_ID, ['table'])).toBe(true);
    await fill(97);
    expect(SharedSessionOps.hasRoomToClaim(SESSION_ID, ['table'])).toBe(false);
  });
});

describe('with shared sessions switched off', () => {
  it('sends nothing', async () => {
    mockAreSharedSessionsOn = false;
    expect(
      SharedSessionOps.addRound(SESSION_ID, {drinkKey: 'beer'}),
    ).toBeUndefined();
    SharedSessionOps.claimEntries(SESSION_ID, ['table']);
    SharedSessionOps.leaveSharedSession(SESSION_ID);
    SharedSessionOps.deleteSharedSessionCopy(SESSION_ID);
    DS.updateSessionName(SESSION_ID, ownCopy(), 'Saturday');
    await settle();
    expect(queuedOpTypes()).toEqual([]);
  });
});
