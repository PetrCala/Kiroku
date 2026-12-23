/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * What happens on the web when a part of the code can't be loaded. Jest
 * resolves the folder to the native file, so the web one is required by its
 * full name.
 */
import updateApp from '@libs/actions/AppUpdate/updateApp';
import importOnNative from '@screens/Statistics/period/importOrReloadPage';
import type ImportOrReloadPage from '@screens/Statistics/period/importOrReloadPage/types';

jest.mock('@libs/actions/AppUpdate/updateApp', () => ({
  __esModule: true,
  default: jest.fn(),
}));

const importOnWeb = jest.requireActual<{default: ImportOrReloadPage}>(
  '@screens/Statistics/period/importOrReloadPage/index.ts',
).default;

const mockReload = jest.mocked(updateApp);
const mockFetch = jest.fn<Promise<{ok: boolean}>, [string, RequestInit]>();
const originalFetch = global.fetch;

const GONE = new Error('Loading chunk 1 failed');
const failToLoad = () => Promise.reject(GONE);

const settle = () =>
  new Promise<void>(resolve => {
    setTimeout(resolve, 0);
  });

/** Loads, and tells how that ended: a reload never does. */
async function attempt(
  load: () => Promise<unknown>,
  {isAskedFor = false, signal = new AbortController().signal} = {},
) {
  let outcome: unknown = 'still waiting';
  importOnWeb(load, {isAskedFor, signal}).then(
    module => {
      outcome = module;
    },
    (error: unknown) => {
      outcome = error;
    },
  );
  await settle();
  return outcome;
}

beforeAll(() => {
  global.fetch = mockFetch as unknown as typeof fetch;
});
afterAll(() => {
  global.fetch = originalFetch;
});
beforeEach(() => {
  sessionStorage.clear();
  mockReload.mockClear();
  mockFetch.mockReset();
  mockFetch.mockResolvedValue({ok: true});
});

it('reloads the page once, and then says that it failed', async () => {
  expect(await attempt(failToLoad)).toBe('still waiting');
  expect(mockReload).toHaveBeenCalledTimes(1);

  expect(await attempt(failToLoad)).toBe(GONE);
  expect(mockReload).toHaveBeenCalledTimes(1);
});

it('never reloads a page that would not come back', async () => {
  mockFetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));
  expect(await attempt(failToLoad)).toBe(GONE);
  mockFetch.mockResolvedValueOnce({ok: false});
  expect(await attempt(failToLoad)).toBe(GONE);
  expect(mockReload).not.toHaveBeenCalled();

  // The one reload is still there for when the connection is back.
  await attempt(failToLoad);
  expect(mockReload).toHaveBeenCalledTimes(1);
});

it('asks the server for the page, not the cache', async () => {
  await attempt(failToLoad);
  expect(mockFetch).toHaveBeenCalledWith(
    window.location.href,
    expect.objectContaining({cache: 'no-store'}),
  );
});

it('reloads again when someone asks for another try', async () => {
  await attempt(failToLoad);
  await attempt(failToLoad, {isAskedFor: true});
  expect(mockReload).toHaveBeenCalledTimes(2);
});

it('can reload for the next release after the code has loaded', async () => {
  await attempt(failToLoad);
  expect(await attempt(() => Promise.resolve('module'))).toBe('module');
  await attempt(failToLoad);
  expect(mockReload).toHaveBeenCalledTimes(2);
});

it('leaves the page alone once the screen is left', async () => {
  const visit = new AbortController();
  let answer: (response: {ok: boolean}) => void = () => {};
  mockFetch.mockReturnValueOnce(
    new Promise(resolve => {
      answer = resolve;
    }),
  );
  await attempt(failToLoad, {signal: visit.signal});
  visit.abort();
  answer({ok: true});
  await settle();
  expect(mockReload).not.toHaveBeenCalled();
});

it('only loads on a phone, where there is no page', async () => {
  const {signal} = new AbortController();
  await expect(
    importOnNative(failToLoad, {isAskedFor: true, signal}),
  ).rejects.toBe(GONE);
  expect(mockFetch).not.toHaveBeenCalled();
  expect(mockReload).not.toHaveBeenCalled();
});
