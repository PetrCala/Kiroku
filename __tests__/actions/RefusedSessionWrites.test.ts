/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what the device holds */

/**
 * What a session write leaves on this device when the server refuses it, and
 * what the user is told. Through the real pipeline (`actions/DrinkingSession`
 * -> `API.write` -> `SequentialQueue` -> rollback), with only the HTTP layer
 * stubbed, for both ways a session is written: whole (`UPDATE_SESSION`) and as
 * ops (`SESSION_OP`).
 *
 * The stub answers like the server: a write that goes through is echoed.
 */
import type {OnyxUpdate} from 'react-native-onyx';
import Onyx from 'react-native-onyx';
import {WRITE_COMMANDS} from '@libs/API/types';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import HttpsError from '@libs/Errors/HttpsError';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import * as DS from '@userActions/DrinkingSession';
import * as PersistedRequests from '@userActions/PersistedRequests';
import {deleteSessionPhoto} from '@userActions/SessionPhoto';
import CONST from '@src/CONST';
import ERRORS from '@src/ERRORS';
import type {OnyxKey} from '@src/ONYXKEYS';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  RefusedWriteList,
  UnsyncedSessionWriteList,
  UserDrinkingSessionsList,
} from '@src/types/onyx';
import type {DateString} from '@src/types/onyx/OnyxCommon';

jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

type Params = Record<string, unknown>;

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

jest.mock('react-native/Libraries/Interaction/InteractionManager', () => ({
  runAfterInteractions: (task: () => void) => {
    task();
    return {cancel: () => {}};
  },
}));

jest.setTimeout(30000);

const UID = 'uid-A';
const SESSION_ID = '-Nsession1';
const PHOTO_ID = '-Nphoto1';
// The updates two app opens and a live write in between them answer with.
const APP_OPEN_ID = 3;
const NEXT_APP_OPEN_ID = 5;
/** 23:13 on 14 November 2023 in Prague. */
const START = 1_700_000_000_000;
const END = START + 3_600_000;
const {VISIBILITY} = CONST.SESSION;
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

/** The two ways a session is written: store builds, and builds on ops. */
const WHOLE = {SESSION_OPS: false, SESSIONS_V2_SCHEMA: false};
const OPS = {SESSION_OPS: true, SESSIONS_V2_SCHEMA: true};
const BOTH_PATHS = [
  {path: 'whole session', flags: WHOLE},
  {path: 'ops', flags: OPS},
];

/** Which writes the server refuses. */
let isRefused: (command: string, data: Params) => boolean = () => false;
let refusedStatus = '422';

/**
 * Whether an answer brings its change along. The app skips that part when the
 * push of the change was there first, as after a reconnect, and then nothing
 * puts an accepted change back on top of a later undo.
 */
let hasEcho = true;

/** The change an op makes, as the server echoes it. */
function getOpEcho(data: Params): Params {
  const payload = data.payload as Params;
  switch (data.type) {
    case OP.START:
      return {...payload, ongoing: payload.type === CONST.SESSION.TYPES.LIVE};
    case OP.END:
      return {...payload, ongoing: false};
    case OP.ADD_ENTRY:
    case OP.EDIT_ENTRY: {
      const {entryId, ...entry} = payload;
      return {entries: {[entryId as string]: entry}};
    }
    case OP.DELETE_ENTRY:
      return {entries: {[payload.entryId as string]: {deleted: true}}};
    default:
      return payload;
  }
}

function getEcho(command: string, data: Params): OnyxUpdate[] {
  const echo = (session: unknown): OnyxUpdate[] => [
    {
      onyxMethod: Onyx.METHOD.MERGE,
      key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
      value: {[UID]: {[data.sessionId as string]: session}},
    } as OnyxUpdate,
  ];
  switch (command) {
    case WRITE_COMMANDS.UPDATE_SESSION:
      // A session that is still running isn't echoed.
      return (data.session as DrinkingSession).ongoing
        ? []
        : echo(data.session);
    case WRITE_COMMANDS.SESSION_OP:
      return echo(getOpEcho(data));
    case WRITE_COMMANDS.DELETE_SESSION:
      return echo(null);
    case WRITE_COMMANDS.DELETE_SESSION_PHOTO:
      return echo({photos: {[data.photoId as string]: null}});
    default:
      return [];
  }
}

