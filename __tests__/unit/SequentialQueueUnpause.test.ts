/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/no-api-in-views, rulesdir/no-multiple-api-calls -- the test sends requests through the real API layer, it is not a view */

/**
 * `API.read` waits until the queued writes are out. A gap in the updates can
 * pause the queue with writes still in it, and the reads that wait then have
 * to be let go once it is unpaused and drained.
 *
 * On the real queue, with only the HTTP layer stubbed.
 */
import Onyx from 'react-native-onyx';
import * as API from '@libs/API';
import {READ_COMMANDS, WRITE_COMMANDS} from '@libs/API/types';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import * as PersistedRequests from '@userActions/PersistedRequests';
import ONYXKEYS from '@src/ONYXKEYS';

// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

/** The commands sent so far, and the answers still owed to them. */
const mockSent: string[] = [];
const mockAnswers: Array<() => void> = [];
jest.mock('@libs/HttpUtils', () => ({
  __esModule: true,
  default: {
    xhr: (command: string) => {
      mockSent.push(command);
      return new Promise(resolve => {
        mockAnswers.push(() => resolve({jsonCode: 200}));
      });
    },
    cancelPendingRequests: jest.fn(),
  },
}));

jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: 'user-1'}}),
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

const FIRST = WRITE_COMMANDS.SYNC_USER_STATUS;
const SECOND = WRITE_COMMANDS.ACCEPT_TERMS;
const READ = READ_COMMANDS.OPEN_PUBLIC_PROFILE_PAGE;

function read(): void {
  API.read(READ, {userID: 'friend'});
}

async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) {
    // eslint-disable-next-line no-await-in-loop -- sequential tick flush
    await new Promise<void>(resolve => {
      setTimeout(resolve, 0);
    });
  }
}

/** Answers the oldest request still waiting. */
async function answerNext(): Promise<void> {
  mockAnswers.shift()?.();
  await settle();
}

/** Two writes queued, paused while the first is out, and a read behind them. */
async function pauseWithReadWaiting(): Promise<void> {
  API.write(FIRST, {});
  API.write(SECOND, {});
  await settle();
  SequentialQueue.pause();
  read();
  await answerNext();
  expect(mockSent).toEqual([FIRST]);
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  mockSent.length = 0;
  mockAnswers.length = 0;
  PersistedRequests.clear();
  await Onyx.clear();
  SequentialQueue.resetQueue();
  await settle();
});

describe('a read that waits while the queue is paused', () => {
  it('is sent after the writes once the queue is unpaused', async () => {
    await pauseWithReadWaiting();

    SequentialQueue.unpause();
    await settle();
    expect(mockSent).toEqual([FIRST, SECOND]);

    await answerNext();
    expect(mockSent).toEqual([FIRST, SECOND, READ]);
  });

  it('is sent when the paused writes are gone by then', async () => {
    await pauseWithReadWaiting();

    PersistedRequests.clear();
    await settle();
    SequentialQueue.unpause();
    await settle();

    expect(mockSent).toEqual([FIRST, READ]);
  });
});

it('the writes made after that hold back the reads behind them again', async () => {
  await pauseWithReadWaiting();
  SequentialQueue.unpause();
  await settle();
  await answerNext();
  await answerNext();
  mockSent.length = 0;

  API.write(FIRST, {});
  read();
  await settle();
  expect(mockSent).toEqual([FIRST]);

  await answerNext();
  expect(mockSent).toEqual([FIRST, READ]);
});
