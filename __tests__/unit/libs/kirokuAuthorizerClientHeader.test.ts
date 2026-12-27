/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Pusher's channel authorization is a `fetch` of its own, so it has to add the
 * `X-Kiroku-Client` header itself.
 */
import type AuthorizerType from '@libs/Pusher/kirokuAuthorizer';
import pkg from '../../../package.json';

jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({
    currentUser: {getIdToken: () => Promise.resolve('valid-token')},
  }),
}));

const mockGetEnvironment = jest.fn<Promise<string>, []>();
jest.mock('@libs/Environment/Environment', () => ({
  getEnvironment: () => mockGetEnvironment(),
}));

jest.mock('@libs/getPlatform', () => ({
  __esModule: true,
  default: () => 'iOS',
}));

jest.mock('@libs/ApiUtils', () => ({
  getKirokuApiRoot: () => 'https://api.test',
}));

/** Authorizes a channel and returns the headers the request went with. */
async function authorize(): Promise<Record<string, string>> {
  jest.resetModules();
  const authorizer = (
    require('@libs/Pusher/kirokuAuthorizer') as {default: typeof AuthorizerType}
  ).default;
  const mockFetch = jest.fn(() =>
    Promise.resolve({
      ok: true,
      json: () => Promise.resolve({auth: 'signature'}),
    }),
  );
  global.fetch = mockFetch as unknown as typeof fetch;

  await new Promise(resolve => {
    authorizer(
      {name: 'private-user'} as Parameters<typeof authorizer>[0],
      {} as Parameters<typeof authorizer>[1],
    ).authorize('1234.5678', resolve);
  });

  expect(mockFetch).toHaveBeenCalledTimes(1);
  const [, init] = mockFetch.mock.calls[0] as unknown as [string, RequestInit];
  return init.headers as Record<string, string>;
}

describe('the Pusher authorization request', () => {
  it('has the client header', async () => {
    mockGetEnvironment.mockResolvedValue('production');

    expect((await authorize())['X-Kiroku-Client']).toBe(
      `${pkg.version} ios store`,
    );
  });

  it('goes without it while the environment is unknown', async () => {
    mockGetEnvironment.mockReturnValue(new Promise(() => {}));

    expect(await authorize()).toEqual({
      Authorization: 'Bearer valid-token',
      'Content-Type': 'application/x-www-form-urlencoded',
    });
  });
});
