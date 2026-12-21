/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Where the HTTP layer puts a Pusher socket id it is handed. (That
 * `makeRequestWithSideEffects` hands it one is pinned in
 * `__tests__/actions/SideEffectResponseRace.test.ts`.) A POST route sends it
 * in the JSON body, where kiroku-api reads it to keep its push off the calling
 * device. A GET route builds its query from its own fields only, so the id
 * never ends up in a URL.
 */
import {READ_COMMANDS, SIDE_EFFECT_REQUEST_COMMANDS} from '@libs/API/types';
import HttpUtils from '@libs/HttpUtils';
import CONST from '@src/CONST';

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

const SOCKET_ID = '1234.5678';

/** What `makeRequestWithSideEffects` hands the HTTP layer besides the params. */
const SIDE_EFFECT_FIELDS = {
  appversion: '1.0.0',
  apiRequestType: CONST.API_REQUEST_TYPE.MAKE_REQUEST_WITH_SIDE_EFFECTS,
  pusherSocketID: SOCKET_ID,
};

let mockFetch: jest.Mock;

beforeEach(() => {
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

/** The url and init of the one fetch made. */
function sentRequest(): {url: string; init: RequestInit} {
  expect(mockFetch).toHaveBeenCalledTimes(1);
  const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
  return {url, init};
}

describe('the socket id of a side-effect request', () => {
  it('goes in the JSON body of a POST route', async () => {
    await HttpUtils.xhr(SIDE_EFFECT_REQUEST_COMMANDS.RESET_SESSION_JOIN_CODE, {
      sessionId: 'session-1',
      ...SIDE_EFFECT_FIELDS,
    });

    const {url, init} = sentRequest();
    expect(url).toBe(
      'https://api.test/v1/shared-sessions/session-1/join-code/reset',
    );
    expect(JSON.parse(init.body as string)).toEqual({
      sessionId: 'session-1',
      pusherSocketID: SOCKET_ID,
    });
  });

  it('stays out of the URL of a GET route with a path param', async () => {
    await HttpUtils.xhr(
      SIDE_EFFECT_REQUEST_COMMANDS.GET_SHARED_SESSION_PREVIEW,
      {code: 'K7QX2M', ...SIDE_EFFECT_FIELDS},
    );

    const {url, init} = sentRequest();
    expect(url).toBe('https://api.test/v1/shared-sessions/join/K7QX2M');
    expect(init.body).toBeNull();
  });

  it('stays out of the URL of a GET route with a query', async () => {
    await HttpUtils.xhr(READ_COMMANDS.SEARCH_USERS, {
      q: 'petr',
      ...SIDE_EFFECT_FIELDS,
    });

    const {url, init} = sentRequest();
    expect(url).toBe('https://api.test/v1/users/search?q=petr');
    expect(init.body).toBeNull();
  });
});
