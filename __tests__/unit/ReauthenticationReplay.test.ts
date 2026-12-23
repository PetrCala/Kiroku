/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) and per-user map keys are dictated by the real shapes */
/* eslint-disable rulesdir/no-api-in-views, rulesdir/no-api-side-effects-method -- the test sends requests through the real API layer, it is not a view */

/**
 * A request answered with 407 (expired token) is sent again once the token is
 * refreshed. What the server says to that second attempt has to reach whoever
 * sent it as it is: without the status the queue takes a refusal for a network
 * failure and sends the write again.
 *
 * On the real queue and middlewares, with only the HTTP layer stubbed.
 */
import Onyx from 'react-native-onyx';
import type {OnyxUpdate} from 'react-native-onyx';
import * as API from '@libs/API';
import {SIDE_EFFECT_REQUEST_COMMANDS, WRITE_COMMANDS} from '@libs/API/types';
import HttpsError from '@libs/Errors/HttpsError';
import * as PersistedRequests from '@userActions/PersistedRequests';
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

// The sequential queue only flushes from the leader client.
jest.mock('@libs/ActiveClientManager', () => ({
  isClientTheLeader: () => true,
  isReady: () => true,
}));

jest.mock('@libs/Pusher/pusher', () => ({getPusherSocketID: () => ''}));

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

function sendWrite(): void {
  API.write(
    WRITE_COMMANDS.UPDATE_SESSION,
    {sessionID: 'session', session: {note: 'changed'}} as never,
    {
      optimisticData: [mergeNote('changed')],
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
