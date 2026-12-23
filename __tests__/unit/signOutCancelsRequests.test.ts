/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) and per-user map keys are dictated by the real shapes */
/* eslint-disable rulesdir/no-api-in-views, rulesdir/no-api-side-effects-method, rulesdir/no-multiple-api-calls -- the test sends requests through the real API layer, it is not a view */
/* eslint-disable rulesdir/prefer-actions-set-data -- the test sets how far the client's updates reach */

/**
 * An answer that arrives after a sign-out must not reach the store: it was
 * just cleared, and what lands there now shows up under the next account. A
 * late update id alone is enough to make the app think it missed updates.
 * Reads are aborted. A write that is on its way runs on, or the user would lose
 * what they just logged, but its answer is ignored.
 *
 * Runs the real sign-out cleanup, API layer, request queue, middlewares and
 * Onyx. Only `fetch` is the test's own.
 */
import Onyx from 'react-native-onyx';
import type {OnyxKey, OnyxUpdate} from 'react-native-onyx';
import type {Auth, User} from 'firebase/auth';
import * as API from '@libs/API';
import {
  READ_COMMANDS,
  SIDE_EFFECT_REQUEST_COMMANDS,
  WRITE_COMMANDS,
} from '@libs/API/types';
import Log from '@libs/Log';
import {getBugList, getFeedbackList} from '@userActions/Feedback';
import * as Onboarding from '@userActions/Onboarding';
import {handleOnyxUpdateGap} from '@userActions/OnyxUpdateManager';
import * as PersistedRequests from '@userActions/PersistedRequests';
import * as Session from '@userActions/Session';
import * as SessionDelete from '@userActions/SessionDelete';
import * as SessionLocations from '@userActions/SessionLocations';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';

// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

type GetIdToken = (forceRefresh?: boolean) => Promise<string>;
type MockUser = {uid: string; getIdToken: GetIdToken};

const mockAuth: {currentUser: MockUser | null} = {currentUser: null};
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => mockAuth,
}));
const mockFirebaseSignOut = jest.fn(() => Promise.resolve());
jest.mock('firebase/auth', () => ({
  signOut: () => mockFirebaseSignOut(),
  updateProfile: () => Promise.resolve(),
}));
jest.mock('@libs/OAuthCredential', () => ({getOAuthCredential: {}}));

const mockGetCurrentLocation = jest.fn();
jest.mock('@libs/getCurrentLocation', () => ({
  __esModule: true,
  default: () => mockGetCurrentLocation() as Promise<unknown>,
}));
jest.mock('@libs/Permissions/checkPermission', () => ({
  __esModule: true,
  default: () => Promise.resolve(true),
}));

// The sequential queue only flushes from the leader client.
jest.mock('@libs/ActiveClientManager', () => ({
  isClientTheLeader: () => true,
  isReady: () => true,
}));

jest.mock('@libs/ApiUtils', () => ({
  getKirokuApiRoot: () => 'https://api.test',
}));

jest.mock('@libs/Pusher/pusher', () => ({
  getPusherSocketID: () => '',
  disconnect: () => {},
  TYPE: {},
}));

jest.mock('@react-native-community/netinfo', () =>
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return
  require('@react-native-community/netinfo/jest/netinfo-mock'),
);

jest.mock('@libs/generatePushID', () => ({
  __esModule: true,
  default: () => 'generated-id',
}));

jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {
    isNavigationReady: () => Promise.resolve(),
    setParams: () => {},
  },
}));
jest.mock('@libs/Navigation/navigationRef', () => ({
  __esModule: true,
  default: {current: null},
}));

jest.mock('@libs/Localize', () => ({
  translate: (_locale: string, key: string) => key,
  translateLocal: (key: string) => key,
}));

jest.mock('@userActions/PushNotification', () => ({
  unregisterDevice: () => Promise.resolve(),
}));
jest.mock('@userActions/Subscriptions', () => ({}));
jest.mock('@userActions/Session/clearCache', () => ({
  __esModule: true,
  default: () => Promise.resolve(),
}));
jest.mock('@userActions/Timing', () => ({
  __esModule: true,
  default: {start: () => {}, end: () => {}, clearData: () => {}},
}));

