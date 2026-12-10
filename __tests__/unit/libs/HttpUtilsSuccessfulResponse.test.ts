/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * `HttpUtils` reports every successful kiroku-api response to `NetworkStore`,
 * which is what lets a real answer overrule a health probe that timed out
 * (#1919). An error status or a request that never got an answer reports
 * nothing.
 */
import type {WRITE_COMMANDS as WriteCommands} from '@libs/API/types';
import type HttpUtilsType from '@libs/HttpUtils';
import type * as NetworkStoreType from '@libs/Network/NetworkStore';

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

function answer(status: number): Promise<unknown> {
  return Promise.resolve({
    ok: status < 300,
    status,
    statusText: String(status),
    headers: {get: () => null},
    json: () => Promise.resolve({jsonCode: 200, onyxData: []}),
  });
}

describe('HttpUtils successful response report', () => {
  let HttpUtils: typeof HttpUtilsType;
  let WRITE_COMMANDS: typeof WriteCommands;
  const mockFetch = jest.fn<Promise<unknown>, []>();
  const onSuccessfulResponse = jest.fn();

  beforeEach(() => {
    jest.resetModules();
    HttpUtils = (require('@libs/HttpUtils') as {default: typeof HttpUtilsType})
      .default;
    WRITE_COMMANDS = (
      require('@libs/API/types') as {WRITE_COMMANDS: typeof WriteCommands}
    ).WRITE_COMMANDS;
    (
      require('@libs/Network/NetworkStore') as typeof NetworkStoreType
    ).onSuccessfulResponse(onSuccessfulResponse);
    onSuccessfulResponse.mockClear();
    mockFetch.mockReset();
    global.fetch = mockFetch as unknown as typeof fetch;
  });

  it('reports a 200', async () => {
    mockFetch.mockReturnValue(answer(200));

    await HttpUtils.xhr(WRITE_COMMANDS.OPEN_APP, {});

    expect(onSuccessfulResponse).toHaveBeenCalledTimes(1);
  });

  it('reports nothing for an error status', async () => {
    mockFetch.mockReturnValue(answer(502));

    await expect(
      HttpUtils.xhr(WRITE_COMMANDS.OPEN_APP, {}),
    ).rejects.toBeTruthy();

    expect(onSuccessfulResponse).not.toHaveBeenCalled();
  });

  it('reports nothing when the request gets no answer', async () => {
    mockFetch.mockRejectedValue(new TypeError('Network request failed'));

    await expect(
      HttpUtils.xhr(WRITE_COMMANDS.OPEN_APP, {}),
    ).rejects.toBeTruthy();

    expect(onSuccessfulResponse).not.toHaveBeenCalled();
  });
});