async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise<void>(resolve => {
      setTimeout(resolve, 1);
    });
  }
}

/** Until the server has answered everything, and the answers are applied. */
async function waitForAnswers(): Promise<void> {
  await settle();
  const start = Date.now();
  while (PersistedRequests.getUnanswered().length > 0) {
    if (Date.now() - start > 10000) {
      throw new Error('The queue did not empty');
    }
    // eslint-disable-next-line no-await-in-loop
    await settle();
  }
  await settle();
}

async function setNetwork(isOffline: boolean): Promise<void> {
  await Onyx.merge(ONYXKEYS.NETWORK, {isOffline});
  await settle();
}

function readOnyx<T>(key: OnyxKey): Promise<T | undefined> {
  return new Promise<T | undefined>(resolve => {
    const connection = Onyx.connectWithoutView({
      key,
      callback: (value: unknown) => {
        Onyx.disconnect(connection);
        resolve((value ?? undefined) as T | undefined);
      },
    });
  });
}

const storedSession = async (id = SESSION_ID) =>
  (
    await readOnyx<UserDrinkingSessionsList>(ONYXKEYS.CACHED_DRINKING_SESSIONS)
  )?.[UID]?.[id];
const liveBuffer = () =>
  readOnyx<DrinkingSession>(ONYXKEYS.ONGOING_SESSION_DATA);

/** What the user is going to be told, one per refused write. */
async function toldErrors(): Promise<string[]> {
  const records = await readOnyx<RefusedWriteList>(ONYXKEYS.REFUSED_WRITES);
  return Object.values(records ?? {}).map(({error}) => error);
}

/** How many writes of this kind the server got. */
function sentCount(command: string): number {
  return mockXhr.mock.calls.filter(([sent]) => sent === command).length;
}

function sentOps(type?: string): Params[] {
  return (mockXhr.mock.calls as Array<[string, Params]>)
    .filter(
      ([command, data]) =>
        command === WRITE_COMMANDS.SESSION_OP && (!type || data.type === type),
    )
    .map(([, data]) => data);
}

/** A session with one drink in it, in the shape of the path under test. */
function makeSession(overrides: Partial<DrinkingSession> = {}) {
  return {
    id: SESSION_ID,
    name: 'Before',
    visibility: VISIBILITY.FRIENDS,
    start_time: START,
    end_time: END,
    blackout: false,
    note: '',
    timezone: 'Europe/Prague',
    type: CONST.SESSION.TYPES.LIVE,
    ongoing: false,
    ...(mockFlags.SESSION_OPS
      ? {
          schema_version: CONST.SESSION.SCHEMA_VERSION,
          entries: {'-Ne1': {ts: START, key: 'beer', count: 1}},
        }
      : {drinks: {[START]: {beer: 1}}}),
    ...overrides,
  } as DrinkingSession;
}

async function seedStored(session = makeSession()): Promise<DrinkingSession> {
  await Onyx.set(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
    [UID]: {[SESSION_ID]: session},
  });
  await settle();
  return session;
}

async function seedLive(): Promise<DrinkingSession> {
  const session = makeSession({ongoing: true, end_time: START});
  DSUtils.setLocalSessionCache(ONYXKEYS.ONGOING_SESSION_DATA, session);
  await Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, session);
  // The server has taken a write to it since the last app open.
  await Onyx.set(ONYXKEYS.SESSION_WRITE_ACKS, {[SESSION_ID]: APP_OPEN_ID + 1});
  await seedStored(session);
  return session;
}

/** What the live screen shows. */
const shownLive = () => DSUtils.getDrinkingSessionData(SESSION_ID);

