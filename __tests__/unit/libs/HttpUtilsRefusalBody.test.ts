/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * A refused request keeps what the server said beside the status: the `code`
 * and details a shared session op is rolled back with (Sessions v2 W6b).
 */
import HttpUtils from '@libs/HttpUtils';
import HttpsError from '@libs/Errors/HttpsError';
import {WRITE_COMMANDS} from '@libs/API/types';

jest.mock('react-native-onyx', () => ({
  __esModule: true,
  default: {connect: jest.fn(), disconnect: jest.fn()},
}));
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({
    currentUser: {getIdToken: () => Promise.resolve('token')},
  }),
}));
jest.mock('@userActions/Session', () => ({
  signOut: jest.fn(() => Promise.resolve()),
}));
jest.mock('@libs/ApiUtils', () => ({
  getKirokuApiRoot: () => 'https://api.test',
  getApiRoot: () => 'https://api.test',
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

const originalFetch = global.fetch;

async function failWith(status: number, body: string): Promise<HttpsError> {
  global.fetch = jest.fn(() =>
    Promise.resolve({
      ok: false,
      status,
      statusText: 'Refused',
      headers: {get: () => null},
      json: () => Promise.resolve().then(() => JSON.parse(body) as unknown),
    }),
  ) as unknown as typeof fetch;
  try {
    await HttpUtils.xhr(WRITE_COMMANDS.SESSION_OP, {
      sessionId: 's1',
      opId: 'op1',
      type: 'claim_entry',
      payload: {},
    });
  } catch (error) {
    return error as HttpsError;
  }
  throw new Error('The request should have failed');
}

afterAll(() => {
  global.fetch = originalFetch;
});

it('hands on the body of a refusal', async () => {
  const body = {
    jsonCode: 409,
    onyxData: [],
    message: 'Taken',
    code: 'already_claimed',
    claimed_by: 'sam',
  };
  const error = await failWith(409, JSON.stringify(body));
  expect(error).toBeInstanceOf(HttpsError);
  expect(error).toMatchObject({status: '409', message: 'Refused', data: body});
});

it.each(['<html>', '"text"', '[1]', 'null', ''])(
  'reports the refusal all the same when the body is %p',
  async body => {
    const error = await failWith(460, body);
    expect(error).toMatchObject({status: '460', message: 'Refused'});
    expect(error.data).toBeUndefined();
  },
);

// The request queue reads the status to tell a transient failure (kept and
// retried) from a rejection (dropped).
it.each([408, 425, 429, 503])(
  'reports a transient %d with its status',
  async status => {
    expect(await failWith(status, '{}')).toMatchObject({
      status: String(status),
    });
  },
);