/** A request on its way, answered when the test says so. */
type HeldRequest = {
  path: string;
  authorization?: string;
  isAborted: () => boolean;
  answer: (body: unknown, status?: number) => void;
  fail: () => void;
};

const held: HeldRequest[] = [];

function mockFetch(
  url: string,
  {
    signal,
    headers,
  }: {signal?: AbortSignal; headers?: Record<string, string>} = {},
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const abort = () => {
      const error = new Error('Aborted');
      error.name = 'AbortError';
      reject(error);
    };
    if (signal?.aborted) {
      abort();
      return;
    }
    signal?.addEventListener('abort', abort);
    held.push({
      path: url.replace('https://api.test', ''),
      authorization: headers?.Authorization,
      isAborted: () => !!signal?.aborted,
      answer: (body, status = 200) =>
        resolve({
          ok: status === 200,
          status,
          headers: {get: () => null},
          json: () => Promise.resolve(body),
          text: () => Promise.resolve(JSON.stringify(body)),
        }),
      fail: () => reject(new TypeError('Network request failed')),
    });
  });
}

/** What the server says about `uid`, as the update after the last one. */
function answerFor(uid: string, sidecar: Record<string, unknown> = {}) {
  return {
    jsonCode: 200,
    lastUpdateID: 12,
    previousUpdateID: 11,
    onyxData: [mergeUser(uid, 'from the server')],
    ...sidecar,
  };
}

function mergeUser(uid: string, name: string): OnyxUpdate {
  return {
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.USER_DATA_LIST,
    value: {[uid]: {profile: {display_name: name}}},
  };
}

async function settle(): Promise<void> {
  for (let i = 0; i < 20; i++) {
    // eslint-disable-next-line no-await-in-loop -- sequential tick flush
    await new Promise<void>(resolve => {
      setTimeout(resolve, 0);
    });
  }
}

function stored(key: OnyxKey): Promise<unknown> {
  return new Promise(resolve => {
    // eslint-disable-next-line rulesdir/no-onyx-connect, rulesdir/prefer-onyx-connect-in-libs -- test-only read of the final Onyx state
    const connection = Onyx.connect({
      key,
      callback: (value: unknown) => {
        Onyx.disconnect(connection);
        resolve(value);
      },
    });
  });
}

function signIn(
  uid: string,
  getIdToken: GetIdToken = () => Promise.resolve('token'),
) {
  mockAuth.currentUser = {uid, getIdToken};
}

/** What the end of a login runs (`SignOutCleanup`), whoever ended it. */
async function signOut(): Promise<void> {
  mockAuth.currentUser = null;
  Session.cleanupSession();
  await settle();
}

async function answerAll(body: unknown): Promise<void> {
  held.splice(0).forEach(({answer}) => answer(body));
  await settle();
}

async function expectNothingStored(): Promise<void> {
  expect(await stored(ONYXKEYS.USER_DATA_LIST)).toBeUndefined();
  expect(
    await stored(ONYXKEYS.ONYX_UPDATES_LAST_UPDATE_ID_APPLIED_TO_CLIENT),
  ).toBeUndefined();
  expect(await stored(ONYXKEYS.ONYX_UPDATES_FROM_SERVER)).toBeUndefined();
  expect((await stored(ONYXKEYS.PERSISTED_REQUESTS)) ?? []).toEqual([]);
}

function write(uid: string): void {
  API.write(
    WRITE_COMMANDS.SYNC_USER_STATUS,
    {},
    {
      optimisticData: [mergeUser(uid, 'optimistic')],
      successData: [mergeUser(uid, 'confirmed')],
      failureData: [mergeUser(uid, 'rolled back')],
    },
  );
}

