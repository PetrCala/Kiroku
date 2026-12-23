/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/no-onyx-connect, rulesdir/prefer-onyx-connect-in-libs -- test-only reads of the final Onyx state */
/* eslint-disable rulesdir/no-api-in-views -- the test sends a write through the real API layer, it is not a view */

/**
 * "Seen" through the real request queue, with only the HTTP layer stubbed. The
 * app and the API are deployed separately, so the server may not have the
 * route: its 404 must cost nothing.
 */
import Onyx from 'react-native-onyx';
import * as API from '@libs/API';
import {WRITE_COMMANDS} from '@libs/API/types';
import HttpsError from '@libs/Errors/HttpsError';
import {markNotificationsSeen} from '@userActions/NotificationCenter';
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
  },
}));
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: 'me'}}),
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
jest.mock('@libs/Navigation/Navigation', () => ({
  navigate: jest.fn(),
  goBack: jest.fn(),
}));

async function settle(): Promise<void> {
  for (let i = 0; i < 20; i++) {
    // eslint-disable-next-line no-await-in-loop -- sequential tick flush
    await new Promise<void>(resolve => {
      setTimeout(resolve, 0);
    });
  }
}

function read(key: string): Promise<unknown> {
  return new Promise(resolve => {
    const connection = Onyx.connect({
      key: key as typeof ONYXKEYS.NOTIFICATIONS_SEEN_AT,
      callback: (value: unknown) => {
        Onyx.disconnect(connection);
        resolve(value);
      },
    });
  });
}

const sent = () => mockXhr.mock.calls.map(([command]) => command as string);

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  mockXhr.mockReset();
  PersistedRequests.clear();
  await Onyx.clear();
  await settle();
});

it('is dropped by a 404, holds nothing up and stays seen here', async () => {
  mockXhr.mockImplementation((command: string) =>
    command === WRITE_COMMANDS.MARK_NOTIFICATIONS_SEEN
      ? Promise.reject(new HttpsError({message: 'Not Found', status: '404'}))
      : Promise.resolve({jsonCode: 200}),
  );

  markNotificationsSeen('me', 500);
  API.write(WRITE_COMMANDS.UPDATE_SESSION, {note: 'next'} as never, {});
  await settle();

  expect(sent()).toEqual([
    WRITE_COMMANDS.MARK_NOTIFICATIONS_SEEN,
    WRITE_COMMANDS.UPDATE_SESSION,
  ]);
  expect((await read(ONYXKEYS.PERSISTED_REQUESTS)) ?? []).toEqual([]);
  // This is what keeps the list from sending it again.
  expect(await read(ONYXKEYS.NOTIFICATIONS_SEEN_AT)).toEqual({me: 500});
});
