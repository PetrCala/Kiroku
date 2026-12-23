/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) and per-user map keys are dictated by the real shapes */
/* eslint-disable rulesdir/no-api-in-views, rulesdir/no-api-side-effects-method -- the test sends requests through the real API layer, it is not a view */

/**
 * A request answered with 407 (expired token) is sent again once the token is
 * refreshed. What the server says to that second attempt has to reach whoever
 * sent it as it is: without the status the queue takes a refusal for a network
 * failure and sends the write again.
 *
 * A second 407 says nothing about the write. It has to stay in the queue as it
 * was made, or a drink the user logged is gone, and wait for a reason to try
 * again.
 *
 * On the real queue and middlewares, with only the HTTP layer stubbed.
 */
import Onyx from 'react-native-onyx';
import type {OnyxUpdate} from 'react-native-onyx';
import * as API from '@libs/API';
import {
  READ_COMMANDS,
  SIDE_EFFECT_REQUEST_COMMANDS,
  WRITE_COMMANDS,
} from '@libs/API/types';
import HttpsError from '@libs/Errors/HttpsError';
import * as PersistedRequests from '@userActions/PersistedRequests';
import * as User from '@userActions/User';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';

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

const mockRefreshToken = jest.fn();
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({
    currentUser: {
      uid: 'user-1',
      getIdToken: () => mockRefreshToken() as Promise<string>,
    },
  }),
}));

const mockUpdatePassword = jest.fn();
jest.mock('firebase/auth', () => ({
  EmailAuthProvider: {credential: () => 'credential'},
  reauthenticateWithCredential: () => Promise.resolve({user: {}}),
  updatePassword: () => mockUpdatePassword() as Promise<void>,
}));
jest.mock('@libs/OAuthCredential', () => ({getOAuthCredential: {}}));

// The sequential queue only flushes from the leader client.
jest.mock('@libs/ActiveClientManager', () => ({
  isClientTheLeader: () => true,
  isReady: () => true,
}));

jest.mock('@libs/Pusher/pusher', () => ({
  getPusherSocketID: () => '',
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
  navigate: jest.fn(),
  goBack: jest.fn(),
}));

jest.mock('@libs/Localize', () => ({translateLocal: (key: string) => key}));

const ME = 'user-1';
const EXPIRED = {jsonCode: 407};

function refusal(status: number): HttpsError {
  return new HttpsError({message: 'Refused', status: String(status)});
}

function mergeNote(note: string): OnyxUpdate {
  return {
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
    value: {[ME]: {session: {note}}},
  };
}

function sendWrite(note = 'changed'): void {
  API.write(
    WRITE_COMMANDS.UPDATE_SESSION,
    {sessionID: 'session', session: {note}} as never,
    {
      optimisticData: [mergeNote(note)],
      failureData: [mergeNote('as before')],
    },
  );
}

function fetchJoinCode(): Promise<unknown> {
  return API.makeRequestWithSideEffects(
    SIDE_EFFECT_REQUEST_COMMANDS.GET_SESSION_JOIN_CODE,
    {sessionId: 'session'},
  );
}

async function settle(): Promise<void> {
  for (let i = 0; i < 20; i++) {
    // eslint-disable-next-line no-await-in-loop -- sequential tick flush
    await new Promise<void>(resolve => {
      setTimeout(resolve, 0);
    });
  }
}

function storedNote(): Promise<unknown> {
  return new Promise(resolve => {
    // eslint-disable-next-line rulesdir/no-onyx-connect, rulesdir/prefer-onyx-connect-in-libs -- test-only read of the final Onyx state
    const connection = Onyx.connect({
      key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
      callback: (value: unknown) => {
        Onyx.disconnect(connection);
        const sessions = value as
          Record<string, Record<string, {note?: string}>> | undefined;
        resolve(sessions?.[ME]?.session?.note);
      },
    });
  });
}

/** The notes of the session saves in `requests`. */
function notesOf(requests: Array<{data?: unknown}>): Array<string | undefined> {
  return requests.map(
    ({data}) => (data as {session?: {note?: string}}).session?.note,
  );
}

/** The notes the server was sent, in order. */
function notesSent(): Array<string | undefined> {
  return notesOf(mockXhr.mock.calls.map(([, data]: unknown[]) => ({data})));
}

