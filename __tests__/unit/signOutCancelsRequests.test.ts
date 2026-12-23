/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) and per-user map keys are dictated by the real shapes */
/* eslint-disable rulesdir/no-api-in-views, rulesdir/no-api-side-effects-method, rulesdir/no-multiple-api-calls -- the test sends requests through the real API layer, it is not a view */
/* eslint-disable rulesdir/prefer-actions-set-data -- the test sets how far the client's updates reach */

/**
 * An answer that arrives after a sign-out must not reach the store: it was
 * just cleared, and what lands there now shows up under the next account. A
 * late update id alone is enough to make the app think it missed updates.
 *
 * Runs the real sign-out cleanup, API layer, request queue, middlewares and
 * Onyx. Only `fetch` is the test's own.
 */
import Onyx from 'react-native-onyx';
import type {OnyxKey, OnyxUpdate} from 'react-native-onyx';
import * as API from '@libs/API';
import {
  READ_COMMANDS,
  SIDE_EFFECT_REQUEST_COMMANDS,
  WRITE_COMMANDS,
} from '@libs/API/types';
import Log from '@libs/Log';
import * as PersistedRequests from '@userActions/PersistedRequests';
import * as Session from '@userActions/Session';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';

// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

type MockUser = {uid: string; getIdToken: () => Promise<string>};

const mockAuth: {currentUser: MockUser | null} = {currentUser: null};
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => mockAuth,
}));
jest.mock('firebase/auth', () => ({signOut: () => Promise.resolve()}));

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

jest.mock('@libs/Localize', () => ({translateLocal: (key: string) => key}));

jest.mock('@userActions/PushNotification', () => ({}));
jest.mock('@userActions/SessionDelete', () => ({
  forgetHeldSessionDelete: () => {},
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
type HeldRequest = {path: string; answer: (body: unknown) => void};

const held: HeldRequest[] = [];

function mockFetch(
  url: string,
  {signal}: {signal?: AbortSignal} = {},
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
      answer: body =>
        resolve({
          ok: true,
          status: 200,
          headers: {get: () => null},
          json: () => Promise.resolve(body),
        }),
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

function signIn(uid: string, getIdToken = () => Promise.resolve('token')) {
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

  it('is never asked for when the request still waited for its token', async () => {
    let giveToken: (token: string) => void = () => {};
    signIn(
      ME,
      () =>
        new Promise(resolve => {
          giveToken = resolve;
        }),
    );
    read(ME);
    await settle();

    await signOut();
    giveToken('token');
    await settle();

    expect(held).toEqual([]);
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
