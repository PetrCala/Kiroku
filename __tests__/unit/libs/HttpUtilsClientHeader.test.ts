/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The `X-Kiroku-Client` header: `<app_version> <platform> <install>` on every
 * request, signed in or not, and no header at all rather than a malformed one.
 */
import type {
  SIDE_EFFECT_REQUEST_COMMANDS as SideEffectCommands,
  WRITE_COMMANDS as WriteCommands,
} from '@libs/API/types';
import type HttpUtilsType from '@libs/HttpUtils';
import pkg from '../../../package.json';

jest.mock('react-native-onyx', () => ({
  __esModule: true,
  default: {connect: jest.fn(), disconnect: jest.fn()},
}));

let mockToken: string | undefined;
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({
    currentUser: mockToken
      ? {getIdToken: () => Promise.resolve(mockToken)}
      : null,
  }),
}));

const mockGetEnvironment = jest.fn<Promise<string>, []>();
jest.mock('@libs/Environment/Environment', () => ({
  getEnvironment: () => mockGetEnvironment(),
}));

const mockGetPlatform = jest.fn<string, []>();
jest.mock('@libs/getPlatform', () => ({
  __esModule: true,
  default: () => mockGetPlatform(),
}));

jest.mock('@userActions/Session', () => ({signOut: jest.fn()}));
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

let mockFetch: jest.Mock;
let HttpUtils: typeof HttpUtilsType;
let WRITE_COMMANDS: typeof WriteCommands;
let SIDE_EFFECT_REQUEST_COMMANDS: typeof SideEffectCommands;

/** Loads the module afresh, since it asks for the environment as it loads. */
function launch() {
  jest.resetModules();
  HttpUtils = (require('@libs/HttpUtils') as {default: typeof HttpUtilsType})
    .default;
  ({WRITE_COMMANDS, SIDE_EFFECT_REQUEST_COMMANDS} =
    require('@libs/API/types') as {
      WRITE_COMMANDS: typeof WriteCommands;
      SIDE_EFFECT_REQUEST_COMMANDS: typeof SideEffectCommands;
    });
}

function sentHeaders(): Record<string, string> {
  expect(mockFetch).toHaveBeenCalledTimes(1);
  const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
  return init.headers as Record<string, string>;
}

beforeEach(() => {
  mockToken = 'valid-token';
  mockGetEnvironment.mockReset().mockResolvedValue('production');
  mockGetPlatform.mockReset().mockReturnValue('iOS');
  mockFetch = jest.fn(() =>
    Promise.resolve({
      ok: true,
      status: 200,
      statusText: 'OK',
      headers: {get: () => null},
      json: () => Promise.resolve({jsonCode: 200, onyxData: []}),
    }),
  );
  global.fetch = mockFetch;
});

describe('the X-Kiroku-Client header', () => {
  it.each([
    ['iOS', 'production', 'ios store'],
    ['Android', 'staging', 'android internal'],
    ['Android', 'adhoc', 'android adhoc'],
    ['Web', 'development', 'web dev'],
    ['Web', 'test', 'web dev'],
  ])('from %s in %s ends in "%s"', async (platform, environment, words) => {
    mockGetPlatform.mockReturnValue(platform);
    mockGetEnvironment.mockResolvedValue(environment);
    launch();

    await HttpUtils.xhr(WRITE_COMMANDS.OPEN_APP, {});

    expect(sentHeaders()['X-Kiroku-Client']).toBe(`${pkg.version} ${words}`);
  });

  it('goes with a read and with a request nobody is signed in for', async () => {
    mockToken = undefined;
    launch();

    await HttpUtils.xhr(
      SIDE_EFFECT_REQUEST_COMMANDS.GET_SHARED_SESSION_PREVIEW,
      {
        code: 'K7QX2M',
      },
    );

    expect(sentHeaders()).toEqual({
      'X-Kiroku-App-Version': pkg.version,
      'X-Kiroku-Client': `${pkg.version} ios store`,
    });
  });

  it.each([
    ['the environment is unknown', 'somewhere', 'iOS'],
    ['the platform is unknown', 'production', 'Windows'],
  ])('is left out when %s', async (_, environment, platform) => {
    mockGetEnvironment.mockResolvedValue(environment);
    mockGetPlatform.mockReturnValue(platform);
    launch();

    await HttpUtils.xhr(WRITE_COMMANDS.OPEN_APP, {});

    expect(sentHeaders()).not.toHaveProperty('X-Kiroku-Client');
    expect(sentHeaders().Authorization).toBe('Bearer valid-token');
  });

  it('goes with the first request after the environment arrives', async () => {
    let answer: (environment: string) => void = () => {};
    mockGetEnvironment.mockReturnValue(
      new Promise(resolve => {
        answer = resolve;
      }),
    );
    launch();

    await HttpUtils.xhr(WRITE_COMMANDS.OPEN_APP, {});
    expect(sentHeaders()).not.toHaveProperty('X-Kiroku-Client');

    answer('production');
    mockFetch.mockClear();
    await HttpUtils.xhr(WRITE_COMMANDS.OPEN_APP, {});

    expect(sentHeaders()['X-Kiroku-Client']).toBe(`${pkg.version} ios store`);
  });

  it('is left out, with no error, when the environment cannot be had', async () => {
    mockGetEnvironment.mockRejectedValue(new Error('no answer'));
    launch();

    await HttpUtils.xhr(WRITE_COMMANDS.OPEN_APP, {});

    expect(sentHeaders()).not.toHaveProperty('X-Kiroku-Client');
  });

  it('holds no request up while the environment is on its way', async () => {
    mockGetEnvironment.mockReturnValue(new Promise(() => {}));
    launch();

    await HttpUtils.xhr(WRITE_COMMANDS.OPEN_APP, {});

    expect(sentHeaders()).not.toHaveProperty('X-Kiroku-Client');
  });
});
