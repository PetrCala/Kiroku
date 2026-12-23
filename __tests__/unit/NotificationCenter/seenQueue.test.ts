/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/no-onyx-connect, rulesdir/prefer-onyx-connect-in-libs -- test-only reads of the final Onyx state */
/* eslint-disable rulesdir/no-api-in-views, rulesdir/prefer-actions-set-data -- the test sends a write through the real API layer and stands in for app open, it is not a view */

/**
 * "Seen" beside the real request queue, with only the HTTP layer stubbed. The
 * drinks somebody logs wait in that queue, so whatever becomes of "seen" must
 * not touch it.
 */
import Onyx from 'react-native-onyx';
import * as API from '@libs/API';
import {SIDE_EFFECT_REQUEST_COMMANDS, WRITE_COMMANDS} from '@libs/API/types';
import HttpsError from '@libs/Errors/HttpsError';
import {
  markNotificationsSeen,
  openNotifications,
  reportNotificationsSeen,
} from '@userActions/NotificationCenter';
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

const SEEN = SIDE_EFFECT_REQUEST_COMMANDS.MARK_NOTIFICATIONS_SEEN;
const WRITE = WRITE_COMMANDS.UPDATE_SESSION;

const sent = () => mockXhr.mock.calls.map(([command]) => command as string);
const sentSeen = () =>
  mockXhr.mock.calls
    .filter(([command]) => command === SEEN)
    .map(([, data]) => (data as {seenAt: number}).seenAt);
const queued = async () =>
  ((await read(ONYXKEYS.PERSISTED_REQUESTS)) ?? []) as unknown[];

/** The server's answer to "seen". Everything else it takes. */
function answerSeen(answer: () => Promise<unknown>) {
  mockXhr.mockImplementation((command: string) =>
    command === SEEN ? answer() : Promise.resolve({jsonCode: 200}),
  );
}
const refuse = (status: string) => () =>
  Promise.reject(new HttpsError({message: 'No', status}));

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  mockXhr.mockReset();
  mockXhr.mockResolvedValue({jsonCode: 200});
  PersistedRequests.clear();
  await Onyx.clear();
  // Any answer to a page clears what a 404 in another case has left.
  await openNotifications();
  await settle();
  mockXhr.mockClear();
});

it.each([
  ['refused with a 500', refuse('500')],
  ['refused with a 429', refuse('429')],
  ['refused with a 404', refuse('404')],
  ['lost on the way', () => Promise.reject(new Error('Failed to fetch'))],
  ['never answered', () => new Promise(() => {})],
])('leaves a write made after it alone when %s', async (_name, answer) => {
  answerSeen(answer);

  markNotificationsSeen('me', 500);
  // It never was in the queue, not even before the answer.
  expect(PersistedRequests.getAll()).toEqual([]);
  API.write(WRITE, {note: 'next'} as never, {});
  await settle();

  expect(sent()).toEqual([SEEN, WRITE]);
  expect(await queued()).toEqual([]);
  // The bell stays clear.
  expect(await read(ONYXKEYS.NOTIFICATIONS_SEEN_AT)).toEqual({me: 500});
});

// Later times than above, where one was left without an answer.
it('is not tried again by itself after a failure', async () => {
  answerSeen(refuse('500'));
  markNotificationsSeen('me', 2000);
  await settle();
  await settle();
  expect(sentSeen()).toEqual([2000]);
  // Somebody asking is what sends it again.
  await reportNotificationsSeen(2000);
  expect(sentSeen()).toEqual([2000, 2000]);
});

it('goes out once when two places notice at the same time', async () => {
  await Promise.all([
    reportNotificationsSeen(3000),
    reportNotificationsSeen(3000),
    reportNotificationsSeen(2500),
  ]);
  expect(sentSeen()).toEqual([3000]);
});

it('is never sent again to a server that answered 404', async () => {
  answerSeen(refuse('404'));
  await reportNotificationsSeen(4000);
  await reportNotificationsSeen(4001);
  expect(sentSeen()).toEqual([4000]);

  // A page's 404 says the same.
  mockXhr.mockImplementation(refuse('404'));
  await openNotifications();
  await reportNotificationsSeen(4002);
  expect(sentSeen()).toEqual([4000]);
});

describe('an older page', () => {
  /** App open and the pages, as the server words them. */
  const setList = (id: string, cursor: string) =>
    Onyx.set(ONYXKEYS.NOTIFICATIONS, {
      items: {[id]: {id, type: 'x', created_at: 1}},
      next_cursor: cursor,
    });
  const answerPage = (value: Record<string, unknown>) => ({
    jsonCode: 200,
    onyxData: [{onyxMethod: 'merge', key: ONYXKEYS.NOTIFICATIONS, value}],
  });

  beforeEach(() => setList('a', 'c1'));

  it('is done when it carried the list on', async () => {
    mockXhr.mockResolvedValueOnce(answerPage({next_cursor: 'c2'}));
    await expect(openNotifications('c1')).resolves.toBe('done');
    // The last one takes the cursor away.
    mockXhr.mockResolvedValueOnce(answerPage({next_cursor: null}));
    await expect(openNotifications('c2')).resolves.toBe('done');
  });

  it('is outdated when app open replaced the list meanwhile', async () => {
    mockXhr.mockImplementationOnce(async () => {
      await setList('b', 'newer');
      return answerPage({next_cursor: 'c2'});
    });
    await expect(openNotifications('c1')).resolves.toBe('outdated');

    await setList('c', 'c3');
    mockXhr.mockImplementationOnce(async () => {
      await setList('d', 'newest');
      return answerPage({next_cursor: null});
    });
    await expect(openNotifications('c3')).resolves.toBe('outdated');
  });

  it('is done when app open brought the same list again', async () => {
    mockXhr.mockImplementationOnce(async () => {
      await setList('a', 'c1');
      return answerPage({next_cursor: 'c2'});
    });
    await expect(openNotifications('c1')).resolves.toBe('done');
  });

  it('has failed when it leaves the list where it was', async () => {
    mockXhr.mockResolvedValueOnce({jsonCode: 200, onyxData: []});
    await expect(openNotifications('c1')).resolves.toBe('failed');
    mockXhr.mockImplementationOnce(refuse('404'));
    await expect(openNotifications('c1')).resolves.toBe('failed');
  });
});
