/**
 * @jest-environment node
 */

/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The single-session read for a friend's session page. Driven through the real
 * API layer, with only the HTTP chain stubbed, so that what the page gets for
 * each server answer is what the app would get: the session, `null` when it
 * can't be seen, and `undefined` when there's no answer at all.
 */
import * as Request from '@libs/Request';
import {fetchFriendSession} from '@userActions/SessionFeed';
import {READ_COMMANDS} from '@libs/API/types';
import HttpsError from '@libs/Errors/HttpsError';
import CONST from '@src/CONST';
import type {DrinkingSession} from '@src/types/onyx';

jest.mock('react-native-onyx', () => ({
  __esModule: true,
  default: {
    connect: jest.fn(),
    connectWithoutView: jest.fn(),
    disconnect: jest.fn(),
    update: jest.fn(() => Promise.resolve()),
    merge: jest.fn(() => Promise.resolve()),
    set: jest.fn(() => Promise.resolve()),
    METHOD: {MERGE: 'merge', SET: 'set'},
  },
  useOnyx: jest.fn(),
}));

jest.mock('@libs/Log', () => ({
  __esModule: true,
  default: {
    info: jest.fn(),
    warn: jest.fn(),
    alert: jest.fn(),
    hmmm: jest.fn(),
  },
}));

jest.mock('@libs/Middleware', () => ({
  Logging: 'Logging',
  RecheckConnection: 'RecheckConnection',
  Reauthentication: 'Reauthentication',
  SaveResponseInOnyx: 'SaveResponseInOnyx',
}));

jest.mock('@libs/Request', () => ({
  use: jest.fn(),
  processWithMiddleware: jest.fn(),
}));

jest.mock('@libs/Network/SequentialQueue', () => ({
  waitForIdle: jest.fn(() => Promise.resolve()),
  push: jest.fn(() => Promise.resolve()),
  setRollbackData: jest.fn(),
}));

// The API layer hands it to the queue at load, and it reads what the device
// holds of the sessions; no session op is rolled back here.
jest.mock('@libs/SessionOpRejections', () => ({getRollbackUpdates: jest.fn()}));

jest.mock('@libs/Network/NetworkStore', () => ({
  isOffline: jest.fn(() => false),
}));

jest.mock('@libs/Pusher/pusher', () => ({
  getPusherSocketID: jest.fn(() => undefined),
}));

jest.mock('@userActions/PersistedRequests', () => ({
  getAll: jest.fn(() => []),
}));

const mockedProcess = jest.mocked(Request.processWithMiddleware);

const OWNER = 'owner-1';
const SESSION_ID = 'session-1';

const SESSION: DrinkingSession = {
  start_time: Date.UTC(2025, 2, 1, 19),
  end_time: Date.UTC(2025, 2, 1, 22),
  type: CONST.SESSION.TYPES.LIVE,
  drinks: {[Date.UTC(2025, 2, 1, 20)]: {beer: 2}},
};

beforeEach(() => {
  jest.clearAllMocks();
});

it('asks for the one session as a read', async () => {
  mockedProcess.mockResolvedValue({
    jsonCode: 200,
    onyxData: [],
    session: SESSION,
  });

  await fetchFriendSession(OWNER, SESSION_ID);

  const request = mockedProcess.mock.calls[0]?.[0];
  expect(request?.command).toBe(READ_COMMANDS.OPEN_FRIEND_SESSION);
  expect(request?.data).toEqual(
    expect.objectContaining({
      userID: OWNER,
      sessionId: SESSION_ID,
      apiRequestType: CONST.API_REQUEST_TYPE.READ,
    }),
  );
});

it('hands back the session when it can be seen', async () => {
  mockedProcess.mockResolvedValue({
    jsonCode: 200,
    onyxData: [],
    session: SESSION,
  });

  await expect(fetchFriendSession(OWNER, SESSION_ID)).resolves.toEqual(SESSION);
});

it('hands back null when it cannot be seen', async () => {
  mockedProcess.mockResolvedValue({
    jsonCode: 200,
    onyxData: [
      {
        onyxMethod: 'merge',
        key: 'cachedDrinkingSessions',
        value: {[OWNER]: {[SESSION_ID]: null}},
      },
    ],
    session: null,
  });

  await expect(fetchFriendSession(OWNER, SESSION_ID)).resolves.toBeNull();
});

it('has no answer for a malformed id', async () => {
  mockedProcess.mockRejectedValue(
    new HttpsError({message: 'Invalid session id', status: '400'}),
  );

  await expect(fetchFriendSession(OWNER, '__proto__')).resolves.toBeUndefined();
});

it('has no answer offline or when the server lacks the route', async () => {
  mockedProcess.mockRejectedValueOnce(
    new HttpsError({message: CONST.ERROR.FAILED_TO_FETCH}),
  );
  await expect(fetchFriendSession(OWNER, SESSION_ID)).resolves.toBeUndefined();

  mockedProcess.mockRejectedValueOnce(
    new HttpsError({message: 'Not Found', status: '404'}),
  );
  await expect(fetchFriendSession(OWNER, SESSION_ID)).resolves.toBeUndefined();
});

it('reads a reply without the sidecar as no answer, not as a refusal', async () => {
  mockedProcess.mockResolvedValue({jsonCode: 200, onyxData: []});

  await expect(fetchFriendSession(OWNER, SESSION_ID)).resolves.toBeUndefined();
});