/** Home after an app open, as far as it takes a running session for the live one. */
async function openHome(appOpenID: number): Promise<void> {
  const sessions = await readOnyx<UserDrinkingSessionsList>(
    ONYXKEYS.CACHED_DRINKING_SESSIONS,
  );
  await DS.syncLocalLiveSessionData(sessions?.[UID], appOpenID);
  await settle();
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  mockFlags = WHOLE;
  mockPushIdCounter = 0;
  isRefused = () => false;
  refusedStatus = '422';
  hasEcho = true;
  mockXhr.mockReset();
  mockXhr.mockImplementation((command: string, data: Params) =>
    isRefused(command, data)
      ? Promise.reject(
          new HttpsError({message: 'Refused', status: refusedStatus}),
        )
      : Promise.resolve({
          jsonCode: 200,
          onyxData: hasEcho ? getEcho(command, data) : [],
        }),
  );
  SequentialQueue.resetQueue();
  DSUtils.clearOngoingSessionCache();
  await Onyx.clear();
  await Onyx.multiSet({
    [ONYXKEYS.SESSION]: {authToken: 'tok'},
    [ONYXKEYS.CREDENTIALS]: {},
    [ONYXKEYS.PREFERENCES]: {drinks_to_units: DRINKS_TO_UNITS},
  });
  await setNetwork(false);
});

/**
 * Collects every state of the session without a start, which the calendar can't
 * place and throws on.
 */
function watchForPieces(): {stop: () => unknown[]} {
  const pieces: unknown[] = [];
  const connection = Onyx.connectWithoutView({
    key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
    callback: value => {
      const session = value?.[UID]?.[SESSION_ID];
      if (session && !Number.isFinite(session.start_time)) {
        pieces.push(session);
      }
    },
  });
  return {
    stop: () => {
      Onyx.disconnect(connection);
      return pieces;
    },
  };
}

describe('removing a photo', () => {
  const photo = {key: 'photos/one.webp', added_at: START} as never;

  it('puts the photo back and tells the user', async () => {
    await seedStored(makeSession({photos: {[PHOTO_ID]: photo}}));
    isRefused = () => true;

    deleteSessionPhoto(SESSION_ID, PHOTO_ID);
    await waitForAnswers();

    expect((await storedSession())?.photos).toEqual({[PHOTO_ID]: photo});
    expect(await toldErrors()).toEqual([ERRORS.SESSION.PHOTO_REMOVAL_FAILED]);
  });

  it('never leaves a piece without a start of a session deleted since', async () => {
    await seedStored(makeSession({photos: {[PHOTO_ID]: photo}}));
    isRefused = command => command === WRITE_COMMANDS.DELETE_SESSION_PHOTO;
    const watch = watchForPieces();

    await setNetwork(true);
    deleteSessionPhoto(SESSION_ID, PHOTO_ID);
    await settle();
    await DS.sendSessionDelete(UID, SESSION_ID);
    await setNetwork(false);
    await waitForAnswers();

    expect(watch.stop()).toEqual([]);
    expect(await storedSession()).toBeUndefined();
  });

  it('takes a photo that is gone already for removed', async () => {
    await seedStored(makeSession({photos: {[PHOTO_ID]: photo}}));
    isRefused = () => true;
    refusedStatus = '404';

    deleteSessionPhoto(SESSION_ID, PHOTO_ID);
    await waitForAnswers();

    expect((await storedSession())?.photos ?? {}).toEqual({});
    expect(await toldErrors()).toEqual([]);
  });

  it('says nothing when it goes through', async () => {
    await seedStored(makeSession({photos: {[PHOTO_ID]: photo}}));

    deleteSessionPhoto(SESSION_ID, PHOTO_ID);
    await waitForAnswers();

    expect((await storedSession())?.photos ?? {}).toEqual({});
    expect(await toldErrors()).toEqual([]);
  });
});

