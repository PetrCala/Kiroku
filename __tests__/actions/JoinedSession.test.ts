/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds/asserts Onyx directly to model what the device holds */

/**
 * Getting into a joined session, out of it, and reading it, through the real
 * pipeline with only the HTTP layer stubbed: what goes out and in what order,
 * what each answer turns into for the screens, and which session is open here
 * afterwards.
 */
import Onyx from 'react-native-onyx';
import type {OnyxKey, OnyxUpdate} from 'react-native-onyx';
import {
  READ_COMMANDS,
  SIDE_EFFECT_REQUEST_COMMANDS,
  WRITE_COMMANDS,
} from '@libs/API/types';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import HttpsError from '@libs/Errors/HttpsError';
import * as JoinedEntriesReads from '@libs/JoinedEntriesReads';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import PusherUtils from '@libs/PusherUtils';
import * as DS from '@userActions/DrinkingSession';
import {fetchGroupFeedPage} from '@userActions/Group';
import * as JoinedSessionActions from '@userActions/JoinedSession';
import * as OnyxUpdates from '@userActions/OnyxUpdates';
import {fetchFeedPage} from '@userActions/SessionFeed';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  DrinkingSessionId,
  DrinkingSessionList,
  JoinedEntries,
  JoinedSession,
  UserDrinkingSessionsList,
} from '@src/types/onyx';

/** Whether the person lets the app collect how it's used. */
let mockHasYes = false;
jest.mock('@libs/ProductEvents/EventBuffer', () => ({
  isOn: () => mockHasYes,
  isOff: () => !mockHasYes,
  getPeriod: () => 0,
  log: jest.fn(),
}));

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
      : ['SHARED_SESSIONS', 'SESSION_OPS', 'SESSIONS_V2_SCHEMA'].includes(flag),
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
const CODE = 'ABC234';
const LIVE = '-Nlive';
const PAST = '-Npast';
const LINK_ID = '-Nlink';
const LINK_KEY = `${ONYXKEYS.COLLECTION.JOINED_SESSION}${LINK_ID}` as const;
const ENTRIES_KEY = `${ONYXKEYS.COLLECTION.JOINED_ENTRIES}${LINK_ID}` as const;
const START = 1_700_000_000_000;
const OP = CONST.SESSION_OP.TYPE;
const {
  GET_JOINED_SESSION_CODE,
  RESET_JOINED_SESSION_CODE,
  INVITE_TO_JOINED_SESSION,
  CANCEL_JOINED_INVITE,
  JOIN_JOINED_SESSION,
  RESPOND_JOINED_INVITE,
  LEAVE_JOINED_SESSION,
  GET_SHARED_SESSION_PREVIEW,
} = SIDE_EFFECT_REQUEST_COMMANDS;
const {
  OPEN_JOINED_SESSION,
  OPEN_JOINED_ENTRIES,
  OPEN_SESSION_FEED,
  OPEN_GROUP_FEED,
} = READ_COMMANDS;

const DRINKS_TO_UNITS = {
  small_beer: 0.5,
  beer: 1,
  cocktail: 1.5,
  other: 1,
  strong_shot: 1,
  weak_shot: 0.5,
  wine: 1,
};

function ownSession(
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
    ...overrides,
  };
}

