/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Stopping the requests of one command: a nearby ping on its way at sign-out,
 * and nothing else.
 */
import {SIDE_EFFECT_REQUEST_COMMANDS} from '@libs/API/types';
import HttpUtils from '@libs/HttpUtils';

jest.mock('react-native-onyx', () => ({
  __esModule: true,
  default: {connect: jest.fn(), disconnect: jest.fn()},
}));
const mockGetIdToken = jest.fn();
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({
    currentUser: {getIdToken: (): unknown => mockGetIdToken()},
  }),
}));
jest.mock('@userActions/Session', () => ({
  signOut: jest.fn(() => Promise.resolve()),
}));
jest.mock('@libs/ApiUtils', () => ({
  getKirokuApiRoot: () => 'https://api.test',
}));
jest.mock('@userActions/Network', () => ({setTimeSkew: jest.fn()}));
jest.mock('@userActions/UpdateRequired', () => ({alertUser: jest.fn()}));
jest.mock('@libs/Log', () => ({
  __esModule: true,
  default: {
    info: jest.fn(),
    warn: jest.fn(),
    alert: jest.fn(),
    hmmm: jest.fn(),
  },
}));

const {SEND_NEARBY_PING, CLEAR_NEARBY} = SIDE_EFFECT_REQUEST_COMMANDS;
const PING = {
  deviceId: 'phone',
  sessionId: 'session-1',
  cell: {z: 15, x: 1, y: 2},
};

const mockFetch = jest.fn();
/** The signal of the nth request made. */
const signalOf = (index: number) =>
  (mockFetch.mock.calls[index] as [string, RequestInit])[1].signal;

async function flush(): Promise<void> {
  for (let i = 0; i < 10; i++) {
    // eslint-disable-next-line no-await-in-loop
    await Promise.resolve();
  }
}

beforeEach(() => {
  mockFetch.mockReset().mockReturnValue(new Promise(() => {}));
  mockGetIdToken.mockReset().mockResolvedValue('token');
  global.fetch = mockFetch as unknown as typeof fetch;
});

it('stops a ping on its way, but not the clear that follows', async () => {
  HttpUtils.xhr(SEND_NEARBY_PING, PING);
  HttpUtils.xhr(CLEAR_NEARBY, {deviceId: 'phone'});
  await flush();
  HttpUtils.cancelRequests(SEND_NEARBY_PING);
  expect(signalOf(0)?.aborted).toBe(true);
  expect(signalOf(1)?.aborted).toBeFalsy();

  HttpUtils.xhr(SEND_NEARBY_PING, PING);
  await flush();
  expect(signalOf(2)?.aborted).toBe(false);
});

it('stops a ping that is still waiting for its token', async () => {
  let giveToken: (token: string) => void = () => {};
  mockGetIdToken.mockReturnValue(
    new Promise<string>(resolve => {
      giveToken = resolve;
    }),
  );
  HttpUtils.xhr(SEND_NEARBY_PING, PING);
  await flush();
  HttpUtils.cancelRequests(SEND_NEARBY_PING);
  giveToken('token');
  await flush();
  expect(signalOf(0)?.aborted).toBe(true);
});