describe.each(BOTH_PATHS)('changing a saved session ($path)', ({flags}) => {
  beforeEach(() => {
    mockFlags = flags;
  });

  const rename = async (name: string) =>
    DS.updateSessionName(SESSION_ID, await storedSession(), name);

  /** Refuse the writes that carry one of these names. */
  const refuseNames = (...names: string[]) => {
    isRefused = (command, data) =>
      names.includes(
        String(
          ((data.payload ?? data.session) as {name?: string} | undefined)?.name,
        ),
      );
  };

  it('undoes a refused name and tells the user', async () => {
    const session = await seedStored();
    refuseNames('First');

    await rename('First');
    await waitForAnswers();

    expect(await storedSession()).toEqual(session);
    expect(await toldErrors()).toEqual([ERRORS.SESSION.CHANGE_FAILED]);
  });

  it('undoes a refused visibility and tells the user', async () => {
    const session = await seedStored();
    isRefused = () => true;

    DS.updateSessionVisibility(SESSION_ID, session, VISIBILITY.PRIVATE);
    await waitForAnswers();

    expect(await storedSession()).toEqual(session);
    expect(await toldErrors()).toEqual([ERRORS.SESSION.CHANGE_FAILED]);
  });

  it.each([
    {refused: 'First', shown: 'Second', isEchoed: true},
    {refused: 'Second', shown: 'First', isEchoed: true},
    {refused: 'Second', shown: 'First', isEchoed: false},
  ])(
    'ends on the accepted one when $refused of two names is refused (echo: $isEchoed)',
    async ({refused, shown, isEchoed}) => {
      await seedStored();
      refuseNames(refused);
      hasEcho = isEchoed;

      await setNetwork(true);
      await rename('First');
      await settle();
      await rename('Second');
      await settle();
      expect((await storedSession())?.name).toBe('Second');
      await setNetwork(false);
      await waitForAnswers();

      expect((await storedSession())?.name).toBe(shown);
      expect(await toldErrors()).toEqual([ERRORS.SESSION.CHANGE_FAILED]);
    },
  );

  it('never leaves a piece without a start of a session deleted since', async () => {
    await seedStored();
    refuseNames('First');
    const watch = watchForPieces();

    await setNetwork(true);
    await rename('First');
    await settle();
    await DS.sendSessionDelete(UID, SESSION_ID);
    await setNetwork(false);
    await waitForAnswers();

    expect(watch.stop()).toEqual([]);
    expect(await storedSession()).toBeUndefined();
  });
});

describe('changing the live session (ops)', () => {
  beforeEach(() => {
    mockFlags = OPS;
  });

  const rename = (name: string) =>
    DS.updateSessionName(SESSION_ID, shownLive(), name);

  it.each([
    {
      change: 'the note',
      make: () => DS.updateNote(shownLive(), 'After'),
      type: OP.SET_NOTE,
    },
    {
      change: 'the caption',
      make: () => DS.updateCaption(shownLive(), 'After'),
      type: OP.SET_CAPTION,
    },
    {
      change: 'the visibility',
      make: () =>
        DS.updateSessionVisibility(SESSION_ID, shownLive(), VISIBILITY.PRIVATE),
      type: OP.SET_VISIBILITY,
    },
    {
      change: 'the blackout',
      make: () => DS.updateBlackout(shownLive(), true),
      type: OP.SET_BLACKOUT,
    },
    {
      change: 'the timezone',
      make: () => DS.updateTimezone(shownLive(), 'Asia/Tokyo'),
      type: OP.SET_TIMES,
    },
    {
      change: 'the start',
      make: () => DS.setSessionTimes(SESSION_ID, START - 600_000, START),
      type: OP.SET_TIMES,
    },
  ])('undoes $change and tells the user', async ({make, type}) => {
    const session = await seedLive();
    isRefused = () => true;

    make();
    await waitForAnswers();

    expect(sentOps(type)).toHaveLength(1);
    expect(await liveBuffer()).toEqual(session);
    expect(await toldErrors()).toEqual([ERRORS.SESSION.CHANGE_FAILED]);
  });

  it('keeps the accepted name when a second one is refused', async () => {
    await seedLive();
    hasEcho = false;
    isRefused = (_command, data) =>
      (data.payload as {name?: string}).name === 'Second';

    await setNetwork(true);
    rename('First');
    await settle();
    rename('Second');
    await settle();
    expect((await liveBuffer())?.name).toBe('Second');
    await setNetwork(false);
    await waitForAnswers();

    expect((await liveBuffer())?.name).toBe('First');
    expect(shownLive()?.name).toBe('First');
  });

  // What the live screen reads has to go back as well, or the same name looks
  // like no change at all.
  it('sends the same name again when the user retries', async () => {
    await seedLive();
    isRefused = () => true;
    rename('After');
    await waitForAnswers();
    expect(shownLive()?.name).toBe('Before');

    isRefused = () => false;
    rename('After');
    await waitForAnswers();

    expect(sentOps(OP.RENAME)).toHaveLength(2);
    expect((await liveBuffer())?.name).toBe('After');
  });

  it('never puts the old name on the next live session', async () => {
    const session = await seedLive();
    isRefused = (_command, data) => data.type === OP.RENAME;

    await setNetwork(true);
    rename('After');
    await settle();
    await DS.saveDrinkingSessionData(
      UID,
      {...session, ...shownLive(), ongoing: false, end_time: END},
      SESSION_ID,
      ONYXKEYS.ONGOING_SESSION_DATA,
      true,
    );
    await DS.startLiveDrinkingSession(
      {uid: UID} as never,
      'Europe/Prague',
      'plus_live',
    );
    const next = await liveBuffer();
    await setNetwork(false);
    await waitForAnswers();

    expect(next?.id).not.toBe(SESSION_ID);
    expect((await liveBuffer())?.id).toBe(next?.id);
    expect((await liveBuffer())?.name).toBe(next?.name);
  });

  it('stays quiet about the drinks that move along with the date', async () => {
    const session = await seedLive();
    isRefused = (_command, data) => data.type === OP.EDIT_ENTRY;

    await DS.updateSessionDate(
      SESSION_ID,
      session,
      '2023-11-13' as DateString,
      true,
    );
    await waitForAnswers();

    expect(sentOps(OP.SET_TIMES)).toHaveLength(1);
    expect(sentOps(OP.EDIT_ENTRY)).toHaveLength(1);
    expect(await toldErrors()).toEqual([]);
  });
});