function link(sessionId: DrinkingSessionId): JoinedSession {
  return {
    id: LINK_ID,
    members: {
      [ME]: {status: 'active', session_id: sessionId, joined_at: 2},
      [SAM]: {status: 'active', session_id: '-Nsam', joined_at: 1},
    },
    member_profiles: {[SAM]: {display_name: 'Sam', photo_url: ''}},
  };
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
const readStored = async () =>
  (
    await readOnyx<UserDrinkingSessionsList>(ONYXKEYS.CACHED_DRINKING_SESSIONS)
  )?.[ME];

type Sent = {
  type?: string;
  sessionId?: DrinkingSessionId;
  start?: {sessionId: DrinkingSessionId; start_time: number; type?: string};
};

const calls = () => mockXhr.mock.calls as Array<[string, Sent]>;

/** What went out, in order: an op by its type, the rest by the command. */
function sent(): unknown[] {
  return calls().map(([command, data]) =>
    command === WRITE_COMMANDS.SESSION_OP ? data.type : command,
  );
}

/** What each request of a command said, without what every request says. */
function sentData(command: string): Array<Record<string, unknown>> {
  return calls()
    .filter(([name]) => name === command)
    .map(([, data]) => {
      const {
        appversion: _version,
        apiRequestType: _type,
        pusherSocketID: _socket,
        ...own
      } = data as Record<string, unknown>;
      return own;
    });
}

function patchOwn(
  sessionId: DrinkingSessionId,
  patch: Record<string, unknown>,
): OnyxUpdate {
  return {
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
    value: {[ME]: {[sessionId]: patch}},
  };
}

/** What the server says to a join: the link, and the user's session in it. */
function landed(data: Sent) {
  const sessionId = data.sessionId ?? data.start?.sessionId ?? '';
  const {start} = data;
  const isEdit = start?.type === CONST.SESSION.TYPES.EDIT;
  return {
    jsonCode: 200,
    joinedId: LINK_ID,
    sessionId,
    onyxData: [
      ...(start
        ? [
            patchOwn(sessionId, {
              ...ownSession(sessionId, {ongoing: !isEdit}),
              end_time: start.start_time,
              ...start,
              sessionId: null,
            }),
          ]
        : []),
      patchOwn(sessionId, {
        start_time: start?.start_time ?? START,
        ongoing: !isEdit && sessionId !== PAST,
        joined_id: LINK_ID,
      }),
      {
        onyxMethod: Onyx.METHOD.SET,
        key: LINK_KEY,
        value: link(sessionId),
      },
    ],
  };
}

type Answer = Record<string, unknown> | Error;
type Answers = Record<string, Answer | ((data: Sent) => Answer)>;

/** Answer each command as told, a join with a yes, and the rest with nothing. */
function answer(answers: Answers = {}): void {
  mockXhr.mockImplementation((command: string, data: Sent) => {
    const told = answers[command];
    const fallback =
      command === JOIN_JOINED_SESSION || command === RESPOND_JOINED_INVITE
        ? landed(data)
        : {jsonCode: 200, onyxData: []};
    const given = typeof told === 'function' ? told(data) : (told ?? fallback);
    return given instanceof Error
      ? Promise.reject(given)
      : Promise.resolve(given);
  });
}

/** A refusal as `HttpUtils` throws it. */
function refusal(status: number, body: Record<string, unknown> = {}) {
  return new HttpsError({
    message: `HTTP ${status}`,
    status: String(status),
    data: {jsonCode: status, onyxData: [], message: 'No', ...body},
  });
}

const lost = () => new Error(CONST.ERROR.FAILED_TO_FETCH);

async function setOffline(isOffline: boolean): Promise<void> {
  await Onyx.merge(ONYXKEYS.NETWORK, {isOffline});
}

/** What the device holds: a live session, open here or not, and others. */
async function seed({
  live,
  stored = {},
}: {
  live?: DrinkingSession;
  stored?: DrinkingSessionList;
}): Promise<void> {
  DSUtils.setLocalSessionCache(ONYXKEYS.ONGOING_SESSION_DATA, live);
  await Onyx.multiSet({
    [ONYXKEYS.ONGOING_SESSION_DATA]: live ?? null,
    [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {
      [ME]: {...(live ? {[LIVE]: live} : {}), ...stored},
    },
  });
  await settle();
}

const past = () =>
  ownSession(PAST, {ongoing: false, end_time: START + 3_600_000});

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  mockAreJoinedSessionsOn = true;
  mockPushIdCounter = 0;
  mockXhr.mockReset();
  answer();
  SequentialQueue.resetQueue();
  DSUtils.clearOngoingSessionCache();
  await Onyx.clear();
  await Onyx.multiSet({
    // Resolve NetworkStore readiness (it waits for SESSION + CREDENTIALS).
    [ONYXKEYS.SESSION]: {authToken: 'tok', userID: ME},
    [ONYXKEYS.CREDENTIALS]: {autoGeneratedLogin: 'x'},
    [ONYXKEYS.NETWORK]: {isOffline: false},
    [ONYXKEYS.PREFERENCES]: {drinks_to_units: DRINKS_TO_UNITS},
    [ONYXKEYS.ONYX_UPDATES_LAST_UPDATE_ID_APPLIED_TO_CLIENT]: 7,
  });
  await seed({live: ownSession(LIVE), stored: {[PAST]: past()}});
});

