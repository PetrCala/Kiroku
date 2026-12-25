/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/** Every request to kiroku-api says which version of the app it's from. */
import type {WRITE_COMMANDS as WriteCommands} from '@libs/API/types';
import type HttpUtilsType from '@libs/HttpUtils';
import pkg from '../../../package.json';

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

type SentRequest = {url: string; init: RequestInit};

function mockFetchOk(sent: SentRequest[]) {
  global.fetch = jest.fn((url: string, init: RequestInit) => {
    sent.push({url, init});
    return Promise.resolve({
      ok: true,
      status: 200,
      statusText: 'OK',
      headers: {get: () => null},
      json: () => Promise.resolve({jsonCode: 200, onyxData: []}),
    });
  }) as unknown as typeof fetch;
}

describe('HttpUtils app version', () => {
  let HttpUtils: typeof HttpUtilsType;
  let WRITE_COMMANDS: typeof WriteCommands;
  let sent: SentRequest[];

  beforeEach(() => {
    jest.resetModules();
    HttpUtils = (require('@libs/HttpUtils') as {default: typeof HttpUtilsType})
      .default;
    WRITE_COMMANDS = (
      require('@libs/API/types') as {WRITE_COMMANDS: typeof WriteCommands}
    ).WRITE_COMMANDS;
    sent = [];
    mockFetchOk(sent);
  });

  it('is on a read and on a write', async () => {
    await HttpUtils.xhr(WRITE_COMMANDS.OPEN_APP, {});
    await HttpUtils.xhr(WRITE_COMMANDS.UPDATE_SESSION, {
      sessionId: 's1',
      session: {start_time: 1},
    });

    expect(sent).toHaveLength(2);
    sent.forEach(({init}) =>
      expect(
        (init.headers as Record<string, string>)['X-Kiroku-App-Version'],
      ).toBe(pkg.version),
    );
  });
});