/** A read that doesn't wait for the writes, as most screens make it. */
function read(userID: string): Promise<unknown> {
  return API.makeRequestWithSideEffects(
    READ_COMMANDS.OPEN_PUBLIC_PROFILE_PAGE,
    {userID},
    {},
    CONST.API_REQUEST_TYPE.READ,
  );
}

const ME = 'user-1';
const NEXT = 'user-2';

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
  global.fetch = mockFetch as unknown as typeof fetch;
});

beforeEach(async () => {
  held.length = 0;
  mockFirebaseSignOut.mockClear();
  PersistedRequests.clear();
  await Onyx.clear();
  // The client is up to date, so an answer is applied as it is.
  await Onyx.merge(ONYXKEYS.ONYX_UPDATES_LAST_UPDATE_ID_APPLIED_TO_CLIENT, 11);
  signIn(ME);
  await settle();
});

describe('an answer that arrives after a sign-out', () => {
  it('to a write and a read is not stored, and nobody hears of a failure', async () => {
    const alert = jest.spyOn(Log, 'alert');
    write(ME);
    const answered = read(ME);
    await settle();
    expect(held.map(({path}) => path).sort()).toEqual([
      '/v1/status/sync',
      `/v1/users/${ME}/profile`,
    ]);

    await signOut();
    await answerAll(answerFor(ME));

    await expectNothingStored();
    // Reads settle, so no loading state waits for one, and the write is not
    // sent again.
    expect(await answered).toBeUndefined();
    expect(PersistedRequests.getUnanswered()).toEqual([]);
    expect(held).toEqual([]);
    expect(alert).not.toHaveBeenCalled();
    alert.mockRestore();
  });

  it('to a catch-up is not stored either', async () => {
    const answered = API.makeRequestWithSideEffects(
      SIDE_EFFECT_REQUEST_COMMANDS.GET_MISSING_ONYX_MESSAGES,
      {updateIDFrom: 11, updateIDTo: 12},
    ).catch((error: Error) => error.name);
    await settle();

    await signOut();
    await answerAll(answerFor(ME));

    await expectNothingStored();
    expect(await answered).toBe(CONST.ERROR.REQUEST_CANCELLED);
  });

  it('to a catch-up the app started itself goes unnoticed', async () => {
    const unhandled = jest.fn();
    process.on('unhandledRejection', unhandled);
    handleOnyxUpdateGap({
      type: CONST.ONYX_UPDATE_TYPES.PUSHER,
      lastUpdateID: 21,
      previousUpdateID: 20,
      updates: [],
    });
    await settle();
    expect(held).toHaveLength(1);

    await signOut();
    process.off('unhandledRejection', unhandled);

    expect(unhandled).not.toHaveBeenCalled();
    await expectNothingStored();
  });

  // Its caller would take an abort for a failure and act on it.
  it('to a request somebody waits for goes to them, not to the store', async () => {
    const answered = API.makeRequestWithSideEffects(
      SIDE_EFFECT_REQUEST_COMMANDS.GET_SESSION_JOIN_CODE,
      {sessionId: 'session'},
    );
    await settle();

    await signOut();
    await answerAll(answerFor(ME, {joinCode: 'ABC123'}));

    await expectNothingStored();
    expect(await answered).toMatchObject({joinCode: 'ABC123'});
  });

  it.each<[string, (uid: string) => unknown, string[]]>([
    ['a read is not asked for', read, []],
    // It may be a drink. It goes out as the user who logged it.
    ['a write is sent as its own user', write, ['Bearer token']],
  ])(
    'when the request still waited for its token: %s',
    async (_kind, send, sentAs) => {
      let giveToken: (token: string) => void = () => {};
      signIn(
        ME,
        () =>
          new Promise(resolve => {
            giveToken = resolve;
          }),
      );
      send(ME);
      await settle();

      await signOut();
      signIn(NEXT, () => Promise.resolve('next token'));
      giveToken('token');
      await settle();

      expect(held.map(({authorization}) => authorization)).toEqual(sentAs);
      await answerAll(answerFor(ME));
      await expectNothingStored();
    },
  );

  it.each([401, 407])(
    'with an expired login (%i) leaves the next account alone',
    async code => {
      const answered = API.makeRequestWithSideEffects(
        SIDE_EFFECT_REQUEST_COMMANDS.GET_SESSION_JOIN_CODE,
        {sessionId: 'session'},
      ).then(
        () => 'answered',
        () => 'refused',
      );
      await settle();
      const [request] = held.splice(0);

      await signOut();
      const refreshToken = jest.fn(() => Promise.resolve('next token'));
      signIn(NEXT, refreshToken);
      request.answer({jsonCode: code}, code === 401 ? 401 : 200);
      await settle();

      expect(await answered).toBe('refused');
      expect(mockFirebaseSignOut).not.toHaveBeenCalled();
      // Nor is the request sent again with their token.
      expect(refreshToken).not.toHaveBeenCalled();
      expect(held).toEqual([]);
    },
  );
});