describe('joining with a code', () => {
  it('links the live session, and leaves it as it is', async () => {
    expect(await JoinedSessionActions.joinWithCode(CODE)).toEqual({
      kind: 'ok',
      joinedID: LINK_ID,
      sessionId: LIVE,
      isLive: true,
    });
    expect(sentData(JOIN_JOINED_SESSION)).toEqual([
      {code: CODE, sessionId: LIVE},
    ]);
    await settle();
    expect(await readLive()).toEqual(ownSession(LIVE, {joined_id: LINK_ID}));
    expect(await readOnyx(LINK_KEY)).toEqual(link(LIVE));
  });

  it('waits until everything logged in it has got to the server', async () => {
    await setOffline(true);
    await settle();
    DS.addSessionEntry(LIVE, {
      drinkKey: 'beer',
      drinksToUnits: DRINKS_TO_UNITS,
    });
    await settle();
    expect(await JoinedSessionActions.joinWithCode(CODE)).toEqual({
      kind: 'offline',
    });
    expect(sent()).toEqual([]);

    // Back online, with the server slow to answer the drink.
    let takeDrink: (response: unknown) => void = () => {};
    const taken = new Promise(resolve => {
      takeDrink = resolve;
    });
    mockXhr.mockImplementation((command: string, data: Sent) =>
      command === WRITE_COMMANDS.SESSION_OP
        ? taken
        : Promise.resolve(landed(data)),
    );
    await setOffline(false);
    const joining = JoinedSessionActions.joinWithCode(CODE);
    await settle();
    expect(sent()).toEqual([OP.ADD_ENTRY]);
    takeDrink({jsonCode: 200, onyxData: []});
    expect(await joining).toMatchObject({kind: 'ok'});
    expect(sent()).toEqual([OP.ADD_ENTRY, JOIN_JOINED_SESSION]);
  });

  it('starts one with it when there is none, and opens it here', async () => {
    await seed({stored: {[PAST]: past()}});
    const before = Date.now();
    const result = await JoinedSessionActions.joinWithCode(CODE);
    expect(result).toEqual({
      kind: 'ok',
      joinedID: LINK_ID,
      sessionId: '-Nid0001',
      isLive: true,
    });
    const [{start, ...rest}] = sentData(JOIN_JOINED_SESSION);
    expect(rest).toEqual({code: CODE});
    expect(start).toEqual({
      sessionId: '-Nid0001',
      start_time: expect.any(Number) as number,
      timezone: expect.any(String) as string,
      type: 'live',
    });
    expect((start as {start_time: number}).start_time).toBeGreaterThanOrEqual(
      before,
    );
    await settle();
    expect(await readLive()).toMatchObject({
      id: '-Nid0001',
      ongoing: true,
      joined_id: LINK_ID,
    });
    // The next tap logs into it.
    expect(DSUtils.getDrinkingSessionData('-Nid0001')?.ongoing).toBe(true);
  });

  it('takes the one that runs on another device, and opens it here', async () => {
    await seed({stored: {[LIVE]: ownSession(LIVE)}});
    expect(await JoinedSessionActions.joinWithCode(CODE)).toMatchObject({
      kind: 'ok',
      sessionId: LIVE,
      isLive: true,
    });
    expect(sentData(JOIN_JOINED_SESSION)).toEqual([
      {code: CODE, sessionId: LIVE},
    ]);
    expect((await readLive())?.id).toBe(LIVE);
  });

  it('asks before it leaves another link, and says who is in that one', async () => {
    const otherKey = `${ONYXKEYS.COLLECTION.JOINED_SESSION}-Nother` as const;
    await Onyx.set(otherKey, {...link(LIVE), id: '-Nother'});
    answer({
      [JOIN_JOINED_SESSION]: data =>
        'leaveCurrent' in data
          ? landed(data)
          : refusal(409, {
              code: 'leave_joined_required',
              current_joined_id: '-Nother',
            }),
    });
    expect(await JoinedSessionActions.joinWithCode(CODE)).toEqual({
      kind: 'leave_joined_required',
      currentJoinedID: '-Nother',
      people: [{userID: SAM, name: 'Sam'}],
    });
    expect(
      await JoinedSessionActions.joinWithCode(CODE, {leaveCurrent: true}),
    ).toMatchObject({kind: 'ok'});
    expect(sentData(JOIN_JOINED_SESSION)).toEqual([
      {code: CODE, sessionId: LIVE},
      {code: CODE, sessionId: LIVE, leaveCurrent: true},
    ]);
  });

  it.each([
    ['own_session_shared', refusal(409, {code: 'own_session_shared'})],
    ['too_far_apart', refusal(422, {code: 'too_far_apart'})],
    ['session_ended', refusal(409, {code: 'session_ended'})],
    ['joined_still_live', refusal(422, {code: 'joined_still_live'})],
    ['full', refusal(409)],
    ['not_found', refusal(404)],
    ['unable', refusal(403)],
    ['rate_limited', refusal(429)],
    ['offline', lost()],
    ['unknown', refusal(500)],
    ['unknown', refusal(422)],
    ['unknown', refusal(409, {code: 'own_session_required'})],
    // What a shared session says isn't an answer about a link.
    ['full', refusal(409, {code: 'something_new'})],
  ])('says %s for a refusal of that kind', async (kind, error) => {
    answer({[JOIN_JOINED_SESSION]: error});
    expect(await JoinedSessionActions.joinWithCode(CODE)).toEqual({kind});
    await settle();
    expect(await readLive()).toEqual(ownSession(LIVE));
  });
});

