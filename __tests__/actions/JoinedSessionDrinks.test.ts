/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds/asserts Onyx directly to model what the device holds */

/**
 * Drinks and joined sessions, end to end through the real pipeline
 * (`JoinedRounds` -> `SessionOps` -> `API.write` -> `SequentialQueue` ->
 * middleware) with only the HTTP layer stubbed: a round of the user's own, and
 * what other people's rounds do to the user's session while it's live, being
 * ended, discarded or edited.
 */
import Onyx from 'react-native-onyx';
import type {OnyxKey, OnyxUpdate} from 'react-native-onyx';
import {WRITE_COMMANDS} from '@libs/API/types';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import HttpsError from '@libs/Errors/HttpsError';
import {getRoundReach} from '@libs/JoinedSessionUtils';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import PusherUtils from '@libs/PusherUtils';
import * as DS from '@userActions/DrinkingSession';
import * as JoinedRounds from '@userActions/JoinedRounds';
import * as OnyxUpdates from '@userActions/OnyxUpdates';
import * as PersistedRequests from '@userActions/PersistedRequests';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  JoinedSession,
  SessionEntry,
  UserDrinkingSessionsList,
} from '@src/types/onyx';
import type {DateString} from '@src/types/onyx/OnyxCommon';
import type SessionEntries from '@src/types/onyx/SessionEntries';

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

