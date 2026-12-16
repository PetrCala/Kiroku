/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model the network state */

/**
 * A session report through the real write pipeline (API.write ->
 * SequentialQueue -> PersistedRequests -> Request middleware), with only the
 * HTTP layer stubbed.
 *
 * Two things are pinned down. The report reaches the server before a block
 * made after it, online and when both were queued offline: once there is a
 * block, the session is hidden from the reporter and a session report finds
 * nothing. And a session report whose session can't be found (404) is not
 * lost: it is filed against the person, with the same reason, description and
 * idempotency key, and still before the block.
 */
import Onyx from 'react-native-onyx';
import HttpsError from '@libs/Errors/HttpsError';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import {WRITE_COMMANDS} from '@libs/API/types';
import * as Block from '@userActions/Block';
import * as PersistedRequests from '@userActions/PersistedRequests';
import * as Report from '@userActions/Report';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';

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

jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: 'user-1'}}),
}));

jest.mock('@libs/ActiveClientManager', () => ({
  isClientTheLeader: () => true,
  isReady: () => true,
}));

jest.mock('@libs/Pusher/pusher', () => ({getPusherSocketID: () => ''}));

// Failing requests route through the RecheckConnection middleware, which asks
// NetInfo for a connectivity probe; the native module doesn't exist in jest.
jest.mock('@react-native-community/netinfo', () =>
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return
  require('@react-native-community/netinfo/jest/netinfo-mock'),
);

const OTHER = 'friend-2';
const SESSION_ID = 'session-1';

function okResponse(): Promise<unknown> {
  return Promise.resolve({
    jsonCode: 200,
    onyxData: [],
    lastUpdateID: 0,
    previousUpdateID: 0,
  });
}

function notFound(): Promise<unknown> {
  return Promise.reject(
    new HttpsError({
      message: 'Session not found',
      status: String(CONST.HTTP_STATUS.NOT_FOUND),
    }),
  );
}

async function settle(): Promise<void> {
  for (let i = 0; i < 12; i++) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise<void>(resolve => {
      setTimeout(resolve, 0);
    });
  }
}

/** The commands sent, in order, with the report's session id when it had one. */
function sent(): string[] {
  return mockXhr.mock.calls.map(([command, data]) => {
    const {sessionId} = data as {sessionId?: string};
    return sessionId ? `${command as string}:${sessionId}` : String(command);
  });
}

function reportAndBlock() {
  Report.reportUser(
    OTHER,
    CONST.REPORT.REASON.SESSION,
    'Not okay',
    undefined,
    SESSION_ID,
  );
  Block.blockUser(OTHER);
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  mockXhr.mockReset();
  mockXhr.mockImplementation(() => okResponse());
  SequentialQueue.resetQueue();
  await Onyx.clear();
  await Onyx.multiSet({
    [ONYXKEYS.SESSION]: {authToken: 'tok'},
    [ONYXKEYS.CREDENTIALS]: {},
    [ONYXKEYS.NETWORK]: {isOffline: false},
  });
  await settle();
});

describe('a session report, then a block', () => {
  it('sends the report with its session first, then the block', async () => {
    reportAndBlock();
    await settle();

    expect(sent()).toEqual([
      `${WRITE_COMMANDS.REPORT_USER}:${SESSION_ID}`,
      WRITE_COMMANDS.BLOCK_USER,
    ]);
    expect(PersistedRequests.getAll()).toHaveLength(0);
  });

  it('keeps that order when both were queued offline', async () => {
    await Onyx.merge(ONYXKEYS.NETWORK, {isOffline: true});
    await settle();
    reportAndBlock();
    await settle();

    expect(mockXhr).not.toHaveBeenCalled();
    expect(PersistedRequests.getAll().map(r => r.command)).toEqual([
      WRITE_COMMANDS.REPORT_USER,
      WRITE_COMMANDS.BLOCK_USER,
    ]);

    await Onyx.merge(ONYXKEYS.NETWORK, {isOffline: false});
    await settle();

    expect(sent()).toEqual([
      `${WRITE_COMMANDS.REPORT_USER}:${SESSION_ID}`,
      WRITE_COMMANDS.BLOCK_USER,
    ]);
    expect(PersistedRequests.getAll()).toHaveLength(0);
  });
});

describe('a session report whose session is gone', () => {
  beforeEach(() => {
    mockXhr.mockImplementation((command: string, data: {sessionId?: string}) =>
      command === WRITE_COMMANDS.REPORT_USER && data.sessionId
        ? notFound()
        : okResponse(),
    );
  });

  it('is filed against the person, with the same reason, description and key, before the block', async () => {
    reportAndBlock();
    await settle();

    expect(sent()).toEqual([
      `${WRITE_COMMANDS.REPORT_USER}:${SESSION_ID}`,
      WRITE_COMMANDS.REPORT_USER,
      WRITE_COMMANDS.BLOCK_USER,
    ]);
    const [first, second] = mockXhr.mock.calls.map(
      ([, data]) => data as Record<string, unknown>,
    );
    expect(second).toMatchObject({
      otherUserId: OTHER,
      reason: CONST.REPORT.REASON.SESSION,
      description: 'Not okay',
    });
    expect(second).not.toHaveProperty('sessionId');
    expect(second.idempotencyKey).toBe(first.idempotencyKey);
    expect(PersistedRequests.getAll()).toHaveLength(0);
  });

  it('does the same when both were queued offline', async () => {
    await Onyx.merge(ONYXKEYS.NETWORK, {isOffline: true});
    await settle();
    reportAndBlock();
    await settle();
    await Onyx.merge(ONYXKEYS.NETWORK, {isOffline: false});
    await settle();

    expect(sent()).toEqual([
      `${WRITE_COMMANDS.REPORT_USER}:${SESSION_ID}`,
      WRITE_COMMANDS.REPORT_USER,
      WRITE_COMMANDS.BLOCK_USER,
    ]);
    expect(PersistedRequests.getAll()).toHaveLength(0);
  });

  it('leaves a 404 on any other write alone', async () => {
    mockXhr.mockImplementation(() => notFound());
    Block.blockUser(OTHER);
    await settle();

    expect(sent()).toEqual([WRITE_COMMANDS.BLOCK_USER]);
    expect(PersistedRequests.getAll()).toHaveLength(0);
  });

  it('is not replayed when the report had no session', async () => {
    mockXhr.mockImplementation(() => notFound());
    Report.reportUser(OTHER, CONST.REPORT.REASON.HARASSMENT);
    await settle();

    expect(sent()).toEqual([WRITE_COMMANDS.REPORT_USER]);
    expect(PersistedRequests.getAll()).toHaveLength(0);
  });
});