describe('what a session that a join makes was opened from', () => {
  beforeEach(() => seed({}));
  afterEach(() => {
    mockHasYes = false;
  });

  const evening = {
    start_time: START - 5000,
    end_time: START,
    timezone: 'Europe/Prague' as const,
  };
  const starts = () =>
    [...sentData(JOIN_JOINED_SESSION), ...sentData(RESPOND_JOINED_INVITE)].map(
      ({start}) => start,
    );

  it('says so with the person’s yes', async () => {
    mockHasYes = true;
    await JoinedSessionActions.joinWithCode(CODE);
    await JoinedSessionActions.acceptJoinedInvite(LINK_ID, {evening});
    expect(starts()).toEqual([
      expect.objectContaining({type: 'live', opened_from: 'join'}),
      expect.objectContaining({type: 'edit', opened_from: 'join'}),
    ]);
  });

  it('leaves the key out without it', async () => {
    await JoinedSessionActions.joinWithCode(CODE);
    await JoinedSessionActions.acceptJoinedInvite(LINK_ID, {evening});
    expect(starts()).toHaveLength(2);
    starts().forEach(start => expect(start).not.toHaveProperty('opened_from'));
  });

  it('says nothing about a session that was there before', async () => {
    mockHasYes = true;
    await seed({live: ownSession(LIVE)});
    await JoinedSessionActions.joinWithCode(CODE);
    expect(starts()).toEqual([undefined]);
  });
});

describe('a join that starts a session, tried again', () => {
  beforeEach(() => seed({}));

  const startIds = () =>
    sentData(JOIN_JOINED_SESSION).map(
      ({start}) => (start as {sessionId: string} | undefined)?.sessionId,
    );

  it('asks for the same one when nobody answered', async () => {
    answer({[JOIN_JOINED_SESSION]: lost()});
    await JoinedSessionActions.joinWithCode(CODE);
    answer({[JOIN_JOINED_SESSION]: refusal(500)});
    await JoinedSessionActions.joinWithCode(CODE);
    answer();
    expect(await JoinedSessionActions.joinWithCode(CODE)).toMatchObject({
      kind: 'ok',
      sessionId: '-Nid0001',
    });
    expect(startIds()).toEqual(['-Nid0001', '-Nid0001', '-Nid0001']);
  });

  it('goes on with it when it had been started after all', async () => {
    answer({[JOIN_JOINED_SESSION]: lost()});
    await JoinedSessionActions.joinWithCode(CODE);
    // The server takes only a new id for a session to start.
    answer({
      [JOIN_JOINED_SESSION]: data =>
        data.start
          ? refusal(422)
          : landed({
              start: {sessionId: '-Nid0001', start_time: START, type: 'live'},
            }),
    });
    expect(await JoinedSessionActions.joinWithCode(CODE)).toMatchObject({
      kind: 'ok',
      sessionId: '-Nid0001',
      isLive: true,
    });
    expect(sentData(JOIN_JOINED_SESSION).at(-1)).toEqual({
      code: CODE,
      sessionId: '-Nid0001',
    });
  });

  it('asks for a new one after an answer', async () => {
    answer({[JOIN_JOINED_SESSION]: refusal(404)});
    await JoinedSessionActions.joinWithCode(CODE);
    await JoinedSessionActions.joinWithCode(CODE);
    expect(startIds()).toEqual(['-Nid0001', '-Nid0002']);
  });

  it('asks for a new one once the first has had its evening', async () => {
    answer({[JOIN_JOINED_SESSION]: lost()});
    await JoinedSessionActions.joinWithCode(CODE);
    await seed({stored: {'-Nid0001': {...past(), id: '-Nid0001'}}});
    answer();
    await JoinedSessionActions.joinWithCode(CODE);
    expect(startIds()).toEqual(['-Nid0001', '-Nid0002']);
  });
});