// The answer came while the user was signed in, so only the new token is late.
it('a request that waits for a new token is not sent again after a sign-out', async () => {
  let giveToken: (token: string) => void = () => {};
  signIn(ME, forceRefresh =>
    forceRefresh
      ? new Promise(resolve => {
          giveToken = resolve;
        })
      : Promise.resolve('token'),
  );
  write(ME);
  await settle();
  await answerAll({jsonCode: 407});

  await signOut();
  signIn(NEXT);
  API.read(READ_COMMANDS.OPEN_PUBLIC_PROFILE_PAGE, {userID: NEXT});
  await settle();
  giveToken('new token');
  await settle();

  expect(held.map(({path}) => path)).toEqual([`/v1/users/${NEXT}/profile`]);
});

describe('a write that is on its way when the user signs out', () => {
  const unhandled = jest.fn();
  beforeEach(() => {
    unhandled.mockClear();
    process.on('unhandledRejection', unhandled);
  });
  afterEach(() => {
    process.off('unhandledRejection', unhandled);
  });

  it.each<[string, (request: HeldRequest) => void]>([
    [
      'success',
      request =>
        request.answer(answerFor(ME, {lastUpdateID: 40, previousUpdateID: 39})),
    ],
    ['401', request => request.answer({}, 401)],
    ['407', request => request.answer({jsonCode: 407})],
    ['network failure', request => request.fail()],
  ])(
    'runs on, and its late %s changes nothing for the next account',
    async (_kind, answerLate) => {
      write(ME);
      await settle();
      const [request] = held.splice(0);

      await signOut();
      signIn(NEXT);
      await Onyx.merge(
        ONYXKEYS.ONYX_UPDATES_LAST_UPDATE_ID_APPLIED_TO_CLIENT,
        11,
      );
      // Behind the queue, which must not wait for the write any more.
      API.read(READ_COMMANDS.OPEN_PUBLIC_PROFILE_PAGE, {userID: NEXT});
      await settle();
      expect(request.path).toBe('/v1/status/sync');
      expect(request.isAborted()).toBe(false);
      expect(held.map(({path}) => path)).toEqual([`/v1/users/${NEXT}/profile`]);
      await answerAll(answerFor(NEXT));

      answerLate(request);
      await settle();

      expect(await stored(ONYXKEYS.USER_DATA_LIST)).toEqual({
        [NEXT]: {profile: {display_name: 'from the server'}},
      });
      expect(
        await stored(ONYXKEYS.ONYX_UPDATES_LAST_UPDATE_ID_APPLIED_TO_CLIENT),
      ).toBe(12);
      expect(await stored(ONYXKEYS.ONYX_UPDATES_FROM_SERVER)).toBeUndefined();
      expect(mockFirebaseSignOut).not.toHaveBeenCalled();
      expect(held).toEqual([]);
      expect(unhandled).not.toHaveBeenCalled();
    },
  );

  it('still arrives when it is a session delete that sign-out sent', async () => {
    const wait = CONST.SESSION.UNDO_SIGN_OUT_WAIT_MS;
    Object.assign(CONST.SESSION, {UNDO_SIGN_OUT_WAIT_MS: 50});
    SessionDelete.holdSessionDelete('session', {
      start_time: 1,
      end_time: 2,
    });
    await Session.signOut(mockAuth as unknown as Auth);
    await signOut();
    Object.assign(CONST.SESSION, {UNDO_SIGN_OUT_WAIT_MS: wait});

    expect(held.map(({path}) => path)).toEqual(['/v1/sessions/delete']);
    expect(held[0].isAborted()).toBe(false);
  });
});