let mockAreJoinedSessionsOn = true;
jest.mock('@libs/FeatureFlags', () => ({
  isEnabled: (flag: string) =>
    flag === 'JOINED_SESSIONS'
      ? mockAreJoinedSessionsOn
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
const LEO = 'leo';
const SESSION_ID = '-Nmine';
const LINK_ID = '-Nlink';
const LINK_KEY = `${ONYXKEYS.COLLECTION.JOINED_SESSION}${LINK_ID}` as const;
const START = 1_700_000_000_000;
const OP = CONST.SESSION_OP.TYPE;
const PUSH_EVENT = 'onyxApiUpdate';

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

/** A drink from someone else's round, as the server puts it in the session. */
function poured(overrides: Partial<SessionEntry> = {}): SessionEntry {
  return drink({
    ts: START + 5000,
    created_at: START + 5000,
    round_id: '-Nround',
    poured_by: SAM,
    ...overrides,
  });
}

function ownSession(overrides: Partial<DrinkingSession> = {}): DrinkingSession {
  return {
    id: SESSION_ID,
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    visibility: 'friends',
    start_time: START,
    end_time: START,
    blackout: false,
    note: '',
    timezone: 'Europe/Prague',
    type: CONST.SESSION.TYPES.LIVE,
    ongoing: true,
    joined_id: LINK_ID,
    entries: {mine: drink()},
    ...overrides,
  };
}

const LINK: JoinedSession = {
  id: LINK_ID,
  members: {
    [ME]: {status: 'active', session_id: SESSION_ID, joined_at: 1},
    [SAM]: {status: 'active', session_id: '-Nsam', joined_at: 2},
    [KIM]: {
      status: 'active',
      session_id: '-Nkim',
      joined_at: 3,
      ended_at: START + 100,
    },
    [LEO]: {status: 'invited', invited_by: ME, invited_at: 4},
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

const readLive = () => readOnyx<DrinkingSession>(ONYXKEYS.ONGOING_SESSION_DATA);
const readEdited = () => readOnyx<DrinkingSession>(ONYXKEYS.EDIT_SESSION_DATA);
const readAllStored = async () =>
  (
    await readOnyx<UserDrinkingSessionsList>(ONYXKEYS.CACHED_DRINKING_SESSIONS)
  )?.[ME];
const readStored = async () => (await readAllStored())?.[SESSION_ID];
/** The live session as the next tap reads it, before Onyx has a say. */
const readCache = () => DSUtils.getDrinkingSessionData(SESSION_ID);

type SentOp = {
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

function ownPatch(
  patch: Record<string, unknown>,
  sessionId = SESSION_ID,
): OnyxUpdate {
  return {
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
    value: {[ME]: {[sessionId]: patch}},
  };
}

/**
 * What the server does with the user's op: it puts the change into their
 * session, and tells them.
 */
function echo(op: SentOp): OnyxUpdate[] {
  const {entryId, ...fields} = op.payload as {entryId: string} & SessionEntry;
  switch (op.type) {
    case OP.ADD_ENTRY:
      return [ownPatch({entries: {[entryId]: drink(fields)}})];
    case OP.EDIT_ENTRY:
      return [
        ownPatch({
          entries: {[entryId]: {...fields, edited_at: Date.now() + 1000}},
        }),
      ];
    case OP.DELETE_ENTRY:
    case OP.REMOVE_ROUND:
      return [
        ownPatch({
          entries: {[entryId]: {deleted: true, edited_at: Date.now() + 1000}},
        }),
      ];
    case OP.END:
      return [ownPatch({ongoing: false, end_time: op.payload.end_time})];
    default:
      return [];
  }
}

/** The server says yes to everything, and then something else happens. */
function accept(extra: (op: SentOp) => OnyxUpdate[] = () => []): void {
  mockXhr.mockImplementation((command: string, data: SentOp) =>
    Promise.resolve({
      jsonCode: 200,
      onyxData:
        command === WRITE_COMMANDS.SESSION_OP
          ? [...echo(data), ...extra(data)]
          : [],
    }),
  );
}

/** A refusal as `HttpUtils` throws it. */
function refusal(status: number, code?: string): HttpsError {
  return new HttpsError({
    message: `HTTP ${status}`,
    status: String(status),
    data: {
      jsonCode: status,
      onyxData: [],
      message: 'No',
      ...(code && {code}),
    },
  });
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

/** The server tells this device of something, as the realtime channel does. */
function push(...data: OnyxUpdate[]): Promise<unknown> {
  return OnyxUpdates.apply({
    type: CONST.ONYX_UPDATE_TYPES.PUSHER,
    lastUpdateID: 0,
    updates: [{eventType: PUSH_EVENT, data}],
  } as unknown as Parameters<typeof OnyxUpdates.apply>[0]);
}

function pushEntries(entries: Record<string, unknown>): Promise<unknown> {
  return push(ownPatch({entries}));
}

async function seed({
  stored = ownSession(),
  live = ownSession(),
}: {
  stored?: DrinkingSession | null;
  live?: DrinkingSession | null;
} = {}): Promise<void> {
  DSUtils.setLocalSessionCache(
    ONYXKEYS.ONGOING_SESSION_DATA,
    live ?? undefined,
  );
  await Onyx.multiSet({
    [LINK_KEY]: LINK,
    [ONYXKEYS.ONGOING_SESSION_DATA]: live,
    [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {
      [ME]: stored ? {[SESSION_ID]: stored} : {},
    },
  });
  await settle();
}

/** The user taps End: what the live screen saves, from what it shows. */
function endFromScreen(session: DrinkingSession): Promise<void> {
  const ended = {...session, ongoing: false, end_time: START + 60_000};
  delete ended.id;
  return DS.saveDrinkingSessionData(
    ME,
    ended,
    SESSION_ID,
    ONYXKEYS.ONGOING_SESSION_DATA,
    true,
  );
}

const beersOf = (session: DrinkingSession | undefined) =>
  DSUtils.calculateTotalUnits(session, DRINKS_TO_UNITS);

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
  // As `User.subscribeToUserEvents` does it.
  PusherUtils.subscribeToMultiEvent(PUSH_EVENT, updates =>
    Onyx.update(updates),
  );
});

beforeEach(async () => {
  mockAreJoinedSessionsOn = true;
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

describe('a round of the user', () => {
  /**
   * The server's answer to a round: the user's own drink, and for everybody
   * else whether it got there. Its clock is behind this device's.
   */
  function answerRound(
    entryId: string,
    getOutcome: (userID: string) => string | null,
  ): void {
    accept(({type, payload}) => {
      if (type !== OP.ADD_ROUND) {
        return [];
      }
      const {entries, ...drinkFields} = payload as SessionEntry & {
        entries: Record<string, string>;
      };
      const entry: Record<string, unknown> = {
        ...drink(drinkFields),
        created_at: START,
        round_targets: Object.fromEntries(
          Object.entries(entries)
            .filter(([id]) => id !== entryId)
            .map(([id, userID]) => [id, getOutcome(userID)]),
        ),
      };
      delete entry.joined_id;
      return [ownPatch({entries: {[entryId]: entry}})];
    });
  }

  it('shows their own drink at once and goes out as one op for everybody still out', async () => {
    const logged = done(
      JoinedRounds.addRound(SESSION_ID, {drinkKey: 'wine', volume_ml: 200}),
    );
    expect(logged.targetIDs).toEqual([SAM]);
    // The next tap sees it before Onyx has a say.
    expect(readCache()?.entries?.[logged.entryId]).toBeDefined();
    await settle();

    const entry = (await readLive())?.entries?.[logged.entryId];
    expect(entry).toMatchObject({
      key: 'wine',
      count: 1,
      volume_ml: 200,
      author_uid: ME,
      target_uid: ME,
      round_id: logged.roundId,
      ts: logged.ts,
    });
    expect(Object.values(entry?.round_targets ?? {})).toEqual([SAM]);

    await goOnline();
    const [op, ...others] = sentOps();
    expect(others).toEqual([]);
    expect(op).toMatchObject({type: OP.ADD_ROUND, sessionId: SESSION_ID});
    expect(op.payload).toEqual({
      joined_id: LINK_ID,
      round_id: logged.roundId,
      ts: logged.ts,
      key: 'wine',
      count: 1,
      source: 'phone',
      volume_ml: 200,
      entries: {[logged.entryId]: ME, ...entry?.round_targets},
    });
  });

  it('is only of those it reached, once the server has said so', async () => {
    await Onyx.merge(LINK_KEY, {members: {[KIM]: {ended_at: null}}});
    await settle();
    const {entryId} = done(
      JoinedRounds.addRound(SESSION_ID, {drinkKey: 'beer'}),
    );
    await settle();
    const reach = (session: DrinkingSession | undefined) =>
      getRoundReach(session?.entries?.[entryId], LINK, ME).map(
        ({userID}) => userID,
      );
    expect(reach(await readLive())).toEqual([SAM, KIM]);
    // Sam had left by then.
    answerRound(entryId, userID => (userID === SAM ? null : userID));
    await goOnline();
    const live = await readLive();
    expect(live?.entries?.[entryId]?.deleted).toBeUndefined();
    expect(reach(live)).toEqual([KIM]);
    expect(readCache()).toEqual(live);
  });

  it('stays logged for the user when it reached nobody, the link gone', async () => {
    const {entryId} = done(
      JoinedRounds.addRound(SESSION_ID, {drinkKey: 'beer'}),
    );
    await settle();
    // They left on another device before this one was online again.
    await push(ownPatch({joined_id: null}));
    await push({
      onyxMethod: Onyx.METHOD.SET,
      key: LINK_KEY,
      value: null,
    });
    answerRound(entryId, () => null);
    await goOnline();
    expect(sentOps()[0].payload.joined_id).toBe(LINK_ID);
    const live = await readLive();
    expect(live?.entries?.[entryId]).toMatchObject({key: 'beer', count: 1});
    expect(live?.entries?.[entryId]?.deleted).toBeUndefined();
    expect(getRoundReach(live?.entries?.[entryId], LINK, ME)).toEqual([]);
    expect((await readStored())?.entries?.[entryId]).toMatchObject({count: 1});

    // It can still be taken back, which the server knows how to answer.
    expect(JoinedRounds.removeRound(SESSION_ID, entryId)).toBe(true);
    expect((readCache()?.entries ?? {})[entryId]?.deleted).toBe(true);
  });

  it('is an ordinary drink when nobody else is still out', async () => {
    await Onyx.merge(LINK_KEY, {members: {[SAM]: {ended_at: START + 200}}});
    await settle();
    const logged = done(
      JoinedRounds.addRound(SESSION_ID, {drinkKey: 'beer', amount: 2}),
    );
    expect(logged).toEqual({
      entryId: logged.entryId,
      ts: logged.ts,
      targetIDs: [],
    });
    await goOnline();
    expect(sentOps().map(({type}) => type)).toEqual([OP.ADD_ENTRY]);
    const entry = (await readLive())?.entries?.[logged.entryId];
    expect(entry).toMatchObject({count: 2, target_uid: ME});
    expect(entry).not.toHaveProperty('round_id');
  });

  it('is taken back here when the server refuses it', async () => {
    const before = await readLive();
    JoinedRounds.addRound(SESSION_ID, {drinkKey: 'beer'});
    await settle();
    mockXhr.mockImplementation(() =>
      Promise.reject(refusal(CONST.HTTP_STATUS.UNPROCESSABLE)),
    );
    await goOnline();
    expect(await readLive()).toEqual(before);
    expect(readCache()).toEqual(before);
  });

  it("isn't logged past the user's own limit, with what others poured counted", async () => {
    expect(
      JoinedRounds.addRound(SESSION_ID, {
        drinkKey: 'beer',
        amount: CONST.MAX_ALLOWED_UNITS,
      }),
    ).toBeUndefined();
    // One place left, and a write on its way, so the buffer hasn't heard of the
    // drink that takes it.
    DS.addSessionEntry(SESSION_ID, {
      drinkKey: 'beer',
      amount: CONST.MAX_ALLOWED_UNITS - 2,
      drinksToUnits: DRINKS_TO_UNITS,
    });
    await settle();
    await pushEntries({theirs: poured()});
    await settle();
    expect(await readLive()).not.toHaveProperty('entries.theirs');
    expect(
      JoinedRounds.addRound(SESSION_ID, {drinkKey: 'beer'}),
    ).toBeUndefined();
    expect(
      DS.addSessionEntry(SESSION_ID, {
        drinkKey: 'beer',
        drinksToUnits: DRINKS_TO_UNITS,
      }),
    ).toBeUndefined();
    expect(
      DS.updateDrinks(
        SESSION_ID,
        'beer',
        1,
        CONST.DRINKS.ACTIONS.ADD,
        DRINKS_TO_UNITS,
      ),
    ).toBeUndefined();
    expect(queuedOpTypes()).toEqual([OP.ADD_ENTRY]);
  });

  it('needs a live session that is linked', async () => {
    await seed({
      stored: ownSession({joined_id: undefined}),
      live: ownSession({joined_id: undefined}),
    });
    expect(
      JoinedRounds.addRound(SESSION_ID, {drinkKey: 'beer'}),
    ).toBeUndefined();
    expect(JoinedRounds.addRound('-Nelse', {drinkKey: 'beer'})).toBeUndefined();
    expect(queuedOpTypes()).toEqual([]);
  });

  it('can be logged before the buffer has heard of the link', async () => {
    await seed({live: ownSession({joined_id: undefined})});
    DSUtils.setLocalSessionCache(
      ONYXKEYS.ONGOING_SESSION_DATA,
      ownSession({joined_id: undefined}),
    );
    expect(
      done(JoinedRounds.addRound(SESSION_ID, {drinkKey: 'beer'})).targetIDs,
    ).toEqual([SAM]);
  });
});

describe('taking a round back', () => {
  it('waits behind the round itself, and neither of them is dropped', async () => {
    const {entryId} = done(
      JoinedRounds.addRound(SESSION_ID, {drinkKey: 'beer'}),
    );
    expect(JoinedRounds.removeRound(SESSION_ID, entryId)).toBe(true);
    expect(readCache()?.entries?.[entryId]?.deleted).toBe(true);
    await settle();
    expect((await readLive())?.entries?.[entryId]?.deleted).toBe(true);
    expect(queuedOpTypes()).toEqual([OP.ADD_ROUND, OP.REMOVE_ROUND]);

    await goOnline();
    expect(sentOps().map(({type, payload}) => [type, payload.entryId])).toEqual(
      [
        [OP.ADD_ROUND, undefined],
        [OP.REMOVE_ROUND, entryId],
      ],
    );
    expect((await readLive())?.entries?.[entryId]?.deleted).toBe(true);
  });

  it("keeps the user's change to their own drink apart from both", async () => {
    const {entryId} = done(
      JoinedRounds.addRound(SESSION_ID, {drinkKey: 'beer'}),
    );
    DS.editSessionEntry(SESSION_ID, entryId, {count: 2});
    JoinedRounds.removeRound(SESSION_ID, entryId);
    await goOnline();
    expect(sentOps().map(({type}) => type)).toEqual([
      OP.ADD_ROUND,
      OP.EDIT_ENTRY,
      OP.REMOVE_ROUND,
    ]);
    // The round is the one that was logged, for the others too.
    expect(sentOps()[0].payload.count).toBe(1);
  });

  it('leaves nothing behind when the round was refused after all', async () => {
    const before = await readLive();
    const {entryId} = done(
      JoinedRounds.addRound(SESSION_ID, {drinkKey: 'beer'}),
    );
    JoinedRounds.removeRound(SESSION_ID, entryId);
    await settle();
    mockXhr.mockImplementation(() =>
      Promise.reject(
        refusal(
          CONST.HTTP_STATUS.UNPROCESSABLE,
          CONST.SHARED_SESSION.OP_ERROR_CODE.NO_ENTRY,
        ),
      ),
    );
    await goOnline();
    expect(await readLive()).toEqual(before);
    expect(readCache()).toEqual(before);
  });

  const round = drink({
    round_id: '-Nround',
    round_targets: {theirs: SAM},
  });

  it("works when the user's own drink is gone already", async () => {
    const entries = {round: {...round, deleted: true as const}};
    await seed({stored: ownSession({entries}), live: ownSession({entries})});
    expect(JoinedRounds.removeRound(SESSION_ID, 'round')).toBe(true);
    await goOnline();
    expect(sentOps()).toMatchObject([
      {type: OP.REMOVE_ROUND, payload: {entryId: 'round'}},
    ]);
  });

  it('works after the session has ended and the user has left the link', async () => {
    const stored = ownSession({
      ongoing: false,
      joined_id: undefined,
      entries: {round},
    });
    await seed({stored, live: null});
    expect(JoinedRounds.removeRound(SESSION_ID, 'round')).toBe(true);
    await settle();
    expect((await readStored())?.entries?.round?.deleted).toBe(true);
    expect(await readLive()).toBeUndefined();

    mockXhr.mockImplementation(() =>
      Promise.reject(refusal(CONST.HTTP_STATUS.UNPROCESSABLE)),
    );
    await goOnline();
    expect(sentOps()).toMatchObject([{type: OP.REMOVE_ROUND}]);
    expect(await readStored()).toEqual(stored);
  });

  it('takes it out of the edit screen too, which would save it back', async () => {
    const stored = ownSession({ongoing: false, entries: {round}});
    await seed({stored, live: null});
    await DS.updateLocalData(ONYXKEYS.EDIT_SESSION_DATA, stored, SESSION_ID);
    await settle();
    JoinedRounds.removeRound(SESSION_ID, 'round');
    await settle();
    expect((await readEdited())?.entries?.round).toMatchObject({
      deleted: true,
      ts: round.ts,
    });
  });

  it("is a plain removal when nobody else got the drink, and nothing for someone else's", async () => {
    const entries = {
      round: drink({round_id: '-Nround'}),
      theirs: poured(),
      mine: drink(),
    };
    await seed({stored: ownSession({entries}), live: ownSession({entries})});
    expect(JoinedRounds.removeRound(SESSION_ID, 'theirs')).toBe(false);
    expect(JoinedRounds.removeRound(SESSION_ID, 'mine')).toBe(false);
    expect(JoinedRounds.removeRound(SESSION_ID, 'missing')).toBe(false);
    expect(JoinedRounds.removeRound(SESSION_ID, 'round')).toBe(true);
    expect(queuedOpTypes()).toEqual([OP.DELETE_ENTRY]);
  });
});

describe("removing one drink of a round from the user's own session", () => {
  it('sends a plain removal while it is live, whoever poured it', async () => {
    const entries = {
      round: drink({round_id: '-Nmine', round_targets: {theirs: SAM}}),
      theirs: poured(),
    };
    await seed({stored: ownSession({entries}), live: ownSession({entries})});
    expect(JoinedRounds.removeOwnRoundDrink(SESSION_ID, 'theirs')).toBe(true);
    expect(JoinedRounds.removeOwnRoundDrink(SESSION_ID, 'round')).toBe(true);
    expect(readCache()?.entries?.theirs?.deleted).toBe(true);
    // Taken out already, there's nothing more to send.
    expect(JoinedRounds.removeOwnRoundDrink(SESSION_ID, 'theirs')).toBe(false);
    await goOnline();
    expect(sentOps()).toMatchObject([
      {type: OP.DELETE_ENTRY, payload: {entryId: 'theirs'}},
      {type: OP.DELETE_ENTRY, payload: {entryId: 'round'}},
    ]);
  });

  it('works on a session that has ended in the meantime', async () => {
    const entries = {theirs: poured()};
    await seed({stored: ownSession({ongoing: false, entries}), live: null});
    expect(JoinedRounds.removeOwnRoundDrink(SESSION_ID, 'theirs')).toBe(true);
    await settle();
    expect((await readStored())?.entries?.theirs?.deleted).toBe(true);
    await goOnline();
    expect(sentOps()).toMatchObject([{type: OP.DELETE_ENTRY}]);
  });
});

describe('a drink from someone else, while the session is live', () => {
  it('gets to the live screen, the next tap and the units without a new snapshot', async () => {
    // This device has written to the session, so snapshots are held back.
    await Onyx.merge(ONYXKEYS.SESSION_WRITE_ACKS, {[SESSION_ID]: 50});
    await pushEntries({theirs: poured()});
    await settle();
    const live = await readLive();
    expect(live?.entries?.theirs).toEqual(poured());
    expect(live?.entries?.mine).toEqual(drink());
    expect(readCache()).toEqual(live);
    expect(beersOf(live)).toBe(2);
  });

  it('comes in with others that arrive at the same moment', async () => {
    pushEntries({one: poured({round_id: '-R1'})});
    pushEntries({two: poured({round_id: '-R2', poured_by: KIM})});
    await settle();
    expect(Object.keys((await readLive())?.entries ?? {}).sort()).toEqual([
      'mine',
      'one',
      'two',
    ]);
    expect(readCache()).toEqual(await readLive());
  });

  it.each([
    ['accepted', () => accept()],
    [
      'refused',
      () =>
        mockXhr.mockImplementation(() =>
          Promise.reject(refusal(CONST.HTTP_STATUS.UNPROCESSABLE)),
        ),
    ],
  ])(
    "waits for the user's own write, and comes in once that is %s",
    async (outcome, answer) => {
      const own = done(
        DS.addSessionEntry(SESSION_ID, {
          drinkKey: 'wine',
          drinksToUnits: DRINKS_TO_UNITS,
        }),
      );
      await settle();
      await pushEntries({theirs: poured()});
      await settle();
      expect((await readLive())?.entries).not.toHaveProperty('theirs');

      answer();
      await goOnline();
      const live = await readLive();
      expect(live?.entries?.theirs).toEqual(poured());
      expect(!!live?.entries?.[own.entryId]).toBe(outcome === 'accepted');
      expect(readCache()).toEqual(live);
    },
  );

  it('comes in after a time offline, with the updates that were missed', async () => {
    DS.addSessionEntry(SESSION_ID, {
      drinkKey: 'wine',
      drinksToUnits: DRINKS_TO_UNITS,
    });
    await settle();
    // Nothing gets through until the connection is back. Then the user's own
    // drink is answered, and the updates they missed are read.
    accept(() => [ownPatch({entries: {theirs: poured()}})]);
    await goOnline();
    const live = await readLive();
    expect(live?.entries?.theirs).toEqual(poured());
    expect(Object.keys(live?.entries ?? {})).toHaveLength(3);
  });

  it('comes in at launch, from what the last run had stored', async () => {
    await seed({
      stored: ownSession({entries: {mine: drink(), theirs: poured()}}),
    });
    expect((await readLive())?.entries?.theirs).toEqual(poured());
  });

  it('goes again when whoever poured it takes it back', async () => {
    await pushEntries({theirs: poured()});
    await settle();
    await pushEntries({theirs: {deleted: true, edited_at: START + 9000}});
    await settle();
    const live = await readLive();
    expect(live?.entries?.theirs?.deleted).toBe(true);
    expect(beersOf(live)).toBe(1);
    expect(readCache()).toEqual(live);
  });

  it('goes again after the user has left the link', async () => {
    const entries = {mine: drink(), theirs: poured()};
    await seed({stored: ownSession({entries}), live: ownSession({entries})});
    await push(ownPatch({joined_id: null}));
    await pushEntries({theirs: {deleted: true, edited_at: START + 9000}});
    await settle();
    const live = await readLive();
    expect(live).not.toHaveProperty('joined_id');
    expect(live?.entries?.theirs?.deleted).toBe(true);
  });

  describe('that the user is changing while it is taken back', () => {
    beforeEach(async () => {
      const entries = {mine: drink(), theirs: poured()};
      await seed({stored: ownSession({entries}), live: ownSession({entries})});
      DS.editSessionEntry(SESSION_ID, 'theirs', {count: 2});
      await settle();
    });

    it('stays when the server had the change first', async () => {
      await goOnline();
      const live = await readLive();
      expect(live?.entries?.theirs?.count).toBe(2);
      expect(live?.entries?.theirs?.deleted).toBeUndefined();
    });

    it('goes when it had been taken back by then', async () => {
      await pushEntries({theirs: {deleted: true, edited_at: START + 9000}});
      await settle();
      expect((await readLive())?.entries?.theirs).toMatchObject({count: 2});
      expect((await readLive())?.entries?.theirs?.deleted).toBeUndefined();

      mockXhr.mockImplementation(() =>
        Promise.reject(
          refusal(
            CONST.HTTP_STATUS.UNPROCESSABLE,
            CONST.SHARED_SESSION.OP_ERROR_CODE.ENTRY_DELETED,
          ),
        ),
      );
      await goOnline();
      const live = await readLive();
      expect(live?.entries?.theirs).toMatchObject({count: 1, deleted: true});
      expect(readCache()).toEqual(live);
    });
  });

  it("doesn't bring back an older version of the user's own drink", async () => {
    const mine = drink({count: 3, edited_at: START + 9000});
    await seed({live: ownSession({entries: {mine}})});
    expect((await readLive())?.entries?.mine).toEqual(mine);
    // Another change to the stored copy, which still hasn't heard of it.
    await pushEntries({theirs: poured()});
    await settle();
    const live = await readLive();
    expect(live?.entries?.mine).toEqual(mine);
    expect(live?.entries?.theirs).toEqual(poured());
  });

  it("doesn't take out a drink the stored copy lacks", async () => {
    await seed({
      live: ownSession({entries: {mine: drink(), unheard: drink({ts: 5})}}),
    });
    await pushEntries({theirs: poured()});
    await settle();
    expect(Object.keys((await readLive())?.entries ?? {}).sort()).toEqual([
      'mine',
      'theirs',
      'unheard',
    ]);
  });

  it('comes with the link, which the server puts on the stored copy', async () => {
    await seed({
      stored: ownSession({joined_id: undefined}),
      live: ownSession({joined_id: undefined}),
    });
    await push(ownPatch({joined_id: LINK_ID}));
    await settle();
    expect((await readLive())?.joined_id).toBe(LINK_ID);
    expect(readCache()?.joined_id).toBe(LINK_ID);
  });
});

describe('ending the session as a drink arrives', () => {
  async function getSavedEntries(): Promise<SessionEntries> {
    return (await readStored())?.entries ?? {};
  }

  it('keeps one the live screen had no time to show', async () => {
    DS.addSessionEntry(SESSION_ID, {
      drinkKey: 'wine',
      drinksToUnits: DRINKS_TO_UNITS,
    });
    await settle();
    const onScreen = done(await readLive());
    await pushEntries({theirs: poured()});
    await settle();
    expect((await readLive())?.entries).not.toHaveProperty('theirs');

    await endFromScreen(onScreen);
    await settle();
    expect(await getSavedEntries()).toMatchObject({theirs: poured()});
    expect(Object.keys(await getSavedEntries())).toHaveLength(3);
    expect((await readStored())?.ongoing).toBe(false);
    expect(await readLive()).toBeUndefined();

    await goOnline();
    expect(sentOps().map(({type}) => type)).toEqual(
      expect.arrayContaining([OP.ADD_ENTRY, OP.END]),
    );
    // It isn't the user's to log again, and nothing deletes it.
    expect(sentOps().some(({payload}) => payload.entryId === 'theirs')).toBe(
      false,
    );
    expect(await getSavedEntries()).toMatchObject({theirs: poured()});
  });

  it.each(['before', 'after'])(
    'keeps one that lands right %s the tap',
    async order => {
      const onScreen = done(await readLive());
      // Handed to Onyx, which hasn't told anybody yet.
      const land = () => Onyx.update([ownPatch({entries: {theirs: poured()}})]);
      if (order === 'before') {
        land();
      }
      const ending = endFromScreen(onScreen);
      if (order === 'after') {
        land();
      }
      await ending;
      await settle();
      expect(await getSavedEntries()).toMatchObject({
        mine: drink(),
        theirs: poured(),
      });
      expect((await readStored())?.joined_id).toBe(LINK_ID);
      expect(await readLive()).toBeUndefined();
      expect(readCache()).toBeUndefined();
    },
  );

  it("doesn't bring back one that was taken back meanwhile", async () => {
    const entries = {mine: drink(), theirs: poured()};
    await seed({stored: ownSession({entries}), live: ownSession({entries})});
    const onScreen = done(await readLive());
    Onyx.update([
      ownPatch({
        entries: {theirs: {deleted: true, edited_at: START + 9000}},
      }),
    ]);
    await endFromScreen(onScreen);
    await settle();
    expect((await getSavedEntries()).theirs?.deleted).toBe(true);
  });

  it('keeps the drinks the user removed out of it', async () => {
    DS.removeSessionEntry(SESSION_ID, 'mine');
    await settle();
    await endFromScreen(done(await readLive()));
    await goOnline();
    expect(beersOf(await readStored())).toBe(0);
  });

  it('puts the drink back with the session when a discard is refused', async () => {
    DS.addSessionEntry(SESSION_ID, {
      drinkKey: 'wine',
      drinksToUnits: DRINKS_TO_UNITS,
    });
    await settle();
    await pushEntries({theirs: poured()});
    await settle();
    await DS.removeDrinkingSessionData(
      ME,
      SESSION_ID,
      ONYXKEYS.ONGOING_SESSION_DATA,
      true,
    );
    await settle();
    expect(await readStored()).toBeUndefined();
    mockXhr.mockImplementation(() =>
      Promise.reject(refusal(CONST.HTTP_STATUS.UNPROCESSABLE)),
    );
    await goOnline();
    expect(await getSavedEntries()).toMatchObject({theirs: poured()});
  });
});

describe('saving a past session as a drink arrives', () => {
  const ended = ownSession({ongoing: false, end_time: START + 60_000});

  beforeEach(async () => {
    await seed({stored: ended, live: null});
    await DS.updateLocalData(ONYXKEYS.EDIT_SESSION_DATA, ended, SESSION_ID);
    DS.editSessionEntry(SESSION_ID, 'mine', {count: 2});
    await settle();
  });

  async function saveFromScreen(): Promise<void> {
    const edited = {...done(await readEdited())};
    delete edited.id;
    await DS.saveDrinkingSessionData(
      ME,
      edited,
      SESSION_ID,
      ONYXKEYS.EDIT_SESSION_DATA,
      false,
    );
    await settle();
  }

  it("doesn't delete it", async () => {
    await pushEntries({theirs: poured()});
    await settle();
    await saveFromScreen();
    await goOnline();
    expect(sentOps().map(({type, payload}) => [type, payload.entryId])).toEqual(
      [[OP.EDIT_ENTRY, 'mine']],
    );
    expect((await readStored())?.entries).toMatchObject({
      mine: {count: 2},
      theirs: poured(),
    });
  });
});

describe('moving a past session to another day', () => {
  const DAY = 86_400_000;
  const round = drink({
    ts: START + 2000,
    round_id: '-Nown',
    round_targets: {theirs: SAM, kims: KIM},
  });
  const entries = {
    mine: drink(),
    round,
    theirs: poured(),
    gone: poured({deleted: true, edited_at: START + 6000}),
  };
  const ended = ownSession({
    ongoing: false,
    end_time: START + 60_000,
    entries,
  });
  /** START is 14 November 2023 in Prague. */
  const EARLIER = '2023-11-12' as DateString;

  beforeEach(async () => {
    await seed({stored: ended, live: null});
    await DS.navigateToEditSessionScreen(SESSION_ID, ended);
  });

  async function moveAndSave(): Promise<void> {
    await DS.updateSessionDate(SESSION_ID, done(await readEdited()), EARLIER);
    const edited = {...done(await readEdited())};
    delete edited.id;
    await DS.saveDrinkingSessionData(
      ME,
      edited,
      SESSION_ID,
      ONYXKEYS.EDIT_SESSION_DATA,
      false,
    );
    await settle();
  }

  const getTimes = (session: DrinkingSession | undefined) =>
    Object.fromEntries(
      Object.entries(session?.entries ?? {})
        .filter(([, entry]) => !entry.deleted)
        .map(([id, entry]) => [id, entry.ts]),
    );
  const sentEdits = () =>
    sentOps().map(({type, payload}) => [type, payload.entryId, payload.ts]);
  const MOVED = {
    mine: entries.mine.ts - 2 * DAY,
    round: entries.round.ts - 2 * DAY,
    theirs: entries.theirs.ts - 2 * DAY,
  };
  const MOVES = [
    [OP.SET_TIMES, undefined, undefined],
    [OP.EDIT_ENTRY, 'mine', MOVED.mine],
    [OP.EDIT_ENTRY, 'round', MOVED.round],
    [OP.EDIT_ENTRY, 'theirs', MOVED.theirs],
  ];

  it('takes every drink along, whoever logged it', async () => {
    await moveAndSave();
    expect(getTimes(await readStored())).toEqual(MOVED);
    await goOnline();
    expect(sentEdits()).toEqual(MOVES);
    const stored = await readStored();
    expect(stored?.start_time).toBe(START - 2 * DAY);
    expect(getTimes(stored)).toEqual(MOVED);
  });

  it('does so when the server has only confirmed the drinks meanwhile', async () => {
    // Its own stamps, a little later than this device's, and nothing else.
    await pushEntries({
      mine: {...entries.mine, created_at: START + 1500},
      round: {...round, edited_at: START + 90_000},
    });
    await settle();
    await moveAndSave();
    expect(getTimes(await readStored())).toEqual(MOVED);
    await goOnline();
    expect(sentEdits()).toEqual(MOVES);
  });

  it('does so after a restart, without knowing what the edit started from', async () => {
    await DS.updateLocalData(ONYXKEYS.EDIT_SESSION_DATA, ended, '-Nother');
    await DS.navigateToEditSessionScreen('-Nother', {...ended, id: '-Nother'});
    await DS.updateLocalData(ONYXKEYS.EDIT_SESSION_DATA, ended, SESSION_ID);
    await pushEntries({mine: {created_at: START + 1500}});
    await settle();
    await moveAndSave();
    expect(getTimes(await readStored())).toEqual(MOVED);
  });

  it('keeps what else happened to them while the edit was open', async () => {
    await pushEntries({
      // Changed on another device.
      mine: {count: 3, edited_at: START + 90_000},
      // One of the two never got it.
      round: {round_targets: {kims: null}},
      // Taken back.
      theirs: {deleted: true, edited_at: START + 90_000},
    });
    await settle();
    await moveAndSave();
    await goOnline();
    expect(sentEdits()).toEqual(MOVES.slice(0, 3));
    expect(sentOps()[1].payload.count).toBe(3);
    const stored = await readStored();
    expect(getTimes(stored)).toEqual({mine: MOVED.mine, round: MOVED.round});
    expect(stored?.entries?.mine.count).toBe(3);
    expect(stored?.entries?.round.round_targets).toEqual({theirs: SAM});
    expect(stored?.entries?.theirs.deleted).toBe(true);
  });

  it("keeps the user's own change to a drink over one made elsewhere", async () => {
    DS.editSessionEntry(SESSION_ID, 'mine', {count: 2});
    await pushEntries({mine: {count: 3, edited_at: Date.now() + DAY}});
    await settle();
    await moveAndSave();
    await goOnline();
    expect((await readStored())?.entries?.mine).toMatchObject({
      count: 2,
      ts: MOVED.mine,
    });
  });
});

describe('moving the live session to another day', () => {
  it('takes the drinks along when it ends before the server has heard', async () => {
    const entries = {mine: drink(), theirs: poured()};
    await seed({stored: ownSession({entries}), live: ownSession({entries})});
    await DS.updateSessionDate(
      SESSION_ID,
      done(await readLive()),
      '2023-11-13' as DateString,
      true,
    );
    await settle();
    await endFromScreen(done(await readLive()));
    await settle();
    const moved = {
      mine: {ts: entries.mine.ts - 86_400_000},
      theirs: {ts: entries.theirs.ts - 86_400_000},
    };
    expect((await readStored())?.entries).toMatchObject(moved);
    await goOnline();
    expect((await readStored())?.entries).toMatchObject(moved);
  });
});

describe('the start and the state that come with a change from others', () => {
  const named = {start_time: START, ongoing: true};

  it("don't bring back a session the user has just ended", async () => {
    await endFromScreen(done(await readLive()));
    await settle();
    await push(ownPatch({...named, entries: {theirs: poured()}}));
    await settle();
    const stored = await readStored();
    expect(stored?.ongoing).toBe(false);
    expect(stored?.entries?.theirs).toEqual(poured());
    expect(await readLive()).toBeUndefined();
    await goOnline();
    expect((await readStored())?.ongoing).toBe(false);
  });

  it("don't undo a start the user has just moved", async () => {
    const movedTo = START - 60_000;
    await seed({
      stored: ownSession({start_time: movedTo}),
      live: ownSession({start_time: movedTo}),
    });
    await push(ownPatch({...named, joined_id: LINK_ID}));
    await push(ownPatch({...named, entries: {theirs: poured()}}));
    await settle();
    expect((await readStored())?.start_time).toBe(movedTo);
    expect((await readLive())?.start_time).toBe(movedTo);
    expect((await readLive())?.entries?.theirs).toEqual(poured());
  });

  it('are taken when they are what changed', async () => {
    await push(
      ownPatch({start_time: START - 1, end_time: START, ongoing: false}),
    );
    await settle();
    expect(await readStored()).toMatchObject({
      start_time: START - 1,
      ongoing: false,
    });
  });
});

describe('a drink for a session this device does not hold', () => {
  it('leaves none behind with the start and the state next to it either', async () => {
    const named = {start_time: START - 5, ongoing: false};
    await push(ownPatch({...named, entries: {theirs: poured()}}, '-Nold'));
    await push(ownPatch({...named, joined_id: LINK_ID}, '-Nold'));
    await settle();
    expect(Object.keys((await readAllStored()) ?? {})).toEqual([SESSION_ID]);
  });

  it('leaves no piece of a session behind', async () => {
    await push(ownPatch({entries: {theirs: poured()}}, '-Nold'));
    await push(ownPatch({entries: {x: {deleted: true}}}, '-Nold'));
    await push(ownPatch({joined_id: null}, '-Nold'));
    await settle();
    expect(Object.keys((await readAllStored()) ?? {})).toEqual([SESSION_ID]);
    // The one in the buffer isn't touched either.
    expect(await readLive()).toEqual(ownSession());
  });

  it("doesn't make the sessions look loaded", async () => {
    await Onyx.set(ONYXKEYS.CACHED_DRINKING_SESSIONS, null);
    await push(ownPatch({entries: {theirs: poured()}}, '-Nold'));
    await settle();
    expect(await readAllStored()).toBeUndefined();
  });

  it('is kept when the same update brings the session', async () => {
    const other = ownSession({id: undefined, ongoing: false, entries: {}});
    await push(
      ownPatch({...other}, '-Nnew'),
      ownPatch({entries: {theirs: poured()}}, '-Nnew'),
    );
    await settle();
    expect((await readAllStored())?.['-Nnew']).toMatchObject({
      start_time: START,
      entries: {theirs: poured()},
    });
  });
});

describe('a read of sessions that were stored without an end', () => {
  // As the server has them: no end was ever written.
  const endless: Partial<DrinkingSession> = ownSession({id: undefined});
  delete endless.id;
  delete endless.end_time;
  delete endless.joined_id;
  const bare = {start_time: START, ongoing: false, entries: {mine: drink()}};

  /** The answer to a read, which isn't in the queue of writes. */
  async function read(...onyxData: OnyxUpdate[]): Promise<void> {
    await OnyxUpdates.apply({
      type: CONST.ONYX_UPDATE_TYPES.HTTPS,
      lastUpdateID: 0,
      request: {command: 'OpenApp', data: {}},
      response: {jsonCode: 200, onyxData},
    } as unknown as Parameters<typeof OnyxUpdates.apply>[0]);
    await settle();
  }

  const clear = (value: Record<string, null> | null): OnyxUpdate => ({
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
    value: {[ME]: value},
  });

  it.each([
    ['all of them', null],
    ['this one', {[SESSION_ID]: null}],
  ])('keeps their start when it first clears %s', async (_what, cleared) => {
    await read(clear(cleared), ownPatch({...endless}));
    expect(await readStored()).toEqual(endless);
    await read(clear(cleared), ownPatch(bare));
    expect(await readStored()).toEqual(bare);
  });

  it('keeps the ones this device lacked', async () => {
    await read(clear(null), ownPatch(bare, '-Nold'));
    expect(await readAllStored()).toEqual({'-Nold': bare});
    // A page of older ones comes without clearing anything.
    await read(ownPatch({...endless}, '-Nolder'));
    expect(await readAllStored()).toEqual({'-Nold': bare, '-Nolder': endless});
  });

  it('puts a change after it where it belongs, and nowhere else', async () => {
    await read(
      clear(null),
      ownPatch(bare, '-Nold'),
      ownPatch({entries: {theirs: poured()}}, '-Nold'),
      // Held until now, and not in the answer.
      ownPatch({entries: {theirs: poured()}}),
    );
    expect(await readAllStored()).toEqual({
      '-Nold': {...bare, entries: {mine: drink(), theirs: poured()}},
    });
  });
});

describe('with joined sessions switched off', () => {
  beforeEach(() => {
    mockAreJoinedSessionsOn = false;
  });

  it('logs no round and takes none back', async () => {
    const entries = {
      round: drink({round_id: '-Nround', round_targets: {theirs: SAM}}),
    };
    await seed({stored: ownSession({entries}), live: ownSession({entries})});
    expect(
      JoinedRounds.addRound(SESSION_ID, {drinkKey: 'beer'}),
    ).toBeUndefined();
    expect(JoinedRounds.removeRound(SESSION_ID, 'round')).toBe(false);
    await goOnline();
    expect(mockXhr).not.toHaveBeenCalled();
  });

  it('takes nothing from the stored copy into the live buffer', async () => {
    const before = await readLive();
    await pushEntries({theirs: poured()});
    await push(ownPatch({joined_id: null}));
    await settle();
    expect(await readLive()).toEqual(before);
    expect(readCache()).toEqual(before);
  });

  it('saves an ended session exactly as it was on screen', async () => {
    const onScreen = done(await readLive());
    await pushEntries({theirs: poured()});
    await settle();
    await endFromScreen(onScreen);
    await settle();
    expect(Object.keys((await readStored())?.entries ?? {})).toEqual(['mine']);
  });

  it('applies every update as it came', async () => {
    await push(ownPatch({entries: {theirs: poured()}}, '-Nold'));
    await settle();
    expect((await readAllStored())?.['-Nold']).toEqual({
      entries: {theirs: poured()},
    });
  });
});