describe('answering an invite', () => {
  it('links the session the user picked, and opens nothing', async () => {
    expect(
      await JoinedSessionActions.acceptJoinedInvite(LINK_ID, {sessionId: PAST}),
    ).toEqual({
      kind: 'ok',
      joinedID: LINK_ID,
      sessionId: PAST,
      isLive: false,
    });
    expect(sentData(RESPOND_JOINED_INVITE)).toEqual([
      {joinedId: LINK_ID, accept: true, sessionId: PAST},
    ]);
    expect((await readStored())?.[PAST]).toEqual({
      ...past(),
      joined_id: LINK_ID,
    });
    expect((await readLive())?.id).toBe(LIVE);
  });

  it('joins with the live session when none was picked', async () => {
    expect(
      await JoinedSessionActions.acceptJoinedInvite(LINK_ID),
    ).toMatchObject({kind: 'ok', sessionId: LIVE, isLive: true});
  });

  it('makes a session of an evening that is over, and hands it over', async () => {
    const evening = {
      start_time: START - 5000,
      end_time: START,
      timezone: 'Europe/Prague' as const,
    };
    const result = await JoinedSessionActions.acceptJoinedInvite(LINK_ID, {
      evening,
    });
    expect(sentData(RESPOND_JOINED_INVITE)).toEqual([
      {
        joinedId: LINK_ID,
        accept: true,
        start: {sessionId: '-Nid0001', ...evening, type: 'edit'},
      },
    ]);
    expect(result).toMatchObject({
      kind: 'ok',
      sessionId: '-Nid0001',
      isLive: false,
      sessionToEdit: {
        start_time: START - 5000,
        end_time: START,
        ongoing: false,
      },
    });
    // The session that's running stays the live one.
    expect((await readLive())?.id).toBe(LIVE);
  });

  it('ends an evening without a known end where it started', async () => {
    await JoinedSessionActions.acceptJoinedInvite(LINK_ID, {
      evening: {start_time: START, timezone: 'Europe/Prague'},
    });
    expect(sentData(RESPOND_JOINED_INVITE)[0].start).toMatchObject({
      start_time: START,
      end_time: START,
    });
  });

  it('declines without naming a session', async () => {
    expect(await JoinedSessionActions.declineJoinedInvite(LINK_ID)).toEqual({
      kind: 'ok',
    });
    expect(sentData(RESPOND_JOINED_INVITE)).toEqual([
      {joinedId: LINK_ID, accept: false},
    ]);
  });
});

describe('having others join', () => {
  it.each([
    [
      GET_JOINED_SESSION_CODE,
      () => JoinedSessionActions.getJoinedSessionCode(LIVE),
    ],
    [
      RESET_JOINED_SESSION_CODE,
      () => JoinedSessionActions.resetJoinedSessionCode(LIVE),
    ],
  ])('%s gives the code and the link', async (command, call) => {
    answer({
      [command]: {
        jsonCode: 200,
        joinedId: LINK_ID,
        joinCode: CODE,
        onyxData: [patchOwn(LIVE, {joined_id: LINK_ID})],
      },
    });
    expect(await call()).toEqual({kind: 'ok', joinedID: LINK_ID, code: CODE});
    expect(sentData(command)).toEqual([{sessionId: LIVE}]);
    await settle();
    expect((await readLive())?.joined_id).toBe(LINK_ID);
  });

  it('says unknown for an answer without the code', async () => {
    expect(await JoinedSessionActions.getJoinedSessionCode(LIVE)).toEqual({
      kind: 'unknown',
    });
  });

  it('invites each friend once, and says what became of it', async () => {
    const invites = {[SAM]: 'invited', kim: 'unable'};
    answer({
      [INVITE_TO_JOINED_SESSION]: {
        jsonCode: 200,
        joinedId: LINK_ID,
        invites,
        onyxData: [],
      },
    });
    expect(
      await JoinedSessionActions.inviteToJoinedSession(PAST, [SAM, 'kim', SAM]),
    ).toEqual({kind: 'ok', joinedID: LINK_ID, invites});
    expect(sentData(INVITE_TO_JOINED_SESSION)).toEqual([
      {sessionId: PAST, userIds: [SAM, 'kim']},
    ]);
  });

  it('takes an invite back', async () => {
    expect(await JoinedSessionActions.cancelJoinedInvite(LINK_ID, SAM)).toEqual(
      {kind: 'ok'},
    );
    expect(sentData(CANCEL_JOINED_INVITE)).toEqual([
      {joinedId: LINK_ID, userId: SAM},
    ]);
  });
});

describe('leaving', () => {
  it('sends what is still waiting first, and keeps the session', async () => {
    const linked = ownSession(LIVE, {joined_id: LINK_ID});
    await seed({live: linked});
    await Onyx.set(LINK_KEY, link(LIVE));
    answer({
      [LEAVE_JOINED_SESSION]: {
        jsonCode: 200,
        onyxData: [
          {onyxMethod: Onyx.METHOD.SET, key: LINK_KEY, value: null},
          patchOwn(LIVE, {start_time: START, ongoing: true, joined_id: null}),
        ],
      },
    });
    await setOffline(true);
    DS.addSessionEntry(LIVE, {
      drinkKey: 'beer',
      drinksToUnits: DRINKS_TO_UNITS,
    });
    await settle();
    await setOffline(false);
    expect(await JoinedSessionActions.leaveJoinedSession(LIVE)).toEqual({
      kind: 'ok',
    });
    expect(sent()).toEqual([OP.ADD_ENTRY, LEAVE_JOINED_SESSION]);
    await settle();
    expect(await readOnyx(LINK_KEY)).toBeUndefined();
    const live = await readLive();
    expect(live).not.toHaveProperty('joined_id');
    expect(Object.keys(live?.entries ?? {})).toHaveLength(1);
  });
});

