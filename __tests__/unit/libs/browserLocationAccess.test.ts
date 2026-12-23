/**
 * Whether the browser gives the position, as far as it can be told. Safari may
 * answer `prompt` after the user has allowed it.
 */
import getCurrentPosition from '@libs/getCurrentPosition/index.web';
import getLocationAccess from '@libs/Permissions/getLocationAccess/index.web';
import requestPermission from '@libs/Permissions/requestPermission.web';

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

beforeEach(async () => {
  jest.useFakeTimers();
  // A denial forgets what an earlier test was given.
  browser.read = 1;
  await getCurrentPosition();
  browser.read = 'position';
  browser.state = 'prompt';
});

afterEach(() => {
  jest.useRealTimers();
});

it('takes the word of a browser that says yes or no', async () => {
  browser.state = 'granted';
  await expect(getLocationAccess()).resolves.toBe('precise');
  await getCurrentPosition();
  browser.state = 'denied';
  await expect(getLocationAccess()).resolves.toBe('none');
});

it.each([
  ['asking for it', () => requestPermission('location')],
  ['reading it', () => getCurrentPosition()],
])('counts a position given while %s as access', async (_name, read) => {
  await expect(getLocationAccess()).resolves.toBe('none');
  await read();
  await expect(getLocationAccess()).resolves.toBe('precise');
  browser.state = undefined;
  await expect(getLocationAccess()).resolves.toBe('precise');
});

it('forgets it with a denial, but not with a slow answer', async () => {
  await getCurrentPosition();
  browser.read = 3;
  await getCurrentPosition();
  await expect(getLocationAccess()).resolves.toBe('precise');
  browser.read = 1;
  await getCurrentPosition();
  await expect(getLocationAccess()).resolves.toBe('none');
});