describe('logging drinks', () => {
  const addBeer = () =>
    DS.updateDrinks(
      SESSION_ID,
      'beer',
      1,
      CONST.DRINKS.ACTIONS.ADD,
      DRINKS_TO_UNITS,
    );

  it('says nothing about a refused drink of a live session (ops)', async () => {
    mockFlags = OPS;
    await seedLive();
    isRefused = () => true;

    addBeer();
    await waitForAnswers();
    DS.updateDrinks(
      SESSION_ID,
      'beer',
      1,
      CONST.DRINKS.ACTIONS.REMOVE,
      DRINKS_TO_UNITS,
    );
    await waitForAnswers();

    expect(sentOps(OP.ADD_ENTRY)).toHaveLength(1);
    expect(sentOps()).toHaveLength(2);
    expect(await toldErrors()).toEqual([]);
  });

  it('says nothing about a refused live flush (whole session)', async () => {
    const session = await seedLive();
    isRefused = () => true;

    addBeer();
    DS.sendPendingLiveSessionSave(SESSION_ID);
    await waitForAnswers();

    expect(sentCount(WRITE_COMMANDS.UPDATE_SESSION)).toBeGreaterThan(0);
    expect(await toldErrors()).toEqual([]);
    expect(await liveBuffer()).toMatchObject({drinks: session.drinks});
  });
});