describe('reading a link', () => {
  it('asks for the link and for what is in it', async () => {
    const entries: JoinedEntries = {
      others: {kim: {display_name: 'Kim', photo_url: ''}},
    };
    answer({
      [OPEN_JOINED_SESSION]: {
        jsonCode: 200,
        onyxData: [
          {onyxMethod: Onyx.METHOD.SET, key: LINK_KEY, value: link(LIVE)},
        ],
      },
      [OPEN_JOINED_ENTRIES]: {
        jsonCode: 200,
        onyxData: [
          {onyxMethod: Onyx.METHOD.SET, key: ENTRIES_KEY, value: entries},
        ],
      },
    });
    expect(await JoinedSessionActions.openJoinedSession(LINK_ID)).toEqual({
      kind: 'ok',
    });
    expect(await JoinedSessionActions.openJoinedEntries(LINK_ID)).toEqual({
      kind: 'ok',
    });
    expect(sentData(OPEN_JOINED_SESSION)).toEqual([{joinedId: LINK_ID}]);
    expect(sentData(OPEN_JOINED_ENTRIES)).toEqual([{joinedId: LINK_ID}]);
    expect(await readOnyx(LINK_KEY)).toEqual(link(LIVE));
    expect(await readOnyx(ENTRIES_KEY)).toEqual(entries);
  });

  it.each([
    [404, 'not_found', false],
    [500, 'unknown', true],
  ])(
    'on a %i says %s, and keeps the old copy: %s',
    async (status, kind, isKept) => {
      await Onyx.multiSet({[LINK_KEY]: link(LIVE), [ENTRIES_KEY]: {items: {}}});
      answer({
        [OPEN_JOINED_SESSION]: refusal(status),
        [OPEN_JOINED_ENTRIES]: refusal(status),
      });
      expect(await JoinedSessionActions.openJoinedSession(LINK_ID)).toEqual({
        kind,
      });
      expect(await JoinedSessionActions.openJoinedEntries(LINK_ID)).toEqual({
        kind,
      });
      await settle();
      expect(!!(await readOnyx(LINK_KEY))).toBe(isKept);
      expect(!!(await readOnyx(ENTRIES_KEY))).toBe(isKept);
    },
  );

  it('asks again when somebody came or went while it was reading', async () => {
    await Onyx.set(LINK_KEY, link(LIVE));
    const kim = {status: 'active', session_id: '-Nkim', joined_at: 3} as const;
    let reads = 0;
    mockXhr.mockImplementation(async () => {
      reads += 1;
      if (reads === 1) {
        // Told of Kim while the older answer is on its way.
        await JoinedSessionActions.getJoinedSessionCode(LIVE);
        return {
          jsonCode: 200,
          onyxData: [
            {onyxMethod: Onyx.METHOD.SET, key: LINK_KEY, value: link(LIVE)},
          ],
        };
      }
      return {
        jsonCode: 200,
        lastUpdateID: 8,
        previousUpdateID: 7,
        onyxData: [
          {
            onyxMethod: Onyx.METHOD.MERGE,
            key: LINK_KEY,
            value: {members: {kim}},
          },
        ],
      };
    });
    await JoinedSessionActions.openJoinedSession(LINK_ID);
    await settle();
    expect((await readOnyx<JoinedSession>(LINK_KEY))?.members.kim).toEqual(kim);
  });
});

