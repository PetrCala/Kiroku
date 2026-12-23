/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly, the way app open delivers it */

/**
 * Events must not reach the server ahead of the yes they depend on
 * (docs/experiments.md §3.2). It goes by the answer it has, so it would take
 * them, say so, and record nothing.
 *
 * On the real Onyx and the real write queue, with only the two requests
 * stubbed: the queue's own (`mockXhr`) and the one that carries events
 * (`mockFetch`).
 */
import Onyx from 'react-native-onyx';
import HttpsError from '@libs/Errors/HttpsError';
import * as FeatureFlags from '@libs/FeatureFlags';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import * as EventBuffer from '@libs/ProductEvents/EventBuffer';
import * as Preferences from '@userActions/Preferences';
import * as Privacy from '@userActions/Privacy';
import ONYXKEYS from '@src/ONYXKEYS';

// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

const mockXhr = jest.fn<Promise<unknown>, [string, Record<string, unknown>]>();
jest.mock('@libs/HttpUtils', () => ({
  __esModule: true,
  default: {
    xhr: (command: string, data: Record<string, unknown>) =>
      mockXhr(command, data),
    cancelPendingRequests: jest.fn(),
  },
}));

jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({
    currentUser: {uid: 'user-1', getIdToken: () => Promise.resolve('token')},
  }),
}));
jest.mock('@libs/Environment/Environment', () => ({
  isDevelopment: () => false,
  getEnvironment: () => Promise.resolve('production'),
}));
jest.mock('@libs/ApiUtils', () => ({getKirokuApiRoot: () => 'https://api'}));
jest.mock('@libs/getPlatform', () => ({
  __esModule: true,
  default: () => 'iOS',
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
jest.mock('@libs/Localize', () => ({translateLocal: (key: string) => key}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn()},
}));

const SECOND = 1000;
const MINUTE = 60 * SECOND;

const mockFetch = jest.fn<Promise<unknown>, [string, RequestInit]>();
const realFetch = global.fetch;

function pass(ms: number): Promise<void> {
  return jest.advanceTimersByTimeAsync(ms);
}

/** Wait for a write to Onyx, which only settles while the clock moves. */
async function stored(write: Promise<unknown>): Promise<void> {
  await pass(100);
  await write;
}

function setOffline(isOffline: boolean): Promise<void> {
  return stored(Onyx.merge(ONYXKEYS.NETWORK, {isOffline}));
}

function logEvents(count: number) {
  for (let i = 0; i < count; i++) {
    EventBuffer.log('logging_first_drink', {mode: 'live', seconds: i});
  }
}

/** How many events each request carried. */
function sent(): number[] {
  return mockFetch.mock.calls.map(
    ([, init]) =>
      (JSON.parse(init.body as string) as {events: unknown[]}).events.length,
  );
}

beforeAll(() => {
  jest.useFakeTimers();
  global.fetch = mockFetch as unknown as typeof fetch;
  Onyx.init({keys: ONYXKEYS});
  EventBuffer.init();
  FeatureFlags.setAccountID('user-1');
});

beforeEach(async () => {
  mockXhr.mockReset().mockResolvedValue({jsonCode: 200, onyxData: []});
  SequentialQueue.resetQueue();
  await stored(Onyx.clear());
  await stored(
    Onyx.multiSet({
      [ONYXKEYS.CONFIG]: {feature_flags: {PRODUCT_EVENTS: true}},
      [ONYXKEYS.PREFERENCES]: {usage_data_enabled: false},
    }),
  );
  await setOffline(false);
  await pass(MINUTE);
  mockFetch.mockReset().mockResolvedValue({
    ok: true,
    status: 200,
    json: () => Promise.resolve({}),
  });
});

afterAll(() => {
  jest.useRealTimers();
  global.fetch = realFetch;
});

it('holds events until a yes given offline has reached the server', async () => {
  await setOffline(true);
  Privacy.setUsageDataEnabled(true, undefined);
  await pass(100);
  logEvents(30);
  await pass(MINUTE);
  expect(mockXhr).not.toHaveBeenCalled();
  expect(mockFetch).not.toHaveBeenCalled();

  await setOffline(false);
  await pass(MINUTE);
  expect(mockXhr).toHaveBeenCalledTimes(1);
  expect(sent()).toEqual([30]);
});

it('holds them while the yes is being sent, too', async () => {
  let respond: (response: unknown) => void = () => {};
  mockXhr.mockImplementation(
    () =>
      new Promise(resolve => {
        respond = resolve;
      }),
  );
  Privacy.setUsageDataEnabled(true, undefined);
  await pass(100);
  logEvents(1);
  await pass(MINUTE);
  expect(mockXhr).toHaveBeenCalledTimes(1);
  expect(mockFetch).not.toHaveBeenCalled();

  // Not at once: a yes the server refused leaves the queue just the same, a
  // moment before it's taken back.
  respond({jsonCode: 200, onyxData: []});
  await pass(9 * SECOND);
  expect(mockFetch).not.toHaveBeenCalled();
  await pass(2 * SECOND);
  expect(sent()).toEqual([1]);
});

it('never sends them when the server refuses the yes', async () => {
  await setOffline(true);
  Privacy.setUsageDataEnabled(true, undefined);
  await pass(100);
  logEvents(30);
  mockXhr.mockRejectedValue(
    new HttpsError({message: 'Bad Request', status: '400'}),
  );
  await setOffline(false);
  await pass(MINUTE);

  expect(mockXhr).toHaveBeenCalledTimes(1);
  expect(mockFetch).not.toHaveBeenCalled();
  expect(EventBuffer.isOn()).toBe(false);
});

it('does not wait for any other write', async () => {
  await stored(Onyx.merge(ONYXKEYS.PREFERENCES, {usage_data_enabled: true}));
  mockXhr.mockImplementation(() => new Promise(() => {}));
  Preferences.updatePreferences({first_day_of_week: 'Monday'});
  await pass(100);
  logEvents(1);
  await pass(10 * SECOND);

  expect(mockXhr).toHaveBeenCalledTimes(1);
  expect(sent()).toEqual([1]);
});