describe('ending or saving a session', () => {
  const endLive = (session: DrinkingSession) =>
    DS.saveDrinkingSessionData(
      UID,
      {...session, ongoing: false, end_time: END},
      SESSION_ID,
      ONYXKEYS.ONGOING_SESSION_DATA,
      true,
    );

  it('keeps a session it could not save, says so, and tries again silently (whole session)', async () => {
    const session = await seedLive();
    isRefused = () => true;

    await endLive(session);
    await waitForAnswers();

    expect(await storedSession()).toMatchObject({
      ongoing: false,
      drinks: session.drinks,
    });
    const parked = () =>
      readOnyx<UnsyncedSessionWriteList>(ONYXKEYS.UNSYNCED_SESSION_WRITES);
    expect((await parked())?.[SESSION_ID]).toBeDefined();
    expect(await toldErrors()).toEqual([ERRORS.SESSION.NOT_SAVED_YET]);

    // The next launch.
    await Onyx.set(ONYXKEYS.REFUSED_WRITES, null);
    DS.resendUnsyncedSessionWrites();
    await waitForAnswers();

    expect(sentCount(WRITE_COMMANDS.UPDATE_SESSION)).toBe(2);
    expect((await parked())?.[SESSION_ID]).toBeDefined();
    expect(await toldErrors()).toEqual([]);
  });

  it('is running again when its end is refused, with every drink in it (ops)', async () => {
    mockFlags = OPS;
    const session = await seedLive();
    isRefused = (_command, data) => data.type === OP.END;

    await setNetwork(true);
    DS.updateDrinks(
      SESSION_ID,
      'wine',
      1,
      CONST.DRINKS.ACTIONS.ADD,
      DRINKS_TO_UNITS,
    );
    await settle();
    await endLive({...session, ...shownLive()});
    await settle();
    await setNetwork(false);
    await waitForAnswers();

    const stored = await storedSession();
    expect(stored).toMatchObject({ongoing: true});
    expect(Object.keys(stored?.entries ?? {})).toHaveLength(2);
    expect(await toldErrors()).toEqual([ERRORS.SESSION.SAVE_FAILED]);

    await openHome(NEXT_APP_OPEN_ID);
    expect(await liveBuffer()).toMatchObject({
      id: SESSION_ID,
      ongoing: true,
      entries: stored?.entries,
    });
  });

  it.each([
    {history: 'did not have it', held: undefined, ongoing: true, end: END},
    {
      history: 'had it ended',
      held: {ongoing: false},
      ongoing: false,
      end: START,
    },
  ])(
    'undoes a refused end also when the history $history (ops)',
    async ({held, ongoing, end}) => {
      mockFlags = OPS;
      const session = await seedLive();
      await Onyx.set(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
        [UID]: held ? {[SESSION_ID]: {...session, ...held}} : {},
      });
      await settle();
      isRefused = () => true;

      await endLive(session);
      await waitForAnswers();

      expect(sentOps(OP.END)).toHaveLength(1);
      expect(await storedSession()).toMatchObject({ongoing, end_time: end});
      expect(new Set(await toldErrors())).toEqual(
        new Set([ERRORS.SESSION.SAVE_FAILED]),
      );
    },
  );

  it('undoes every refused change of an edited session, drinks included (ops)', async () => {
    mockFlags = OPS;
    const session = await seedStored();
    isRefused = () => true;

    await DS.saveDrinkingSessionData(
      UID,
      makeSession({
        note: 'After',
        entries: {
          '-Ne1': {ts: START, key: 'beer', count: 3},
          '-Ne2': {ts: START + 1000, key: 'wine', count: 1},
        } as unknown as DrinkingSession['entries'],
      }),
      SESSION_ID,
      ONYXKEYS.EDIT_SESSION_DATA,
    );
    await waitForAnswers();

    expect(sentOps().map(op => op.type)).toEqual(
      expect.arrayContaining([OP.SET_NOTE, OP.EDIT_ENTRY, OP.ADD_ENTRY]),
    );
    expect(await storedSession()).toMatchObject({
      note: session.note,
      entries: {'-Ne1': {count: 1}},
    });
    expect((await storedSession())?.entries).not.toHaveProperty('-Ne2');
    expect(await toldErrors()).toEqual(
      sentOps().map(() => ERRORS.SESSION.SAVE_FAILED),
    );
  });

  it('leaves nothing of a new session the server refused (ops)', async () => {
    mockFlags = OPS;
    isRefused = () => true;

    await DS.saveDrinkingSessionData(
      UID,
      makeSession({type: CONST.SESSION.TYPES.EDIT}),
      SESSION_ID,
      ONYXKEYS.EDIT_SESSION_DATA,
    );
    await settle();
    await waitForAnswers();

    expect(sentOps(OP.START)).toHaveLength(1);
    expect(sentOps(OP.ADD_ENTRY)).toHaveLength(1);
    expect(await storedSession()).toBeUndefined();
    expect(await toldErrors()).toEqual(
      sentOps().map(() => ERRORS.SESSION.SAVE_FAILED),
    );
  });

  it('has a new session whole when only a drink of it was refused (ops)', async () => {
    mockFlags = OPS;
    isRefused = (_command, data) =>
      (data.payload as {entryId?: string}).entryId === '-Ne2';

    await DS.saveDrinkingSessionData(
      UID,
      makeSession({
        type: CONST.SESSION.TYPES.EDIT,
        entries: {
          '-Ne1': {ts: START, key: 'beer', count: 1},
          '-Ne2': {ts: START + 1000, key: 'wine', count: 1},
        } as unknown as DrinkingSession['entries'],
      }),
      SESSION_ID,
      ONYXKEYS.EDIT_SESSION_DATA,
    );
    await waitForAnswers();

    expect(await storedSession()).toMatchObject({
      start_time: START,
      name: 'Before',
      entries: {'-Ne1': {key: 'beer', count: 1}},
    });
    expect((await storedSession())?.entries).not.toHaveProperty('-Ne2');
  });
});