describe("reading the others' sessions in a link", () => {
  const anns = {owner_uid: 'ann', session_id: '-Nann', joined_id: LINK_ID};
  const entries = (name: string): JoinedEntries => ({
    as_of: START,
    items: {'ann_-Nann': {...anns, session: {start_time: START, name}}},
  });
  const read = (value: JoinedEntries) => ({
    jsonCode: 200,
    onyxData: [{onyxMethod: Onyx.METHOD.SET, key: ENTRIES_KEY, value}],
  });
  const open = () => JoinedSessionActions.openJoinedEntries(LINK_ID);
  const isCurrent = () => JoinedEntriesReads.isCurrent(LINK_ID);

  it('asks once, however many places want them at the same moment', async () => {
    answer({[OPEN_JOINED_ENTRIES]: read(entries('Pub'))});
    expect(await Promise.all([open(), open()])).toEqual([
      {kind: 'ok'},
      {kind: 'ok'},
    ]);
    expect(sent()).toEqual([OPEN_JOINED_ENTRIES]);
    await open();
    expect(sent()).toEqual([OPEN_JOINED_ENTRIES, OPEN_JOINED_ENTRIES]);
  });

  it("doesn't bring back what a push took away while it was reading", async () => {
    await Onyx.set(ENTRIES_KEY, entries('Pub'));
    const isPrivateNow: JoinedEntries = {
      as_of: START + 2,
      items: {},
      others: {ann: {display_name: 'Ann', photo_url: ''}},
    };
    let reads = 0;
    mockXhr.mockImplementation(async (command: string) => {
      if (command !== OPEN_JOINED_ENTRIES) {
        // What the push would bring, the way anything gets here.
        return {
          jsonCode: 200,
          lastUpdateID: 8,
          previousUpdateID: 7,
          onyxData: [
            {
              onyxMethod: Onyx.METHOD.MERGE,
              key: ENTRIES_KEY,
              value: {...isPrivateNow, items: {'ann_-Nann': null}},
            },
          ],
        };
      }
      reads += 1;
      if (reads > 1) {
        return read(isPrivateNow);
      }
      await JoinedSessionActions.getJoinedSessionCode(LIVE);
      return read(entries('Pub'));
    });
    expect(await open()).toEqual({kind: 'ok'});
    await settle();
    expect(reads).toBe(2);
    expect(await readOnyx(ENTRIES_KEY)).toEqual(isPrivateNow);
  });

  it('knows them to be current from a read until the device is offline', async () => {
    await setOffline(true);
    await setOffline(false);
    expect(isCurrent()).toBe(false);
    answer({[OPEN_JOINED_ENTRIES]: read(entries('Pub'))});
    await open();
    expect(isCurrent()).toBe(true);
    expect(JoinedEntriesReads.isCurrent('-Nother')).toBe(false);

    await setOffline(true);
    expect(isCurrent()).toBe(false);
    await setOffline(false);
    expect(isCurrent()).toBe(false);
    await open();
    expect(isCurrent()).toBe(true);

    // Whatever this device missed, it still hasn't got it.
    answer({[OPEN_JOINED_ENTRIES]: refusal(500)});
    await open();
    expect(isCurrent()).toBe(false);
  });
});

describe("a push about the others' sessions", () => {
  const PUSH_EVENT = 'onyxApiUpdate';
  // As `User.subscribeToUserEvents` does it.
  beforeAll(() =>
    PusherUtils.subscribeToMultiEvent(PUSH_EVENT, updates =>
      Onyx.update(updates),
    ),
  );

  const item = (owner: string, name: string) => ({
    [`${owner}_-N${owner}`]: {
      owner_uid: owner,
      session_id: `-N${owner}`,
      joined_id: LINK_ID,
      session: {start_time: START, name},
    },
  });
  const push = async (asOf: number, items: Record<string, unknown>) => {
    await OnyxUpdates.apply({
      type: CONST.ONYX_UPDATE_TYPES.PUSHER,
      lastUpdateID: 0,
      updates: [
        {
          eventType: PUSH_EVENT,
          data: [
            {
              onyxMethod: Onyx.METHOD.MERGE,
              key: ENTRIES_KEY,
              value: {as_of: asOf, items},
            },
          ],
        },
      ],
    } as unknown as Parameters<typeof OnyxUpdates.apply>[0]);
    await settle();
  };
  const answerRead = () =>
    answer({
      [OPEN_JOINED_ENTRIES]: {
        jsonCode: 200,
        onyxData: [
          {
            onyxMethod: Onyx.METHOD.SET,
            key: ENTRIES_KEY,
            value: {
              as_of: START,
              items: {...item('ann', 'Pub'), ...item('bob', 'Bar')},
            },
          },
        ],
      },
    });
  const read = () => JoinedSessionActions.openJoinedEntries(LINK_ID);

  it('says from when all of them are only while they are current', async () => {
    answerRead();
    await read();
    await push(START + 1, item('ann', 'Park'));
    expect(await readOnyx(ENTRIES_KEY)).toMatchObject({as_of: START + 1});

    answer({[OPEN_JOINED_ENTRIES]: refusal(500)});
    await read();
    await push(START + 9, item('ann', 'Home'));
    // Of Bob nobody has heard anything since.
    expect(await readOnyx(ENTRIES_KEY)).toEqual({
      as_of: START + 1,
      items: {...item('ann', 'Home'), ...item('bob', 'Bar')},
    });

    answerRead();
    await read();
    await push(START + 12, item('ann', 'Park'));
    expect(await readOnyx(ENTRIES_KEY)).toMatchObject({as_of: START + 12});
  });

  it('tells whoever shows them that they have to be read, once it is in', async () => {
    const onBehind = jest.fn();
    const stop = JoinedEntriesReads.onBehind(LINK_ID, () => {
      readOnyx(ENTRIES_KEY).then(onBehind);
    });
    answerRead();
    await read();
    await push(START + 1, item('ann', 'Park'));
    expect(onBehind).not.toHaveBeenCalled();

    answer({[OPEN_JOINED_ENTRIES]: refusal(500)});
    await read();
    await push(START + 9, item('ann', 'Home'));
    expect(onBehind).toHaveBeenCalledTimes(1);
    expect(onBehind.mock.lastCall).toMatchObject([
      {items: item('ann', 'Home')},
    ]);
    stop();
    await push(START + 10, item('ann', 'Park'));
    expect(onBehind).toHaveBeenCalledTimes(1);
  });
});

