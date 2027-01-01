/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds/asserts Onyx directly to model the queue and the local buffers */
/* eslint-disable rulesdir/no-api-in-views -- this integration test queues an app-open ahead of the session's ops through the real API.write pipeline; it is not a view */

/**
 * The solo session write path on ops (Sessions v2 RFC §5.6), end to end
 * through the real pipeline: `actions/DrinkingSession` -> `SessionOps` ->
 * `API.write` -> `SequentialQueue` -> `PersistedRequests` -> middleware, with
 * only the HTTP layer stubbed.
 *
 * What this pins down:
 *  - starting, logging, editing, removing and saving a session emits ops, and
 *    never a whole-session `UpdateSession` write,
 *  - every logged drink is an entry with an id and a source,
 *  - the app being killed mid-session loses nothing: the ops are already in the
 *    persisted queue and drain on the next launch,
 *  - an offline burst drains in order on reconnect,
 *  - a permission refusal (460) drops the op and rolls its change back, while
 *    a network failure keeps it queued,
 *  - with `SESSION_OPS` off, and for a legacy session with it on, the whole
 *    session write path is unchanged.
 */
import Onyx from 'react-native-onyx';
import * as API from '@libs/API';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import {WRITE_COMMANDS} from '@libs/API/types';
import * as PersistedRequests from '@userActions/PersistedRequests';
import * as DS from '@userActions/DrinkingSession';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import DateUtils from '@libs/DateUtils';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession} from '@src/types/onyx';
import type {DateString} from '@src/types/onyx/OnyxCommon';
import type {SessionEntry} from '@src/types/onyx/SessionEntries';
import type OnyxRequest from '@src/types/onyx/Request';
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

const UID = 'uid-A';
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: 'uid-A'}}),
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

// `mock`-prefixed so the jest module factory may reference it.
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

// The live persist debounce is a timer on the snapshot path; the op path has
// none. Running interactions synchronously keeps the legacy comparison cases
// deterministic.
jest.mock('react-native/Libraries/Interaction/InteractionManager', () => ({
  runAfterInteractions: (task: () => void) => {
    task();
    return {cancel: () => {}};
  },
}));

jest.setTimeout(30000);

const SESSION_ID = '-Nsession1';
/** 23:13 on 14 November 2023 in Prague. */
const START = 1_700_000_000_000;
const DRINKS_TO_UNITS = {
  small_beer: 0.5,
  beer: 1,
  cocktail: 1.5,
  other: 1,
  strong_shot: 1,
  weak_shot: 0.5,
  wine: 1,
};