describe.each(BOTH_PATHS)('deleting a session ($path)', ({flags}) => {
  beforeEach(() => {
    mockFlags = flags;
  });

  const discardLive = () =>
    DS.removeDrinkingSessionData(
      UID,
      SESSION_ID,
      ONYXKEYS.ONGOING_SESSION_DATA,
      true,
    );

  it('puts a saved session back and tells the user', async () => {
    const session = await seedStored();
    isRefused = () => true;

    await DS.sendSessionDelete(UID, SESSION_ID);
    await waitForAnswers();

    expect(await storedSession()).toEqual(session);
    expect(await toldErrors()).toEqual([ERRORS.SESSION.DELETE_FAILED]);
    // An old session, which no app open would put right: it's read again.
    expect(await readOnyx(ONYXKEYS.SESSIONS_HISTORY_BASELINE)).toMatchObject({
      suspect: true,
    });
  });

  it('leaves a session ended when only its delete is refused', async () => {
    const session = await seedLive();
    hasEcho = false;
    isRefused = command => command === WRITE_COMMANDS.DELETE_SESSION;

    await setNetwork(true);
    await DS.saveDrinkingSessionData(
      UID,
      {...session, ongoing: false, end_time: END},
      SESSION_ID,
      ONYXKEYS.ONGOING_SESSION_DATA,
      true,
    );
    await settle();
    await DS.sendSessionDelete(UID, SESSION_ID);
    await setNetwork(false);
    await waitForAnswers();

    expect(await storedSession()).toMatchObject({
      ongoing: false,
      end_time: END,
    });
    expect(await toldErrors()).toEqual([ERRORS.SESSION.DELETE_FAILED]);
  });

  it('has a refused discard running again, with its drinks', async () => {
    const session = await seedLive();
    // The history can lack the drinks of a session that is still running.
    await seedStored(
      makeSession({
        ongoing: true,
        end_time: START,
        drinks: undefined,
        entries: undefined,
      }),
    );
    isRefused = command => command === WRITE_COMMANDS.DELETE_SESSION;

    await discardLive();
    await waitForAnswers();

    expect(await storedSession()).toMatchObject(session);
    expect(await toldErrors()).toEqual([ERRORS.SESSION.DISCARD_FAILED]);

    await openHome(NEXT_APP_OPEN_ID);
    expect(await liveBuffer()).toMatchObject(session);
  });

  it('leaves the next live session alone', async () => {
    await seedLive();
    isRefused = command => command === WRITE_COMMANDS.DELETE_SESSION;

    await setNetwork(true);
    await discardLive();
    await DS.startLiveDrinkingSession(
      {uid: UID} as never,
      'Europe/Prague',
      'plus_live',
    );
    const next = (await liveBuffer())?.id;
    await setNetwork(false);
    await waitForAnswers();
    await openHome(NEXT_APP_OPEN_ID);

    expect(next).toBeDefined();
    expect(next).not.toBe(SESSION_ID);
    expect((await liveBuffer())?.id).toBe(next);
    expect(await storedSession()).toBeDefined();
  });

  it('does not come back at the next launch when its save was refused before', async () => {
    const session = await seedStored();
    await Onyx.set(ONYXKEYS.UNSYNCED_SESSION_WRITES, {
      [SESSION_ID]: {
        sessionId: SESSION_ID,
        session,
        userID: UID,
        sessionIsLive: false,
        enqueuedAt: START,
      },
    });

    await DS.sendSessionDelete(UID, SESSION_ID);
    await waitForAnswers();
    DS.resendUnsyncedSessionWrites();
    await waitForAnswers();

    expect(sentCount(WRITE_COMMANDS.DELETE_SESSION)).toBe(1);
    expect(sentCount(WRITE_COMMANDS.UPDATE_SESSION)).toBe(0);
    expect(await storedSession()).toBeUndefined();
  });

  it('says nothing about a draft that was never saved', async () => {
    await Onyx.set(
      ONYXKEYS.EDIT_SESSION_DATA,
      makeSession({type: CONST.SESSION.TYPES.EDIT}),
    );
    await settle();
    isRefused = () => true;

    await DS.removeDrinkingSessionData(
      UID,
      SESSION_ID,
      ONYXKEYS.EDIT_SESSION_DATA,
    );
    await waitForAnswers();

    expect(sentCount(WRITE_COMMANDS.DELETE_SESSION)).toBe(1);
    expect(await storedSession()).toBeUndefined();
    expect(await toldErrors()).toEqual([]);
  });
});