describe('who is out behind a code', () => {
  const joinedPreview = {
    start_time: START,
    member_count: 2,
    person: {profile: {display_name: 'Sam', photo_url: ''}},
  };
  const sessionPreview = {start_time: START, member_count: 3};

  it.each([
    ['joined', {joinedPreview}, joinedPreview],
    ['shared', {sessionPreview}, sessionPreview],
  ])('tells a %s session by its answer', async (type, sidecar, preview) => {
    answer({
      [GET_SHARED_SESSION_PREVIEW]: {jsonCode: 200, onyxData: [], ...sidecar},
    });
    expect(await JoinedSessionActions.getJoinCodePreview(CODE)).toEqual({
      kind: 'ok',
      type,
      preview,
    });
    expect(sentData(GET_SHARED_SESSION_PREVIEW)).toEqual([
      {code: CODE, joined: true},
    ]);
  });

  it('says why there is nothing to show', async () => {
    answer({[GET_SHARED_SESSION_PREVIEW]: refusal(404)});
    expect(await JoinedSessionActions.getJoinCodePreview(CODE)).toEqual({
      kind: 'not_found',
    });
    answer({[GET_SHARED_SESSION_PREVIEW]: lost()});
    expect(await JoinedSessionActions.getJoinCodePreview(CODE)).toEqual({
      kind: 'offline',
    });
  });
});

describe('the feed', () => {
  it.each([
    [true, {limit: 20, before: 'x', joined: true}],
    [false, {limit: 20, before: 'x'}],
  ])(
    'asks for joint entries only with the flag on: %s',
    async (isOn, asked) => {
      mockAreJoinedSessionsOn = isOn;
      await fetchFeedPage('x', 20);
      expect(sentData(OPEN_SESSION_FEED)).toEqual([asked]);
    },
  );

  it("never asks for them in a crew's", async () => {
    await fetchGroupFeedPage('-Ngroup', 'x', 20);
    expect(sentData(OPEN_GROUP_FEED)).toEqual([
      {groupID: '-Ngroup', limit: 20, before: 'x'},
    ]);
  });
});

describe('with joined sessions switched off', () => {
  beforeEach(() => {
    mockAreJoinedSessionsOn = false;
  });

  it.each([
    ['joinWithCode', () => JoinedSessionActions.joinWithCode(CODE)],
    ['accept', () => JoinedSessionActions.acceptJoinedInvite(LINK_ID)],
    ['decline', () => JoinedSessionActions.declineJoinedInvite(LINK_ID)],
    ['code', () => JoinedSessionActions.getJoinedSessionCode(LIVE)],
    ['reset', () => JoinedSessionActions.resetJoinedSessionCode(LIVE)],
    ['invite', () => JoinedSessionActions.inviteToJoinedSession(LIVE, [SAM])],
    ['cancel', () => JoinedSessionActions.cancelJoinedInvite(LINK_ID, SAM)],
    ['leave', () => JoinedSessionActions.leaveJoinedSession(LIVE)],
    ['open', () => JoinedSessionActions.openJoinedSession(LINK_ID)],
    ['entries', () => JoinedSessionActions.openJoinedEntries(LINK_ID)],
  ])('%s sends nothing', async (_name, call) => {
    await Onyx.multiSet({[LINK_KEY]: link(LIVE)});
    expect(await call()).toEqual({kind: 'unable'});
    expect(mockXhr).not.toHaveBeenCalled();
    expect(await readOnyx(LINK_KEY)).toEqual(link(LIVE));
  });

  it('asks about a code the way it always did', async () => {
    await JoinedSessionActions.getJoinCodePreview(CODE);
    expect(sentData(GET_SHARED_SESSION_PREVIEW)).toEqual([{code: CODE}]);
  });
});