/** Longer than the queue waits before it retries a failed request. */
function waitOutRetries(): Promise<void> {
  return new Promise(resolve => {
    setTimeout(resolve, CONST.NETWORK.MAX_RANDOM_RETRY_WAIT_TIME_MS * 5);
  });
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  mockXhr.mockReset();
  mockRefreshToken.mockReset();
  mockRefreshToken.mockResolvedValue('fresh-token');
  PersistedRequests.clear();
  await Onyx.clear();
  await settle();
});

describe('a request sent again after a token refresh', () => {
  it('is dropped and rolled back when the server refuses the write', async () => {
    mockXhr.mockResolvedValueOnce(EXPIRED).mockRejectedValueOnce(refusal(422));

    sendWrite();
    await settle();

    expect(mockXhr).toHaveBeenCalledTimes(2);
    expect(PersistedRequests.getUnanswered()).toEqual([]);
    expect(await storedNote()).toBe('as before');
  });

  it('tells its caller what the server refused it with', async () => {
    mockXhr.mockResolvedValueOnce(EXPIRED).mockRejectedValueOnce(refusal(409));

    await expect(fetchJoinCode()).rejects.toMatchObject({status: '409'});
  });
});

it('a token that cannot be refreshed is still reported as such', async () => {
  mockXhr.mockResolvedValueOnce(EXPIRED);
  mockRefreshToken.mockRejectedValue(new Error('auth/network-request-failed'));

  await expect(fetchJoinCode()).rejects.toThrow('Failed to reauthenticate');
  expect(mockXhr).toHaveBeenCalledTimes(1);
});

describe('a write whose fresh token is refused as expired too', () => {
  beforeEach(async () => {
    mockUpdatePassword.mockReset();
    mockUpdatePassword.mockResolvedValue(undefined);
    mockXhr.mockResolvedValue(EXPIRED);
    sendWrite();
    await settle();
  });

  it('stays queued as it was made, and is not sent over and over', async () => {
    await waitOutRetries();

    expect(mockXhr).toHaveBeenCalledTimes(2);
    expect(mockRefreshToken).toHaveBeenCalledTimes(1);
    expect(notesOf(PersistedRequests.getUnanswered())).toEqual(['changed']);
    expect(await storedNote()).toBe('changed');
  });

  it('goes out before the next write, once the server takes the token', async () => {
    mockXhr.mockClear();
    mockXhr.mockResolvedValue({jsonCode: 200});

    sendWrite('changed again');
    await settle();

    expect(notesSent()).toEqual(['changed', 'changed again']);
    expect(PersistedRequests.getUnanswered()).toEqual([]);
    expect(await storedNote()).toBe('changed again');
  });

  it('costs one more round per new write while the server still refuses', async () => {
    mockXhr.mockClear();
    mockRefreshToken.mockClear();

    sendWrite('changed again');
    await settle();
    await waitOutRetries();

    expect(notesSent()).toEqual(['changed', 'changed']);
    expect(mockRefreshToken).toHaveBeenCalledTimes(1);
    expect(notesOf(PersistedRequests.getUnanswered())).toEqual([
      'changed',
      'changed again',
    ]);
  });

  it('does not hold up the reads behind it', async () => {
    mockXhr.mockClear();

    API.read(READ_COMMANDS.OPEN_PUBLIC_PROFILE_PAGE, {userID: ME});
    await settle();

    expect(mockXhr.mock.calls.map(([command]: unknown[]) => command)).toEqual([
      READ_COMMANDS.OPEN_PUBLIC_PROFILE_PAGE,
    ]);
  });

  it('goes out once the user has signed in again to change their password', async () => {
    let finishChange: () => void = () => undefined;
    mockUpdatePassword.mockReturnValue(
      new Promise<void>(resolve => {
        finishChange = resolve;
      }),
    );
    mockXhr.mockClear();
    mockXhr.mockResolvedValue({jsonCode: 200});

    const changed = User.updatePassword(
      {uid: ME, email: 'me@example.com'} as never,
      'old',
      'new',
    );
    await settle();
    // The change revokes the token it would go out with.
    expect(notesSent()).toEqual([]);

    finishChange();
    await changed;
    await settle();
    expect(notesSent()).toEqual(['changed']);
    expect(PersistedRequests.getUnanswered()).toEqual([]);
  });
});

it('a caller hears that the fresh token was refused too', async () => {
  mockXhr.mockResolvedValue(EXPIRED);

  await expect(fetchJoinCode()).rejects.toMatchObject({status: '407'});
  expect(mockXhr).toHaveBeenCalledTimes(2);
});
