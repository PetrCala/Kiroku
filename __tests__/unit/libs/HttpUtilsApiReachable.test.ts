/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * A successful kiroku-api response proves the API reachable, so HttpUtils
 * reports it and the connection provider can leave a probe-driven offline
 * state (#1919). A failed response must not count.
 */
import {WRITE_COMMANDS} from '@libs/API/types';
import HttpUtils from '@libs/HttpUtils';
import {markApiReachable} from '@libs/Network/ApiReachability';

jest.mock('react-native-onyx', () => ({
  __esModule: true,
  default: {connect: jest.fn(), disconnect: jest.fn()},
}));

jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({
    currentUser: {getIdToken: jest.fn(() => Promise.resolve('valid-token'))},
  }),
}));

jest.mock('@userActions/Session', () => ({
  signOut: jest.fn(() => Promise.resolve()),
}));

jest.mock('@libs/ApiUtils', () => ({
  getKirokuApiRoot: () => 'https://api.test',
}));

jest.mock('@libs/Network/ApiReachability', () => ({
  markApiReachable: jest.fn(),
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

function mockFetchStatus(status: number) {
  const response = {
    ok: status >= 200 && status < 300,
    status,
    statusText: '',
    headers: {get: () => null},
    json: () => Promise.resolve({}),
  };
  global.fetch = jest.fn(() =>
    Promise.resolve(response),
  ) as unknown as typeof fetch;
}

describe('HttpUtils API reachability signal', () => {
  beforeEach(() => {
    (markApiReachable as jest.Mock).mockClear();
  });

  it('marks the API reachable on a successful response', async () => {
    mockFetchStatus(200);

    await HttpUtils.xhr(WRITE_COMMANDS.OPEN_APP, {});

    expect(markApiReachable).toHaveBeenCalledTimes(1);
  });

  it('does not mark the API reachable on a failed response', async () => {
    mockFetchStatus(502);

    await expect(
      HttpUtils.xhr(WRITE_COMMANDS.OPEN_APP, {}),
    ).rejects.toBeInstanceOf(Error);

    expect(markApiReachable).not.toHaveBeenCalled();
  });
});
