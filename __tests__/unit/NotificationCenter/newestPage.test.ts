/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- the test stands in for the server and for storage, it is not a view */

/**
 * The newest page replaces what the device holds, and something can come live
 * while it's on its way. On the real pipeline and a real store, with only the
 * HTTP layer stubbed.
 */
import Onyx from 'react-native-onyx';
import StorageMock from 'react-native-onyx/dist/storage/__mocks__';
import {
  countNew,
  getSeenAt,
  getUnreportedSeenAt,
} from '@libs/NotificationCenter/list';
import {
  markNotificationsSeen,
  openNotifications,
} from '@userActions/NotificationCenter';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  NotificationRecord,
  NotificationsData,
  NotificationsSeenAt,
} from '@src/types/onyx';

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
    xhr: (): Promise<unknown> => mockXhr() as Promise<unknown>,
    cancelPendingRequests: jest.fn(),
  },
}));
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: 'me'}}),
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

let held: NotificationsData | undefined;
let seenOnDevice: NotificationsSeenAt | undefined;
Onyx.connectWithoutView({
  key: ONYXKEYS.NOTIFICATIONS,
  callback: value => {
    held = value;
  },
});
Onyx.connectWithoutView({
  key: ONYXKEYS.NOTIFICATIONS_SEEN_AT,
  callback: value => {
    seenOnDevice = value;
  },
});
const heldIDs = () => Object.keys(held?.items ?? {}).sort();

const record = (id: string, createdAt: number): NotificationRecord => ({
  id,
  type: 'x',
  created_at: createdAt,
});
const old = record('old', 10);

const makePage = (...records: NotificationRecord[]): NotificationsData => ({
  items: Object.fromEntries(records.map(item => [item.id, item])),
  seen_at: 5,
  next_cursor: 'c1',
});

/** What kiroku-api pushes when a record comes, or goes (`null`). */
async function push(items: Record<string, NotificationRecord | null>) {
  await Onyx.merge(ONYXKEYS.NOTIFICATIONS, {items});
  await settle();
}

type Answer = (...records: NotificationRecord[]) => Promise<void>;

/** Asks for the newest page. Returns what answers it. */
async function readNewestPage(): Promise<Answer> {
  let resolve: (response: unknown) => void = () => {};
  mockXhr.mockImplementationOnce(
    () =>
      new Promise(res => {
        resolve = res;
      }),
  );
  openNotifications();
  await settle();
  return async (...records) => {
    resolve({
      jsonCode: 200,
      onyxData: [
        {
          onyxMethod: Onyx.METHOD.SET,
          key: ONYXKEYS.NOTIFICATIONS,
          value: makePage(...records),
        },
      ],
    });
    await settle();
  };
}

let heldAfterFirstLaunch: string[];

beforeAll(async () => {
  // A list from the last launch, which nobody has read yet when the page is
  // asked for.
  await StorageMock.setItem(
    ONYXKEYS.NOTIFICATIONS,
    makePage(old, record('gone', 15)),
  );
  Onyx.init({keys: ONYXKEYS});
  const answer = await readNewestPage();
  await push({live: record('live', 20)});
  await answer(old);
  heldAfterFirstLaunch = heldIDs();
});

beforeEach(async () => {
  mockXhr.mockReset();
  mockXhr.mockResolvedValue({jsonCode: 200});
  await Onyx.clear();
  await Onyx.set(ONYXKEYS.NOTIFICATIONS, makePage(old));
  await settle();
});

it('keeps what comes before its answer, in storage too', async () => {
  const answer = await readNewestPage();
  await push({live: record('live', 20)});
  await answer(old);

  // Older pages go on from the end of the page, as they would without.
  expect(held).toEqual(makePage(old, record('live', 20)));
  expect(await StorageMock.getItem(ONYXKEYS.NOTIFICATIONS)).toEqual(held);
});

it('leaves the bell and "seen" in step with the list', async () => {
  const answer = await readNewestPage();
  await push({live: record('live', 20)});
  // The list is on screen, so it was seen the moment it came.
  markNotificationsSeen('me', 20);
  await push({later: record('later', 30)});
  await answer(old);

  const seenAt = getSeenAt(held, seenOnDevice?.me);
  const told = Object.values(held?.items ?? {}).map(item => ({
    record: item,
    sender: 'kiroku' as const,
    text: '',
  }));
  expect(heldIDs()).toEqual(['later', 'live', 'old']);
  expect(countNew({waiting: [], told}, seenAt)).toBe(1);
  expect(getUnreportedSeenAt(held?.items, seenAt)).toBe(30);
});

it('lets go of what was there before and is not in the answer', async () => {
  // It came live and is newer than the page. But the server was asked later.
  await push({gone: record('gone', 15)});
  const answer = await readNewestPage();
  await push({live: record('live', 20)});
  await answer(old);
  expect(heldIDs()).toEqual(['live', 'old']);
});

it('lets go of what was there before the app knew it', () => {
  expect(heldAfterFirstLaunch).toEqual(['live', 'old']);
});

it('does not bring back what went live meanwhile', async () => {
  const answer = await readNewestPage();
  await push({live: record('live', 20)});
  // The list is now what the page will say, so the page changes nothing.
  await push({live: null});
  await answer(old);
  expect(heldIDs()).toEqual(['old']);
});

it('believes an answer that is newer than what came', async () => {
  const answer = await readNewestPage();
  await push({live: record('live', 20)});
  await answer(old, record('newer', 30));
  expect(heldIDs()).toEqual(['newer', 'old']);
});

it.each([
  ['without a page', () => Promise.resolve({jsonCode: 200, onyxData: []})],
  ['that is a failure', () => Promise.reject(new Error('Failed to fetch'))],
])('puts nothing back after an answer %s', async (_name, answer) => {
  mockXhr.mockImplementationOnce(async () => {
    await push({live: record('live', 20)});
    await push({live: null});
    return answer();
  });
  await openNotifications();
  await settle();
  expect(heldIDs()).toEqual(['old']);
});

describe('two at once', () => {
  it.each([
    ['answered in order', [0, 1]],
    ['answered the other way round', [1, 0]],
  ])('leave out what the later one does, %s', async (_name, order) => {
    const answers = [await readNewestPage()];
    // The server takes it back before the second page, and the push is missed.
    await push({live: record('live', 20)});
    answers.push(await readNewestPage());
    await answers[order[0]](old);
    await answers[order[1]](old);
    expect(heldIDs()).toEqual(['old']);
  });

  it('keep what came after both were asked for', async () => {
    const [first, second] = [await readNewestPage(), await readNewestPage()];
    await push({live: record('live', 20)});
    await first(old);
    expect(heldIDs()).toEqual(['live', 'old']);
    await second(old);
    expect(heldIDs()).toEqual(['live', 'old']);
  });
});