describe('starting a live session', () => {
  it('tells the user, and keeps the session and its drinks (ops)', async () => {
    mockFlags = OPS;
    // Without the start, the server has no session for anything that follows.
    isRefused = command => command === WRITE_COMMANDS.SESSION_OP;

    await setNetwork(true);
    await DS.startLiveDrinkingSession(
      {uid: UID} as never,
      'Europe/Prague',
      'plus_live',
    );
    const id = (await liveBuffer())?.id ?? '';
    await setNetwork(false);
    await waitForAnswers();

    expect(await toldErrors()).toEqual([ERRORS.SESSION.START_FAILED]);
    expect(await liveBuffer()).toMatchObject({id, ongoing: true});
    expect(await storedSession(id)).toMatchObject({ongoing: true});
    // For what must not count on the server knowing it (nearby friends).
    expect(await readOnyx(ONYXKEYS.REFUSED_LIVE_SESSION)).toBe(id);

    // A drink is undone without a word, as ever.
    DS.updateDrinks(id, 'beer', 1, CONST.DRINKS.ACTIONS.ADD, DRINKS_TO_UNITS);
    await waitForAnswers();
    expect(sentOps(OP.ADD_ENTRY)).toHaveLength(1);
    expect(await toldErrors()).toEqual([ERRORS.SESSION.START_FAILED]);

    // The end is where the user hears of it again.
    await DS.saveDrinkingSessionData(
      UID,
      {...makeSession(), ...(await liveBuffer()), ongoing: false},
      id,
      ONYXKEYS.ONGOING_SESSION_DATA,
      true,
    );
    await waitForAnswers();
    expect(await toldErrors()).toContain(ERRORS.SESSION.SAVE_FAILED);
    expect(await storedSession(id)).toMatchObject({ongoing: true});
  });

  it('has nothing to note when the server takes it (ops)', async () => {
    mockFlags = OPS;
    isRefused = (_command, params) => params.type === OP.ADD_ENTRY;

    await DS.startLiveDrinkingSession(
      {uid: UID} as never,
      'Europe/Prague',
      'plus_live',
    );
    await waitForAnswers();
    const id = (await liveBuffer())?.id ?? '';
    DS.updateDrinks(id, 'beer', 1, CONST.DRINKS.ACTIONS.ADD, DRINKS_TO_UNITS);
    await waitForAnswers();

    expect(sentOps(OP.ADD_ENTRY)).toHaveLength(1);
    expect(await readOnyx(ONYXKEYS.REFUSED_LIVE_SESSION)).toBeUndefined();
  });

  it('sends the session again without a word (whole session)', async () => {
    let refusals = 0;
    isRefused = () => {
      refusals += 1;
      return refusals === 1;
    };

    await DS.startLiveDrinkingSession(
      {uid: UID} as never,
      'Europe/Prague',
      'plus_live',
    );
    await waitForAnswers();

    expect(await toldErrors()).toEqual([]);
    expect(await liveBuffer()).toMatchObject({ongoing: true});
  });
});

describe('a shared session', () => {
  it('has its own notice, so none of these (ops)', async () => {
    mockFlags = {...OPS, SHARED_SESSIONS: true};
    const session = await seedStored(makeSession({shared: true}));
    isRefused = () => true;

    await setNetwork(true);
    DS.updateSessionVisibility(SESSION_ID, session, VISIBILITY.PRIVATE);
    await settle();
    // The host moves the start while the change is on its way.
    await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
      [UID]: {[SESSION_ID]: {start_time: START - 1000}},
    });
    await setNetwork(false);
    await waitForAnswers();
    expect(await storedSession()).toMatchObject({
      visibility: VISIBILITY.FRIENDS,
      start_time: START - 1000,
    });

    await DS.saveDrinkingSessionData(
      UID,
      makeSession({shared: true, note: 'After'}),
      SESSION_ID,
      ONYXKEYS.EDIT_SESSION_DATA,
    );
    await waitForAnswers();

    expect(sentOps().length).toBeGreaterThan(1);
    expect(await toldErrors()).toEqual([]);
  });
});
