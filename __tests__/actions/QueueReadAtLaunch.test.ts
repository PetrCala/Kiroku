/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * A launch with a drink still unsent, against real Onyx: a write made before
 * the stored queue has been read must not replace it.
 *
 * The write that can be that early is the re-send of a parked session write.
 * It goes out when another key has been read, and on native two reads can be
 * answered in either order, so the queue's read is held back here until the
 * other writes have been made.
 */
import Onyx from 'react-native-onyx';
import StorageMock from 'react-native-onyx/dist/storage/__mocks__';
import {WRITE_COMMANDS} from '@libs/API/types';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
// Imported for what it does on its own: it re-sends the parked writes.
import '@userActions/DrinkingSession';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Request} from '@src/types/onyx';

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
  getFirebaseAuth: () => ({currentUser: {uid: 'uid-me'}}),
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

/** A drink the run before this one never got to send. */
const UNSENT_DRINK: Request = {
  command: WRITE_COMMANDS.UPDATE_SESSION,
  requestID: 1,
  data: {sessionId: 'unsent'},
};

/** A session the server refused in the run before, waiting to be re-sent. */
const PARKED = {
  sessionId: 'parked',
  userID: 'uid-me',
  session: {id: 'parked', start_time: 1000, end_time: 2000},
  sessionIsLive: false,
  enqueuedAt: 1,
};

// Onyx reads and writes settle over a few ticks.
async function settle(): Promise<void> {
  for (let i = 0; i < 8; i++) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise<void>(resolve => {
      setTimeout(resolve, 0);
    });
  }
}

async function storedQueue(): Promise<unknown[]> {
  const requests = (await StorageMock.getItem(ONYXKEYS.PERSISTED_REQUESTS)) as
    Request[] | null;
  return (requests ?? []).map(request => request.data?.sessionId);
}

function sentSessions(): unknown[] {
  return mockXhr.mock.calls.map(
    ([, data]: [string, Record<string, unknown>]) => data.sessionId,
  );
}

it('keeps the unsent drink and sends it ahead of the writes made at launch', async () => {
  await StorageMock.setItem(ONYXKEYS.PERSISTED_REQUESTS, [UNSENT_DRINK]);
  await StorageMock.setItem(ONYXKEYS.UNSYNCED_SESSION_WRITES, {
    [PARKED.sessionId]: PARKED,
  });

  // Read the queue at once, as SQLite may, and hand it over only when told to.
  let answerQueueRead = () => {};
  const queueReadMayBeAnswered = new Promise<void>(resolve => {
    answerQueueRead = resolve;
  });
  const getItem = StorageMock.getItem;
  StorageMock.getItem = jest.fn((key: string) => {
    const read = getItem(key);
    return key === ONYXKEYS.PERSISTED_REQUESTS
      ? queueReadMayBeAnswered.then(() => read)
      : read;
  }) as typeof getItem;
  mockXhr.mockImplementation(() =>
    Promise.resolve({
      jsonCode: 200,
      onyxData: [],
      lastUpdateID: 0,
      previousUpdateID: 0,
    }),
  );

  Onyx.init({keys: ONYXKEYS});
  await settle();
  // The parked write has been re-sent by now. This one comes after it.
  SequentialQueue.push({
    command: WRITE_COMMANDS.UPDATE_SESSION,
    data: {sessionId: 'later'},
  });
  await settle();

  StorageMock.getItem = getItem;
  expect(await storedQueue()).toEqual(['unsent']);
  expect(sentSessions()).toEqual([]);

  answerQueueRead();
  await settle();

  expect(sentSessions()).toEqual(['unsent', 'parked', 'later']);
  expect(await storedQueue()).toEqual([]);
});
