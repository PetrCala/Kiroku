/**
 * Whether the browser gives the position, as far as it can be told. Safari may
 * answer `prompt` after the user has allowed it, and does so after a reload.
 */
import type {GetCurrentPosition} from '@libs/getCurrentPosition/types';
import type * as BrowserLocationGrant from '@libs/Permissions/browserLocationGrant';
import type {GetLocationAccess} from '@libs/Permissions/getLocationAccess/types';
import type requestPermissionType from '@libs/Permissions/requestPermission.web';

type Page = {
  getCurrentPosition: GetCurrentPosition;
  getLocationAccess: GetLocationAccess;
  requestPermission: typeof requestPermissionType;
  subscribe: typeof BrowserLocationGrant.subscribeToLocationAnswers;
};

type Browser = {
  /** What a permission query answers. It throws without one. */
  state?: PermissionState;
  /** Whether a read gives a position, or the code of its error. */
  read: 'position' | 1 | 3;
};

const browser: Browser = {read: 'position'};
const originalNavigator = Object.getOwnPropertyDescriptor(
  globalThis,
  'navigator',
);

beforeAll(() => {
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      permissions: {
        query: () =>
          browser.state
            ? Promise.resolve({state: browser.state})
            : Promise.reject(new Error('unsupported')),
      },
      geolocation: {
        getCurrentPosition: (
          onPosition: (position: unknown) => void,
          onError: (error: {code: number}) => void,
        ) =>
          browser.read === 'position'
            ? onPosition({coords: {latitude: 1, longitude: 2}, timestamp: 3})
            : onError({code: browser.read}),
      },
    },
  });
});

afterAll(() => {
  if (originalNavigator) {
    Object.defineProperty(globalThis, 'navigator', originalNavigator);
  }
});

/* eslint-disable global-require, @typescript-eslint/no-require-imports -- a fresh copy per test needs require */
/** The page right after a reload, when nothing has asked for the position. */
function reload(): Page {
  let page: Page | undefined;
  jest.isolateModules(() => {
    page = {
      getCurrentPosition: (
        require('@libs/getCurrentPosition/index.web') as {
          default: GetCurrentPosition;
        }
      ).default,
      getLocationAccess: (
        require('@libs/Permissions/getLocationAccess/index.web') as {
          default: GetLocationAccess;
        }
      ).default,
      requestPermission: (
        require('@libs/Permissions/requestPermission.web') as {
          default: typeof requestPermissionType;
        }
      ).default,
      subscribe: (
        require('@libs/Permissions/browserLocationGrant') as typeof BrowserLocationGrant
      ).subscribeToLocationAnswers,
    };
  });
  if (!page) {
    throw new Error('The page did not load');
  }
  return page;
}
/* eslint-enable global-require, @typescript-eslint/no-require-imports */

let page: Page;

beforeEach(() => {
  jest.useFakeTimers();
  browser.read = 'position';
  browser.state = 'prompt';
  page = reload();
});

afterEach(() => {
  jest.useRealTimers();
});

it('takes the word of a browser that says yes or no', async () => {
  browser.state = 'granted';
  await expect(page.getLocationAccess()).resolves.toBe('precise');
  await page.getCurrentPosition();
  browser.state = 'denied';
  await expect(page.getLocationAccess()).resolves.toBe('none');
});

it.each<[string, PermissionState | undefined]>([
  ['would ask', 'prompt'],
  ['says nothing', undefined],
])('cannot tell after a reload when the browser %s', async (_name, state) => {
  browser.state = state;
  await expect(page.getLocationAccess()).resolves.toBe('unknown');
});

it.each<[string, () => Promise<unknown>]>([
  ['asking for it', () => page.requestPermission('location')],
  ['reading it', () => page.getCurrentPosition()],
])('counts a position given while %s as access', async (_name, read) => {
  await read();
  await expect(page.getLocationAccess()).resolves.toBe('precise');
  browser.state = undefined;
  await expect(page.getLocationAccess()).resolves.toBe('precise');
  await expect(reload().getLocationAccess()).resolves.toBe('unknown');
});

it('takes a denial for a no, but not a slow answer', async () => {
  browser.read = 3;
  await page.getCurrentPosition();
  await expect(page.getLocationAccess()).resolves.toBe('unknown');
  browser.read = 'position';
  await page.getCurrentPosition();
  browser.read = 3;
  await page.getCurrentPosition();
  await expect(page.getLocationAccess()).resolves.toBe('precise');
  browser.read = 1;
  await page.getCurrentPosition();
  await expect(page.getLocationAccess()).resolves.toBe('none');
});

it('tells whoever listens about each yes and no', async () => {
  const listener = jest.fn();
  const stop = page.subscribe(listener);
  await page.requestPermission('location');
  await page.getCurrentPosition();
  expect(listener).toHaveBeenCalledTimes(2);
  browser.read = 3;
  await page.getCurrentPosition();
  expect(listener).toHaveBeenCalledTimes(2);
  browser.read = 1;
  await page.getCurrentPosition();
  expect(listener).toHaveBeenCalledTimes(3);
  stop();
  await page.getCurrentPosition();
  expect(listener).toHaveBeenCalledTimes(3);
});