async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise<void>(resolve => {
      setTimeout(resolve, 1);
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

async function setNetwork(isOffline: boolean): Promise<void> {
  await Onyx.merge(ONYXKEYS.NETWORK, {isOffline});
  await settle();
}

/** Every session op that reached the HTTP layer, in order. */
function sentOps(): Array<Record<string, unknown>> {
  return mockXhr.mock.calls
    .filter(([command]) => command === WRITE_COMMANDS.SESSION_OP)
    .map(([, data]: [string, Record<string, unknown>]) => data);
}

/** Whole-session writes that reached the HTTP layer. */
function sentSessionUpserts(): Array<Record<string, unknown>> {
  return mockXhr.mock.calls
    .filter(([command]) => command === WRITE_COMMANDS.UPDATE_SESSION)
    .map(([, data]: [string, Record<string, unknown>]) => data);
}

function queuedOps(): OnyxRequest[] {
  return PersistedRequests.getAll().filter(
    request => request.command === WRITE_COMMANDS.SESSION_OP,
  );
}

const opTypes = () => sentOps().map(op => op.type);
const queuedOpTypes = () =>
  queuedOps().map(request => (request.data as {type?: string})?.type);

function okResponse(): Promise<unknown> {
  return Promise.resolve({jsonCode: 200, onyxData: []});
}

/** A live schema 2 session as the op path writes it. */
function liveSession(
  overrides: Partial<DrinkingSession> = {},
): DrinkingSession {
  return {
    id: SESSION_ID,
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    name: 'Friday evening',
    visibility: CONST.SESSION.VISIBILITY.FRIENDS,
    start_time: START,
    end_time: START,
    blackout: false,
    note: '',
    timezone: 'Europe/Prague',
    type: CONST.SESSION.TYPES.LIVE,
    ongoing: true,
    ...overrides,
  };
}

/** Seed the live session into the buffer and the cached snapshot. */
async function seedLiveSession(
  session: DrinkingSession = liveSession(),
): Promise<void> {
  DSUtils.setLocalSessionCache(ONYXKEYS.ONGOING_SESSION_DATA, session);
  await Onyx.multiSet({
    [ONYXKEYS.ONGOING_SESSION_DATA]: session,
    [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {[UID]: {[SESSION_ID]: session}},
  });
  await settle();
}

/** A stored, closed schema 2 session: what the summary screen renders. */
function storedSession(
  overrides: Partial<DrinkingSession> = {},
): DrinkingSession {
  return liveSession({
    ongoing: false,
    type: CONST.SESSION.TYPES.EDIT,
    ...overrides,
  });
}

/**
 * Seed a session that is NOT open in any buffer, the way the summary screen
 * sees one: only the cached snapshot, and no ongoing/edit buffer, so
 * `getDrinkingSessionOnyxKey` answers null and the stored path is the one under
 * test. `clearOngoingSessionCache` in `beforeEach` already leaves the buffers
 * empty; this only fills the snapshot.
 */
async function seedStoredSession(
  session: DrinkingSession = storedSession(),
): Promise<void> {
  await Onyx.multiSet({
    [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {[UID]: {[SESSION_ID]: session}},
  });
  await settle();
}

/**
 * The live session as the app reads it: `DSUtils.getDrinkingSessionData` is
 * the accessor every session screen goes through, and it is fed by Onyx, so
 * this sees an op's optimistic patch and its rollback exactly as the UI does.
 */
async function readBuffer(): Promise<DrinkingSession | undefined> {
  await settle();
  return DSUtils.getDrinkingSessionData(SESSION_ID);
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  mockFlags = {SESSION_OPS: true, SESSIONS_V2_SCHEMA: true};
  mockPushIdCounter = 0;
  mockXhr.mockReset();
  mockXhr.mockImplementation(() => okResponse());
  SequentialQueue.resetQueue();
  DSUtils.clearOngoingSessionCache();
  await Onyx.clear();
  await Onyx.multiSet({
    [ONYXKEYS.SESSION]: {authToken: 'tok'},
    [ONYXKEYS.CREDENTIALS]: {},
    [ONYXKEYS.PREFERENCES]: {drinks_to_units: DRINKS_TO_UNITS},
  });
  await settle();
});

describe('starting a live session', () => {
  it('sends one start op carrying the new session meta', async () => {
    await DS.startLiveDrinkingSession(
      {uid: UID} as never,
      'Europe/Prague',
      'plus_live',
    );
    await waitFor(() => sentOps().length === 1);

    expect(sentSessionUpserts()).toHaveLength(0);
    const op = sentOps().at(0);
    expect(op?.type).toBe(CONST.SESSION_OP.TYPE.START);
    expect(op?.payload).toMatchObject({
      type: CONST.SESSION.TYPES.LIVE,
      timezone: 'Europe/Prague',
      visibility: CONST.SESSION.VISIBILITY.FRIENDS,
      start_time: expect.any(Number) as number,
    });
    // The op id doubles as the idempotency key, so a replay is answered from
    // its record rather than starting the session twice.
    expect(op?.idempotencyKey).toBe(op?.opId);
  });

  it('still writes the whole session when SESSION_OPS is off', async () => {
    mockFlags = {SESSION_OPS: false, SESSIONS_V2_SCHEMA: true};
    await DS.startLiveDrinkingSession(
      {uid: UID} as never,
      'Europe/Prague',
      'plus_live',
    );
    await waitFor(() => sentSessionUpserts().length === 1);
    expect(sentOps()).toHaveLength(0);
  });

  it('still writes the whole session when the schema flag is off', async () => {
    // Without schema 2 the session has no `entries`, so there is nothing an op
    // could name and the server would refuse one.
    mockFlags = {SESSION_OPS: true, SESSIONS_V2_SCHEMA: false};
    await DS.startLiveDrinkingSession(
      {uid: UID} as never,
      'Europe/Prague',
      'plus_live',
    );
    await waitFor(() => sentSessionUpserts().length === 1);
    expect(sentOps()).toHaveLength(0);
  });
});

describe('logging drinks', () => {
  it('sends add_entry with an id and a source, and shows the drink at once', async () => {
    await seedLiveSession();
    DS.updateDrinks(
      SESSION_ID,
      'beer',
      1,
      CONST.DRINKS.ACTIONS.ADD,
      DRINKS_TO_UNITS,
    );
    await waitFor(() => sentOps().length === 1);

    const op = sentOps().at(0);
    expect(op?.type).toBe(CONST.SESSION_OP.TYPE.ADD_ENTRY);
    expect(op?.payload).toMatchObject({
      entryId: expect.any(String) as string,
      key: 'beer',
      count: 1,
      source: CONST.SESSION.ENTRY_SOURCE.PHONE,
      ts: expect.any(Number) as number,
    });
    expect(sentSessionUpserts()).toHaveLength(0);

    const buffer = await readBuffer();
    const entries = Object.entries(buffer?.entries ?? {});
    expect(entries).toHaveLength(1);
    expect(entries[0][1]).toMatchObject({
      key: 'beer',
      count: 1,
      source: CONST.SESSION.ENTRY_SOURCE.PHONE,
    });
  });

  it('sends one op per tap, each with its own entry id', async () => {
    await seedLiveSession();
    for (let i = 0; i < 3; i++) {
      DS.updateDrinks(
        SESSION_ID,
        'beer',
        1,
        CONST.DRINKS.ACTIONS.ADD,
        DRINKS_TO_UNITS,
      );
    }
    await waitFor(() => sentOps().length === 3);

    const ids = sentOps().map(op => (op.payload as {entryId: string}).entryId);
    expect(new Set(ids).size).toBe(3);
  });

  it('removes a drink as delete_entry, keeping the key as a tombstone', async () => {
    await seedLiveSession(
      liveSession({
        entries: {
          e1: {
            ts: START,
            key: 'beer',
            count: 1,
            source: CONST.SESSION.ENTRY_SOURCE.PHONE,
            author_uid: UID,
            target_uid: UID,
            created_at: START,
          },
        },
      }),
    );
    DS.updateDrinks(
      SESSION_ID,
      'beer',
      1,
      CONST.DRINKS.ACTIONS.REMOVE,
      DRINKS_TO_UNITS,
    );
    await waitFor(() => sentOps().length === 1);

    expect(sentOps().at(0)).toMatchObject({
      type: CONST.SESSION_OP.TYPE.DELETE_ENTRY,
      payload: {entryId: 'e1'},
    });
    const buffer = await readBuffer();
    expect(buffer?.entries?.e1?.deleted).toBe(true);
  });

  it('removes part of an entry as edit_entry, keeping its id', async () => {
    await seedLiveSession(
      liveSession({
        entries: {
          e1: {
            ts: START,
            key: 'beer',
            count: 3,
            source: CONST.SESSION.ENTRY_SOURCE.PHONE,
            author_uid: UID,
            target_uid: UID,
            created_at: START,
          },
        },
      }),
    );
    DS.updateDrinks(
      SESSION_ID,
      'beer',
      1,
      CONST.DRINKS.ACTIONS.REMOVE,
      DRINKS_TO_UNITS,
    );
    await waitFor(() => sentOps().length === 1);

    expect(sentOps().at(0)).toMatchObject({
      type: CONST.SESSION_OP.TYPE.EDIT_ENTRY,
      payload: {entryId: 'e1', count: 2},
    });
  });

  it('keeps a legacy session on the whole-session path even with ops on', async () => {
    const legacy: DrinkingSession = {
      id: SESSION_ID,
      start_time: START,
      end_time: START,
      blackout: false,
      note: '',
      timezone: 'Europe/Prague',
      type: CONST.SESSION.TYPES.LIVE,
      ongoing: true,
      drinks: {[START]: {beer: 1}},
    };
    await seedLiveSession(legacy);
    DS.updateDrinks(
      SESSION_ID,
      'beer',
      1,
      CONST.DRINKS.ACTIONS.ADD,
      DRINKS_TO_UNITS,
    );
    await waitFor(() => sentSessionUpserts().length === 1);
    expect(sentOps()).toHaveLength(0);
  });
});

describe('the capture UI actions', () => {
  it('stamps the serving on a preset add, and only when it is not the default', async () => {
    await seedLiveSession();
    // A serving the user picked: it goes on the entry, because the SDU math
    // cannot otherwise tell a 0.5 l 7% IPA from a 0.5 l 5% lager.
    DS.addSessionEntry(SESSION_ID, {
      drinkKey: 'beer',
      drinksToUnits: DRINKS_TO_UNITS,
      volume_ml: 400,
      abv: 0.07,
    });
    await waitFor(() => sentOps().length === 1);
    expect(sentOps().at(0)).toMatchObject({
      type: CONST.SESSION_OP.TYPE.ADD_ENTRY,
      payload: {key: 'beer', count: 1, volume_ml: 400, abv: 0.07},
    });

    // No serving named: the entry stays quiet and a reader falls back to
    // CONST.DRINK_DEFAULTS, so storing the default would say nothing.
    DS.addSessionEntry(SESSION_ID, {
      drinkKey: 'beer',
      drinksToUnits: DRINKS_TO_UNITS,
    });
    await waitFor(() => sentOps().length === 2);
    const plain = sentOps().at(1)?.payload as Record<string, unknown>;
    expect(plain).not.toHaveProperty('volume_ml');
    expect(plain).not.toHaveProperty('abv');
  });

  it('retro-adds a drink at the time it actually happened', async () => {
    await seedLiveSession();
    const twentyMinutesAgo = DateUtils.getServerTime() - 20 * 60_000;
    DS.addSessionEntry(SESSION_ID, {
      drinkKey: 'beer',
      drinksToUnits: DRINKS_TO_UNITS,
      ts: twentyMinutesAgo,
    });
    await waitFor(() => sentOps().length === 1);

    // The drink's own `ts`, not the moment it was logged: that is why a
    // retro-add needs no server concession (RFC §4.3).
    expect(sentOps().at(0)?.payload).toMatchObject({ts: twentyMinutesAgo});
    const buffer = await readBuffer();
    const [entry] = Object.values(buffer?.entries ?? {});
    expect(entry?.ts).toBe(twentyMinutesAgo);
  });

  it('adds several drinks at once when the amount says so', async () => {
    await seedLiveSession();
    DS.addSessionEntry(SESSION_ID, {
      drinkKey: 'wine',
      amount: 3,
      drinksToUnits: DRINKS_TO_UNITS,
    });
    await waitFor(() => sentOps().length === 1);
    expect(sentOps().at(0)?.payload).toMatchObject({key: 'wine', count: 3});
  });

  it('edits one entry absolutely, naming every field it changed', async () => {
    await seedLiveSession(
      liveSession({
        entries: {
          e1: {
            ts: START,
            key: 'beer',
            count: 1,
            source: CONST.SESSION.ENTRY_SOURCE.PHONE,
            author_uid: UID,
            target_uid: UID,
            created_at: START,
          },
        },
      }),
    );
    DS.editSessionEntry(SESSION_ID, 'e1', {
      count: 2,
      volume_ml: 400,
      abv: 0.07,
      ts: START + 300_000,
    });
    await waitFor(() => sentOps().length === 1);

    expect(sentOps().at(0)).toMatchObject({
      type: CONST.SESSION_OP.TYPE.EDIT_ENTRY,
      payload: {
        entryId: 'e1',
        count: 2,
        volume_ml: 400,
        abv: 0.07,
        ts: START + 300_000,
      },
    });
  });

  it('sends nothing for an edit that changes nothing', async () => {
    await seedLiveSession(
      liveSession({
        entries: {
          e1: {
            ts: START,
            key: 'beer',
            count: 2,
            source: CONST.SESSION.ENTRY_SOURCE.PHONE,
            author_uid: UID,
            target_uid: UID,
            created_at: START,
          },
        },
      }),
    );
    DS.editSessionEntry(SESSION_ID, 'e1', {count: 2, ts: START});
    await settle();
    expect(sentOps()).toHaveLength(0);
  });

  it('sets the start and end time of day as absolute times', async () => {
    await seedLiveSession();
    DS.setSessionTimes(SESSION_ID, START - 1_800_000, START + 1_800_000);
    await waitFor(() => sentOps().length === 1);

    expect(sentOps().at(0)).toMatchObject({
      type: CONST.SESSION_OP.TYPE.SET_TIMES,
      payload: {
        start_time: START - 1_800_000,
        end_time: START + 1_800_000,
      },
    });
  });

  it('leaves the end of a running session as it was', async () => {
    await seedLiveSession();
    DS.setSessionTimes(SESSION_ID, START - 1_800_000);
    await waitFor(() => sentOps().length === 1);

    expect(sentOps().at(0)?.payload).toMatchObject({
      start_time: START - 1_800_000,
      end_time: START,
    });
  });

  it('takes the end of a running session along when the start passes it', async () => {
    // The server refuses an end before the start.
    await seedLiveSession();
    DS.setSessionTimes(SESSION_ID, START + 600_000);
    await waitFor(() => sentOps().length === 1);

    expect(sentOps().at(0)?.payload).toMatchObject({
      start_time: START + 600_000,
      end_time: START + 600_000,
    });
  });

  it('sends nothing when the times did not move', async () => {
    await seedLiveSession();
    DS.setSessionTimes(SESSION_ID, START, START);
    await settle();
    expect(sentOps()).toHaveLength(0);
  });

  it('refuses an entry-targeted write on a legacy session', async () => {
    await seedLiveSession({
      id: SESSION_ID,
      start_time: START,
      end_time: START,
      blackout: false,
      note: '',
      timezone: 'Europe/Prague',
      type: CONST.SESSION.TYPES.LIVE,
      ongoing: true,
      drinks: {[START]: {beer: 1}},
    });
    expect(
      DS.addSessionEntry(SESSION_ID, {
        drinkKey: 'beer',
        drinksToUnits: DRINKS_TO_UNITS,
      }),
    ).toBeUndefined();
    DS.editSessionEntry(SESSION_ID, 'whatever', {count: 2});
    await settle();
    expect(sentOps()).toHaveLength(0);
    expect(sentSessionUpserts()).toHaveLength(0);
  });
});

describe('deleting a named entry', () => {
  const twoBeers = () =>
    liveSession({
      entries: {
        older: {
          ts: START,
          key: 'beer',
          count: 3,
          source: CONST.SESSION.ENTRY_SOURCE.PHONE,
          author_uid: UID,
          target_uid: UID,
          created_at: START,
        },
        newer: {
          ts: START + 60_000,
          key: 'beer',
          count: 1,
          source: CONST.SESSION.ENTRY_SOURCE.PHONE,
          author_uid: UID,
          target_uid: UID,
          created_at: START,
        },
      },
    });

  it('deletes the entry the user pointed at, not the newest one', async () => {
    await seedLiveSession(twoBeers());
    DS.removeSessionEntry(SESSION_ID, 'older');
    await waitFor(() => sentOps().length === 1);

    // "Remove from latest" would have taken `newer`. This names `older`.
    expect(sentOps().at(0)).toMatchObject({
      type: CONST.SESSION_OP.TYPE.DELETE_ENTRY,
      payload: {entryId: 'older'},
    });
    const buffer = await readBuffer();
    expect(buffer?.entries?.older?.deleted).toBe(true);
    // The key stays, and its neighbour is untouched.
    expect(buffer?.entries?.older?.count).toBe(3);
    expect(buffer?.entries?.newer?.deleted).toBeUndefined();
  });

  it('sends nothing when the entry is already a tombstone', async () => {
    const session = twoBeers();
    const entries = session.entries ?? {};
    await seedLiveSession({
      ...session,
      entries: {...entries, older: {...entries.older, deleted: true}},
    });
    DS.removeSessionEntry(SESSION_ID, 'older');
    await settle();
    expect(sentOps()).toHaveLength(0);
  });

  it('sends nothing for an id the session does not have', async () => {
    await seedLiveSession(twoBeers());
    DS.removeSessionEntry(SESSION_ID, 'nope');
    await settle();
    expect(sentOps()).toHaveLength(0);
  });

  it('refuses a legacy session, which has no entry ids to name', async () => {
    await seedLiveSession({
      id: SESSION_ID,
      start_time: START,
      end_time: START,
      blackout: false,
      note: '',
      timezone: 'Europe/Prague',
      type: CONST.SESSION.TYPES.LIVE,
      ongoing: true,
      drinks: {[START]: {beer: 1}},
    });
    DS.removeSessionEntry(SESSION_ID, 'whatever');
    await settle();
    expect(sentOps()).toHaveLength(0);
    expect(sentSessionUpserts()).toHaveLength(0);
  });

  it('two devices deleting different drinks cannot touch each other', async () => {
    // The race the bucket path could not survive: each delete names its own
    // key, so the two writes are disjoint whichever order the server sees.
    await seedLiveSession(twoBeers());
    DS.removeSessionEntry(SESSION_ID, 'older');
    DS.removeSessionEntry(SESSION_ID, 'newer');
    await waitFor(() => sentOps().length === 2);

    expect(
      sentOps().map(op => (op.payload as {entryId: string}).entryId),
    ).toEqual(['older', 'newer']);
    const buffer = await readBuffer();
    expect(buffer?.entries?.older?.deleted).toBe(true);
    expect(buffer?.entries?.newer?.deleted).toBe(true);
  });
});

describe('session meta while live', () => {
  it('sends set_note and set_blackout', async () => {
    await seedLiveSession();
    DS.updateNote(liveSession(), 'a good night');
    await waitFor(() => sentOps().length === 1);
    DS.updateBlackout(liveSession(), true);
    await waitFor(() => sentOps().length === 2);

    expect(sentOps().at(0)).toMatchObject({
      type: CONST.SESSION_OP.TYPE.SET_NOTE,
      payload: {note: 'a good night'},
    });
    expect(sentOps().at(1)).toMatchObject({
      type: CONST.SESSION_OP.TYPE.SET_BLACKOUT,
      payload: {blackout: true},
    });
    expect(sentSessionUpserts()).toHaveLength(0);
  });

  it('sends the timezone on set_times, leaving the times as they are', async () => {
    await seedLiveSession();
    DS.updateTimezone(liveSession(), 'Asia/Tokyo');
    await waitFor(() => sentOps().length === 1);

    expect(sentOps().at(0)).toMatchObject({
      type: CONST.SESSION_OP.TYPE.SET_TIMES,
      payload: {start_time: START, end_time: START, timezone: 'Asia/Tokyo'},
    });
  });

  it('shifts a live session to another date as absolute times, never a delta', async () => {
    const session = liveSession({
      entries: {
        e1: {
          ts: START,
          key: 'beer',
          count: 1,
          source: CONST.SESSION.ENTRY_SOURCE.PHONE,
          author_uid: UID,
          target_uid: UID,
          created_at: START,
        },
      },
    });
    await seedLiveSession(session);
    await DS.updateSessionDate(
      SESSION_ID,
      session,
      '2023-11-13' as DateString,
      true,
    );
    await waitFor(() => sentOps().length === 2);

    expect(opTypes()).toEqual([
      CONST.SESSION_OP.TYPE.SET_TIMES,
      CONST.SESSION_OP.TYPE.EDIT_ENTRY,
    ]);
    // Absolute: a replay of either op lands the session on the same day rather
    // than shifting it a second time.
    const setTimes = sentOps().at(0)?.payload as {start_time: number};
    expect(setTimes.start_time).toBe(START - 86_400_000);
    const edit = sentOps().at(1)?.payload as {entryId: string; ts: number};
    expect(edit).toMatchObject({entryId: 'e1', ts: START - 86_400_000});
  });

  it("starts after midnight on the picked day when the user's day goes on until then", async () => {
    mockFlags = {...mockFlags, DAY_BOUNDARY: true};
    await Onyx.merge(ONYXKEYS.PREFERENCES, {day_start_hour: 6});
    const ts = Date.parse('2023-11-18T00:30:00Z');
    // 01:30 on Saturday in Prague, on Friday the 17th for this user
    const night = liveSession({start_time: ts, end_time: ts});
    await seedLiveSession(night);
    const moveTo = (day: string) =>
      DS.updateSessionDate(SESSION_ID, night, day as DateString, true);

    // It's on that day already.
    await moveTo('2023-11-17');
    await settle();
    expect(sentOps()).toHaveLength(0);

    // To Thursday: 01:30 on Friday's date
    await moveTo('2023-11-16');
    await waitFor(() => sentOps().length === 1);
    expect(sentOps().at(0)).toMatchObject({
      type: CONST.SESSION_OP.TYPE.SET_TIMES,
      payload: {start_time: Date.parse('2023-11-17T00:30:00Z')},
    });
  });
});

/**
 * Renaming a session and flipping its visibility arrived with W3 (#1666),
 * which shipped them on the whole-session write path because the ops did not
 * exist on the server yet. They do now, and the W2 done-criterion is that no
 * whole-session upsert is left in the write path, so these two moved onto ops
 * here. The screens calling them did not change: both functions pick the path,
 * so `SessionNameScreen`, `SessionSummaryScreen` and `SessionDetailsWindow`
 * call exactly what they called before.
 */
describe('renaming and visibility (the W3 call sites)', () => {
  it('renames a live session with a rename op and no whole-session write', async () => {
    await seedLiveSession();
    DS.updateSessionName(SESSION_ID, liveSession(), '  Saturday brunch  ');
    await waitFor(() => sentOps().length === 1);

    expect(sentOps().at(0)).toMatchObject({
      type: CONST.SESSION_OP.TYPE.RENAME,
      // Trimmed, as the screen's own validation expects.
      payload: {name: 'Saturday brunch'},
    });
    expect(sentSessionUpserts()).toHaveLength(0);
    expect((await readBuffer())?.name).toBe('Saturday brunch');
  });

  it('renames a STORED session through an op, not an upsert', async () => {
    await seedStoredSession();
    DS.updateSessionName(SESSION_ID, storedSession(), 'Sunday roast');
    await waitFor(() => sentOps().length === 1);

    expect(sentOps().at(0)).toMatchObject({
      type: CONST.SESSION_OP.TYPE.RENAME,
      payload: {name: 'Sunday roast'},
    });
    // The path this PR exists to remove.
    expect(sentSessionUpserts()).toHaveLength(0);
  });

  it('writes nothing when the name is the one the session already has', async () => {
    await seedStoredSession();
    DS.updateSessionName(SESSION_ID, storedSession(), '  Friday evening ');
    await settle();

    expect(sentOps()).toHaveLength(0);
    expect(sentSessionUpserts()).toHaveLength(0);
  });

  it('writes nothing when a session without a name is given none', async () => {
    const unnamed = liveSession({name: undefined});
    await seedLiveSession(unnamed);
    DS.updateSessionName(SESSION_ID, unnamed, '');
    await settle();

    expect(sentOps()).toHaveLength(0);
    expect(sentSessionUpserts()).toHaveLength(0);
    expect((await readBuffer())?.name).toBeUndefined();
  });

  it('clears a name with an empty rename, back to the generated default', async () => {
    await seedStoredSession();
    DS.updateSessionName(SESSION_ID, storedSession(), '');
    await waitFor(() => sentOps().length === 1);

    expect(sentOps().at(0)).toMatchObject({
      type: CONST.SESSION_OP.TYPE.RENAME,
      payload: {name: ''},
    });
    expect(sentSessionUpserts()).toHaveLength(0);
  });

  it('sets a caption on a live session with a set_caption op', async () => {
    await seedLiveSession();
    DS.updateCaption(liveSession(), '  Catching up after work  ');
    await waitFor(() => sentOps().length === 1);

    expect(sentOps().at(0)).toMatchObject({
      type: CONST.SESSION_OP.TYPE.SET_CAPTION,
      payload: {caption: 'Catching up after work'},
    });
    expect(sentSessionUpserts()).toHaveLength(0);
    expect((await readBuffer())?.caption).toBe('Catching up after work');
  });

  it('clears a caption with an empty set_caption', async () => {
    const captioned = liveSession({caption: 'Old'});
    await seedLiveSession(captioned);
    DS.updateCaption(captioned, '   ');
    await waitFor(() => sentOps().length === 1);

    expect(sentOps().at(0)).toMatchObject({
      type: CONST.SESSION_OP.TYPE.SET_CAPTION,
      payload: {caption: ''},
    });
  });

  it('writes nothing when the caption is the one the session has', async () => {
    const captioned = liveSession({caption: 'Same'});
    await seedLiveSession(captioned);
    DS.updateCaption(captioned, 'Same ');
    await settle();

    expect(sentOps()).toHaveLength(0);
    expect(sentSessionUpserts()).toHaveLength(0);
  });

  it('sets visibility on a live session with a set_visibility op', async () => {
    await seedLiveSession();
    DS.updateSessionVisibility(
      SESSION_ID,
      liveSession(),
      CONST.SESSION.VISIBILITY.PRIVATE,
    );
    await waitFor(() => sentOps().length === 1);

    expect(sentOps().at(0)).toMatchObject({
      type: CONST.SESSION_OP.TYPE.SET_VISIBILITY,
      payload: {visibility: CONST.SESSION.VISIBILITY.PRIVATE},
    });
    expect(sentSessionUpserts()).toHaveLength(0);
    expect((await readBuffer())?.visibility).toBe(
      CONST.SESSION.VISIBILITY.PRIVATE,
    );
  });

  it('sets visibility on a STORED session through an op', async () => {
    await seedStoredSession();
    DS.updateSessionVisibility(
      SESSION_ID,
      storedSession(),
      CONST.SESSION.VISIBILITY.PRIVATE,
    );
    await waitFor(() => sentOps().length === 1);

    expect(sentOps().at(0)).toMatchObject({
      type: CONST.SESSION_OP.TYPE.SET_VISIBILITY,
      payload: {visibility: CONST.SESSION.VISIBILITY.PRIVATE},
    });
    expect(sentSessionUpserts()).toHaveLength(0);
  });

  it('keeps a LEGACY session on the whole-session write', async () => {
    // No entries and no schema 2 marker: there is no entry model for an op to
    // name, so renaming one stays an upsert until the backfill promotes it.
    const legacy = storedSession({
      schema_version: undefined,
      drinks: {[String(START)]: {beer: 1}},
    });
    await seedStoredSession(legacy);
    DS.updateSessionName(SESSION_ID, legacy, 'Old night');
    await waitFor(() => sentSessionUpserts().length === 1);

    expect(sentOps()).toHaveLength(0);
    expect(sentSessionUpserts().at(0)).toMatchObject({
      sessionId: SESSION_ID,
      session: {name: 'Old night'},
    });
  });

  it('keeps a stored session on the whole-session write when SESSION_OPS is off', async () => {
    mockFlags = {SESSION_OPS: false, SESSIONS_V2_SCHEMA: true};
    await seedStoredSession();
    DS.updateSessionVisibility(
      SESSION_ID,
      storedSession(),
      CONST.SESSION.VISIBILITY.PRIVATE,
    );
    await waitFor(() => sentSessionUpserts().length === 1);

    expect(sentOps()).toHaveLength(0);
  });

  // Not covered here: that a refused stored rename rolls the name back on the
  // stored copy. The rollback goes through the same `sendSessionOps` failure
  // data as every other op (covered under "failure paths"), and
  // `buildRenameOp`'s undo patch is covered in `SessionOpBuilders.test.ts`.
  // The stored copy itself is only readable through Onyx, and the app has no
  // promise-based Onyx read (`Onyx.connect` in a test is a lint error), so
  // asserting it would mean reaching around the rules rather than testing.
});

describe('saving a session', () => {
  it('ends a live session with one end op, and no whole-session write', async () => {
    const session = liveSession({
      entries: {
        e1: {
          ts: START,
          key: 'beer',
          count: 1,
          source: CONST.SESSION.ENTRY_SOURCE.PHONE,
          author_uid: UID,
          target_uid: UID,
          created_at: START,
        },
      },
    });
    await seedLiveSession(session);
    await DS.saveDrinkingSessionData(
      UID,
      {...session, ongoing: false, end_time: START + 3_600_000},
      SESSION_ID,
      ONYXKEYS.ONGOING_SESSION_DATA,
      true,
    );
    await waitFor(() => sentOps().length >= 1);
    await settle();

    expect(opTypes()).toEqual([
      CONST.SESSION_OP.TYPE.SET_TIMES,
      CONST.SESSION_OP.TYPE.END,
    ]);
    expect(sentOps().at(-1)?.payload).toEqual({end_time: START + 3_600_000});
    expect(sentSessionUpserts()).toHaveLength(0);
  });

  it('turns a brand new edit session into start plus one add per drink', async () => {
    const edited: DrinkingSession = {
      id: SESSION_ID,
      schema_version: CONST.SESSION.SCHEMA_VERSION,
      name: 'Friday evening',
      visibility: CONST.SESSION.VISIBILITY.FRIENDS,
      start_time: START,
      end_time: START + 1000,
      blackout: false,
      note: 'brunch',
      timezone: 'Europe/Prague',
      type: CONST.SESSION.TYPES.EDIT,
      ongoing: false,
      entries: {
        e1: {
          ts: START,
          key: 'beer',
          count: 1,
          source: CONST.SESSION.ENTRY_SOURCE.PHONE,
          author_uid: UID,
          target_uid: UID,
          created_at: START,
        },
        e2: {
          ts: START + 500,
          key: 'wine',
          count: 2,
          source: CONST.SESSION.ENTRY_SOURCE.PHONE,
          author_uid: UID,
          target_uid: UID,
          created_at: START,
        },
      },
    };
    await DS.saveDrinkingSessionData(
      UID,
      edited,
      SESSION_ID,
      ONYXKEYS.EDIT_SESSION_DATA,
      false,
    );
    await waitFor(() => sentOps().length === 3);

    expect(opTypes()).toEqual([
      CONST.SESSION_OP.TYPE.START,
      CONST.SESSION_OP.TYPE.ADD_ENTRY,
      CONST.SESSION_OP.TYPE.ADD_ENTRY,
    ]);
    // `start` stamps `ongoing` from the type, so an edit session needs no end.
    expect(opTypes()).not.toContain(CONST.SESSION_OP.TYPE.END);
    expect(sentOps().at(0)?.payload).toMatchObject({
      type: CONST.SESSION.TYPES.EDIT,
      note: 'brunch',
    });
  });

  it('diffs an existing edit session into only the ops that changed', async () => {
    const stored = liveSession({
      ongoing: false,
      type: CONST.SESSION.TYPES.EDIT,
      entries: {
        e1: {
          ts: START,
          key: 'beer',
          count: 1,
          source: CONST.SESSION.ENTRY_SOURCE.PHONE,
          author_uid: UID,
          target_uid: UID,
          created_at: START,
        },
      },
    });
    await Onyx.set(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
      [UID]: {[SESSION_ID]: stored},
    });
    await settle();

    await DS.saveDrinkingSessionData(
      UID,
      {
        ...stored,
        note: 'changed',
        entries: {
          ...stored.entries,
          e2: {
            ts: START + 60_000,
            key: 'wine',
            count: 1,
            source: CONST.SESSION.ENTRY_SOURCE.PHONE,
            author_uid: UID,
            target_uid: UID,
            created_at: START,
          },
        },
      },
      SESSION_ID,
      ONYXKEYS.EDIT_SESSION_DATA,
      false,
    );
    await waitFor(() => sentOps().length === 2);

    expect(opTypes()).toEqual([
      CONST.SESSION_OP.TYPE.SET_NOTE,
      CONST.SESSION_OP.TYPE.ADD_ENTRY,
    ]);
  });
});

describe('offline and restart durability', () => {
  it('keeps an offline burst queued and drains it in order on reconnect', async () => {
    await seedLiveSession();
    await setNetwork(true);

    for (let i = 0; i < 4; i++) {
      DS.updateDrinks(
        SESSION_ID,
        'beer',
        1,
        CONST.DRINKS.ACTIONS.ADD,
        DRINKS_TO_UNITS,
      );
    }
    DS.updateNote(liveSession(), 'offline note');
    await settle();

    // Nothing left the device, and every op is on disk (in the persisted
    // queue), not behind a debounce timer.
    expect(sentOps()).toHaveLength(0);
    expect(queuedOpTypes()).toEqual([
      CONST.SESSION_OP.TYPE.ADD_ENTRY,
      CONST.SESSION_OP.TYPE.ADD_ENTRY,
      CONST.SESSION_OP.TYPE.ADD_ENTRY,
      CONST.SESSION_OP.TYPE.ADD_ENTRY,
      CONST.SESSION_OP.TYPE.SET_NOTE,
    ]);
    // All four drinks are already visible locally.
    const buffer = await readBuffer();
    expect(Object.keys(buffer?.entries ?? {})).toHaveLength(4);

    await setNetwork(false);
    await waitFor(() => PersistedRequests.getAll().length === 0);

    expect(opTypes()).toEqual([
      CONST.SESSION_OP.TYPE.ADD_ENTRY,
      CONST.SESSION_OP.TYPE.ADD_ENTRY,
      CONST.SESSION_OP.TYPE.ADD_ENTRY,
      CONST.SESSION_OP.TYPE.ADD_ENTRY,
      CONST.SESSION_OP.TYPE.SET_NOTE,
    ]);
    // Four distinct entry ids reached the server: no drink was coalesced away.
    const ids = sentOps()
      .filter(op => op.type === CONST.SESSION_OP.TYPE.ADD_ENTRY)
      .map(op => (op.payload as {entryId: string}).entryId);
    expect(new Set(ids).size).toBe(4);
  });

  it('loses nothing when the app is killed mid-session', async () => {
    await seedLiveSession();
    await setNetwork(true);
    DS.updateDrinks(
      SESSION_ID,
      'beer',
      2,
      CONST.DRINKS.ACTIONS.ADD,
      DRINKS_TO_UNITS,
    );
    DS.updateDrinks(
      SESSION_ID,
      'wine',
      1,
      CONST.DRINKS.ACTIONS.ADD,
      DRINKS_TO_UNITS,
    );
    await settle();
    expect(queuedOps()).toHaveLength(2);

    // The kill: drop every in-memory cache the way a cold start would, leaving
    // only what Onyx persisted (the queue and the live buffer). No timer
    // survives this, which is exactly why the snapshot path needed sync stamps
    // and the op path does not.
    SequentialQueue.resetQueue();
    DSUtils.clearOngoingSessionCache();
    await settle();
    expect(queuedOps()).toHaveLength(2);

    await setNetwork(false);
    SequentialQueue.flush();
    await waitFor(() => PersistedRequests.getAll().length === 0);

    expect(opTypes()).toEqual([
      CONST.SESSION_OP.TYPE.ADD_ENTRY,
      CONST.SESSION_OP.TYPE.ADD_ENTRY,
    ]);
    expect(
      sentOps().map(op => op.payload as {key: string; count: number}),
    ).toEqual([
      expect.objectContaining({key: 'beer', count: 2}),
      expect.objectContaining({key: 'wine', count: 1}),
    ]);
  });
});

describe('failure paths', () => {
  it('rolls a permission refusal (460) back and drops it from the queue', async () => {
    await seedLiveSession();
    let refuse: (() => void) | undefined;
    mockXhr.mockImplementation((command: string) => {
      if (command !== WRITE_COMMANDS.SESSION_OP) {
        return okResponse();
      }
      // Answered on cue, so the optimistic state is observable before the
      // refusal rolls it back.
      return new Promise((_resolve, reject) => {
        refuse = () =>
          reject(
            Object.assign(new Error('Permission denied'), {
              status: String(CONST.HTTP_STATUS.PERMISSION_DENIED),
            }),
          );
      });
    });

    DS.updateDrinks(
      SESSION_ID,
      'beer',
      1,
      CONST.DRINKS.ACTIONS.ADD,
      DRINKS_TO_UNITS,
    );
    await waitFor(() => !!refuse);
    // The drink shows immediately, while the op is still in flight.
    expect(Object.keys((await readBuffer())?.entries ?? {})).toHaveLength(1);

    refuse?.();
    // `getAll` leaves out the request in flight, so it's empty before the
    // refusal is handled.
    await waitFor(() => PersistedRequests.getUnanswered().length === 0);
    await settle();

    // A permission refusal is deterministic, so the op is dropped rather than
    // retried forever, and its failure data takes the drink back out.
    expect((await readBuffer())?.entries).toEqual({});
    expect(PersistedRequests.getUnanswered()).toEqual([]);
    expect(sentOps()).toHaveLength(1);
  });

  it('keeps an op queued when the failure is the network, not the server', async () => {
    await seedLiveSession();
    mockXhr.mockImplementation((command: string) => {
      if (command !== WRITE_COMMANDS.SESSION_OP) {
        return okResponse();
      }
      // No status at all: a fetch failure, which may well deliver later.
      return Promise.reject(new Error('Failed to fetch'));
    });

    DS.updateDrinks(
      SESSION_ID,
      'beer',
      1,
      CONST.DRINKS.ACTIONS.ADD,
      DRINKS_TO_UNITS,
    );
    await settle();
    expect(queuedOps()).toHaveLength(1);

    // The drink stays in the buffer: nothing was rolled back, because the
    // write may still land.
    expect(Object.keys((await readBuffer())?.entries ?? {})).toHaveLength(1);
    expect(queuedOps()).toHaveLength(1);
  });
});

/**
 * The op-path version of the 22 Sep 2026 incident: an `app/open` queued while
 * offline, ahead of the session's `start` and entry ops. Its snapshot predates
 * the session. Here the ops are answered without their echoes, which is what
 * the client sees when it already received them over Pusher (the HTTP echo is
 * then skipped as old) and the queued open, applied last, replaced the whole
 * snapshot: by the time Home reconciles, the queue is empty and the snapshot
 * lacks the session.
 */
describe('a full snapshot queued ahead of the session', () => {
  const STALE_SNAPSHOT_UPDATE_ID = 100;

  function readOnyx<T>(key: string): Promise<T | undefined> {
    return new Promise<T | undefined>(resolve => {
      // eslint-disable-next-line rulesdir/no-onyx-connect, rulesdir/prefer-onyx-connect-in-libs -- test-only Onyx read; useOnyx() requires a React render this node test doesn't have
      const connection = Onyx.connect({
        key: key as never,
        callback: (value: unknown) => {
          Onyx.disconnect(connection);
          resolve(value as T | undefined);
        },
      });
    });
  }

  it('cannot clear the live buffer once the ops it lacks are acknowledged', async () => {
    await setNetwork(true);
    API.write(WRITE_COMMANDS.OPEN_APP, {enablePriorityModeFilter: true});
    await DS.startLiveDrinkingSession(
      {uid: UID} as User,
      'Europe/Prague',
      'plus_live',
    );
    const started = DSUtils.getDrinkingSessionData('-Nid1');
    if (!started?.id) {
      throw new Error('the session should be in the live buffer');
    }
    const sessionId = started.id;
    DS.updateDrinks(
      sessionId,
      'beer',
      1,
      CONST.DRINKS.ACTIONS.ADD,
      DRINKS_TO_UNITS,
    );
    await settle();
    expect(PersistedRequests.getAll().map(request => request.command)).toEqual([
      WRITE_COMMANDS.OPEN_APP,
      WRITE_COMMANDS.SESSION_OP,
      WRITE_COMMANDS.SESSION_OP,
    ]);

    let lastUpdateID = STALE_SNAPSHOT_UPDATE_ID;
    mockXhr.mockImplementation((command: string) => {
      if (command === WRITE_COMMANDS.OPEN_APP) {
        return Promise.resolve({
          jsonCode: 200,
          lastUpdateID: STALE_SNAPSHOT_UPDATE_ID,
          onyxData: [
            {
              onyxMethod: Onyx.METHOD.MERGE,
              key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
              value: {[UID]: null},
            },
            {
              onyxMethod: Onyx.METHOD.MERGE,
              key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
              value: {[UID]: {}},
            },
          ],
        });
      }
      lastUpdateID += 1;
      return Promise.resolve({jsonCode: 200, onyxData: [], lastUpdateID});
    });
    await setNetwork(false);
    await waitFor(() => PersistedRequests.getAll().length === 0);
    await settle();

    const snapshot = await readOnyx<Record<string, Record<string, unknown>>>(
      ONYXKEYS.CACHED_DRINKING_SESSIONS,
    );
    expect(snapshot?.[UID]?.[sessionId]).toBeUndefined();
    const snapshotUpdateID = await readOnyx<number>(
      ONYXKEYS.SESSIONS_SNAPSHOT_UPDATE_ID,
    );
    expect(snapshotUpdateID).toBe(STALE_SNAPSHOT_UPDATE_ID);
    expect(
      (await readOnyx<Record<string, number>>(ONYXKEYS.SESSION_WRITE_ACKS))?.[
        sessionId
      ],
    ).toBe(STALE_SNAPSHOT_UPDATE_ID + 2);

    // What Home does when the snapshot changes.
    await DS.syncLocalLiveSessionData(
      snapshot?.[UID] as never,
      snapshotUpdateID,
    );
    await settle();

    const buffer = DSUtils.getDrinkingSessionData(sessionId);
    expect(buffer?.ongoing).toBe(true);
    expect(Object.keys(buffer?.entries ?? {})).toHaveLength(1);
  });
});

/**
 * W6a: once a session is shared (the first fetch of its join code promotes
 * it), the host's live screen keeps writing ops, minus the ones the server
 * refuses on a shared session (RFC §5.2): `rename` and `set_times` are 422
 * until W6b, and only the admin's end closes it, as `close`.
 */
describe('a shared session', () => {
  const OTHER_UID = 'uid-B';
  const SHARED_KEY = `${ONYXKEYS.COLLECTION.SHARED_SESSION}${SESSION_ID}`;

  function readOnyx<T>(key: string): Promise<T | undefined> {
    return new Promise<T | undefined>(resolve => {
      // eslint-disable-next-line rulesdir/no-onyx-connect, rulesdir/prefer-onyx-connect-in-libs -- test-only Onyx read; useOnyx() requires a React render this node test doesn't have
      const connection = Onyx.connect({
        key: key as never,
        callback: (value: unknown) => {
          Onyx.disconnect(connection);
          resolve(value as T | undefined);
        },
      });
    });
  }

  const drink: SessionEntry = {
    ts: START,
    key: 'beer',
    count: 1,
    source: CONST.SESSION.ENTRY_SOURCE.PHONE,
    author_uid: UID,
    target_uid: UID,
    created_at: START,
  };

  /**
   * The host's session after promotion: the stored copy is a projection
   * (`shared: true`), and the live buffer, filled before the promotion, does
   * not say so.
   */
  async function seedPromotedSession(adminUid: string): Promise<void> {
    const buffer = liveSession({entries: {e1: drink}});
    DSUtils.setLocalSessionCache(ONYXKEYS.ONGOING_SESSION_DATA, buffer);
    await Onyx.multiSet({
      [ONYXKEYS.ONGOING_SESSION_DATA]: buffer,
      [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {
        [UID]: {[SESSION_ID]: {...buffer, shared: true}},
      },
      [SHARED_KEY]: {
        schema_version: CONST.SESSION.SCHEMA_VERSION,
        visibility: CONST.SESSION.VISIBILITY.FRIENDS,
        start_time: START,
        end_time: START,
        ongoing: true,
        timezone: 'Europe/Prague',
        admin_uid: adminUid,
        members: {
          [adminUid]: {
            role: CONST.SESSION.MEMBER_ROLE.ADMIN,
            status: CONST.SESSION.MEMBER_STATUS.ACTIVE,
          },
          [adminUid === UID ? OTHER_UID : UID]: {
            role: CONST.SESSION.MEMBER_ROLE.MEMBER,
            status: CONST.SESSION.MEMBER_STATUS.ACTIVE,
          },
        },
        entries: {e1: drink},
        join_code: 'ABC234',
      },
    } as never);
    await settle();
  }

  it('lets the admin end it with close, and no set_times', async () => {
    await seedPromotedSession(UID);
    await DS.saveDrinkingSessionData(
      UID,
      {
        ...liveSession({entries: {e1: drink}}),
        ongoing: false,
        end_time: START + 3_600_000,
      },
      SESSION_ID,
      ONYXKEYS.ONGOING_SESSION_DATA,
      true,
    );
    await waitFor(() => sentOps().length >= 1);
    await settle();

    expect(opTypes()).toEqual([CONST.SESSION_OP.TYPE.CLOSE]);
    expect(sentOps().at(0)?.payload).toEqual({end_time: START + 3_600_000});
    expect(sentSessionUpserts()).toHaveLength(0);

    // The saved copy that replaces the stored one stays a projection, so the
    // summary the host lands on offers nothing a shared session refuses.
    const cached = await readOnyx<Record<string, Record<string, unknown>>>(
      ONYXKEYS.CACHED_DRINKING_SESSIONS,
    );
    expect(cached?.[UID]?.[SESSION_ID]).toMatchObject({
      shared: true,
      ongoing: false,
    });
  });

  it('sends no end for a member who is not the admin', async () => {
    await seedPromotedSession(OTHER_UID);
    DS.updateNote(liveSession(), 'my own note');
    await waitFor(() => sentOps().length === 1);
    await DS.saveDrinkingSessionData(
      UID,
      {
        ...liveSession({entries: {e1: drink}}),
        ongoing: false,
        end_time: START + 3_600_000,
      },
      SESSION_ID,
      ONYXKEYS.ONGOING_SESSION_DATA,
      true,
    );
    await settle();

    expect(opTypes()).toEqual([CONST.SESSION_OP.TYPE.SET_NOTE]);
  });

  it('still logs drinks and keeps the note and blackout private', async () => {
    await seedPromotedSession(UID);
    DS.updateDrinks(
      SESSION_ID,
      'wine',
      1,
      CONST.DRINKS.ACTIONS.ADD,
      DRINKS_TO_UNITS,
    );
    await waitFor(() => sentOps().length === 1);
    DS.updateNote(liveSession(), 'a good night');
    await waitFor(() => sentOps().length === 2);
    DS.updateBlackout(liveSession(), true);
    await waitFor(() => sentOps().length === 3);

    expect(opTypes()).toEqual([
      CONST.SESSION_OP.TYPE.ADD_ENTRY,
      CONST.SESSION_OP.TYPE.SET_NOTE,
      CONST.SESSION_OP.TYPE.SET_BLACKOUT,
    ]);
  });

  it('changes nothing for a rename, a time, a timezone or a date', async () => {
    await seedPromotedSession(UID);
    DS.updateSessionName(SESSION_ID, liveSession(), 'Saturday brunch');
    DS.setSessionTimes(SESSION_ID, START - 3_600_000, START);
    DS.updateTimezone(liveSession(), 'America/New_York');
    await DS.updateSessionDate(
      SESSION_ID,
      liveSession({entries: {e1: drink}}),
      '2023-11-15' as DateString,
      true,
    );
    await settle();

    expect(sentOps()).toHaveLength(0);
    const buffer = await readBuffer();
    expect(buffer).toMatchObject({
      name: 'Friday evening',
      start_time: START,
      timezone: 'Europe/Prague',
    });
  });

  it('never sends a delete', async () => {
    await seedPromotedSession(UID);
    await DS.sendSessionDelete(UID, SESSION_ID, true);
    await settle();

    expect(mockXhr).not.toHaveBeenCalled();
    expect(await readBuffer()).toBeDefined();
  });

  it('takes back a late drink the server refuses (422)', async () => {
    await seedPromotedSession(OTHER_UID);
    let refuse: (() => void) | undefined;
    let isRefused = false;
    mockXhr.mockImplementation((command: string) => {
      if (command !== WRITE_COMMANDS.SESSION_OP) {
        return okResponse();
      }
      // Answered on cue, so the drink shows first.
      return new Promise((_resolve, reject) => {
        refuse = () => {
          isRefused = true;
          reject(
            Object.assign(new Error('Outside the session window'), {
              status: '422',
            }),
          );
        };
      });
    });

    DS.updateDrinks(
      SESSION_ID,
      'wine',
      1,
      CONST.DRINKS.ACTIONS.ADD,
      DRINKS_TO_UNITS,
    );
    await settle();
    // What the live screen shows is the stored buffer, so that is what the
    // refusal has to take the drink out of.
    const shown = async () =>
      Object.keys(
        (await readOnyx<DrinkingSession>(ONYXKEYS.ONGOING_SESSION_DATA))
          ?.entries ?? {},
      ).sort();
    expect(await shown()).toHaveLength(2);

    await waitFor(() => !!refuse);
    refuse?.();
    await waitFor(() => isRefused && PersistedRequests.getAll().length === 0);
    await settle();

    expect(await shown()).toEqual(['e1']);
    expect(sentOps()).toHaveLength(1);
  });

  it('empties the live buffer once the host closes the session', async () => {
    mockFlags = {...mockFlags, SHARED_SESSIONS: true};
    await seedPromotedSession(OTHER_UID);
    expect(
      await readOnyx<DrinkingSession>(ONYXKEYS.ONGOING_SESSION_DATA),
    ).toMatchObject({id: SESSION_ID});

    await Onyx.merge(SHARED_KEY as never, {ongoing: false} as never);
    await settle();

    expect(
      await readOnyx<DrinkingSession>(ONYXKEYS.ONGOING_SESSION_DATA),
    ).toBeUndefined();
  });

  it('keeps the live buffer while a drink of it is on its way', async () => {
    mockFlags = {...mockFlags, SHARED_SESSIONS: true};
    await seedPromotedSession(OTHER_UID);
    let answer: (() => void) | undefined;
    mockXhr.mockImplementation((command: string) => {
      if (command !== WRITE_COMMANDS.SESSION_OP) {
        return okResponse();
      }
      return new Promise(resolve => {
        answer = () => resolve(okResponse());
      });
    });
    DS.updateDrinks(
      SESSION_ID,
      'wine',
      1,
      CONST.DRINKS.ACTIONS.ADD,
      DRINKS_TO_UNITS,
    );
    await settle();

    await Onyx.merge(SHARED_KEY as never, {ongoing: false} as never);
    await settle();
    expect(
      await readOnyx<DrinkingSession>(ONYXKEYS.ONGOING_SESSION_DATA),
    ).toMatchObject({id: SESSION_ID});

    answer?.();
    await waitFor(() => PersistedRequests.getAll().length === 0);
    await settle();
    expect(
      await readOnyx<DrinkingSession>(ONYXKEYS.ONGOING_SESSION_DATA),
    ).toBeUndefined();
  });

  it('changes nothing while shared sessions are off', async () => {
    await seedPromotedSession(OTHER_UID);
    await Onyx.merge(SHARED_KEY as never, {ongoing: false} as never);
    await settle();
    expect(
      await readOnyx<DrinkingSession>(ONYXKEYS.ONGOING_SESSION_DATA),
    ).toMatchObject({id: SESSION_ID});
  });
});