it('the next account’s requests go out and are stored', async () => {
  write(ME);
  await settle();
  await signOut();
  held.length = 0;

  signIn(NEXT);
  await Onyx.merge(ONYXKEYS.ONYX_UPDATES_LAST_UPDATE_ID_APPLIED_TO_CLIENT, 11);
  // Behind the queue, so a queue the abort left stuck would hold it back.
  API.read(READ_COMMANDS.OPEN_PUBLIC_PROFILE_PAGE, {userID: NEXT});
  await settle();
  expect(held.map(({path}) => path)).toEqual([`/v1/users/${NEXT}/profile`]);

  await answerAll(answerFor(NEXT));
  expect(await stored(ONYXKEYS.USER_DATA_LIST)).toEqual({
    [NEXT]: {profile: {display_name: 'from the server'}},
  });
});

// These go on after the answer, and whatever they do then would be done as the
// next account.
describe('an action that is still waiting when the user signs out', () => {
  it.each<[string, (request: HeldRequest) => void]>([
    ['success', request => request.answer({jsonCode: 200})],
    ['500', request => request.answer({}, 500)],
    ['407', request => request.answer({jsonCode: 407})],
    ['network failure', request => request.fail()],
  ])('picking a username stops at a late %s', async (_kind, answerLate) => {
    const saved = Onboarding.setDisplayName(
      mockAuth.currentUser as unknown as User,
      'janedoe',
    ).then(
      () => 'saved',
      () => 'stopped',
    );
    await settle();
    const [request] = held.splice(0);
    expect(request.path).toBe('/v1/profile/username');

    await signOut();
    signIn(NEXT);
    answerLate(request);
    await settle();

    expect(await saved).toBe('stopped');
    expect(held).toEqual([]);
    await expectNothingStored();
  });

  it('picking a username is still queued for the user who did', async () => {
    const saved = Onboarding.setDisplayName(
      mockAuth.currentUser as unknown as User,
      'janedoe',
    );
    await settle();
    held.splice(0).forEach(request => request.fail());
    await saved;
    await settle();

    expect(held.map(({path}) => path)).toEqual(['/v1/profile/username']);
    expect(await stored(ONYXKEYS.USER_DATA_LIST)).toMatchObject({
      [ME]: {profile: {display_name: 'janedoe', username_chosen: true}},
    });
  });

  it.each<[string, () => Promise<void>, OnyxKey]>([
    ['feedback', getFeedbackList, ONYXKEYS.FEEDBACK_LIST],
    ['bug', getBugList, ONYXKEYS.BUG_LIST],
  ])(
    'reading the %s list stores nothing for the next account',
    async (_kind, readList, key) => {
      const done = readList();
      await settle();
      const [request] = held.splice(0);

      await signOut();
      signIn(NEXT);
      request.answer({item: {text: 'text', submit_time: 1, user_id: 'x'}});
      await done;
      await settle();

      expect(await stored(key)).toBeUndefined();
    },
  );

  it('looking up a drink’s location sends nothing as the next account', async () => {
    let giveLocation: (location: unknown) => void = () => {};
    mockGetCurrentLocation.mockReturnValue(
      new Promise(resolve => {
        giveLocation = resolve;
      }),
    );
    const captured = SessionLocations.captureForTimestamp('session', 1);
    await settle();

    await signOut();
    signIn(NEXT);
    giveLocation({latitude: 1, longitude: 2});
    await captured;
    await settle();

    expect(held).toEqual([]);
    expect(PersistedRequests.getUnanswered()).toEqual([]);
  });
});
