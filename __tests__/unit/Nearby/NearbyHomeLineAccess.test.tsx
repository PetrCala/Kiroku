/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
import {act, render, screen} from '@testing-library/react-native';
import React from 'react';
import NearbyHomeLine from '@components/Nearby/NearbyHomeLine';
import getCurrentPosition from '@libs/getCurrentPosition/index.web';

/**
 * The line on Home shows whenever squares are sent. In a browser they start as
 * soon as anything on the page is given the position, so the line has to notice
 * that by itself. Everything between the browser and the line is real here.
 */
let mockState: PermissionState;
let position: 'given' | 'denied';

jest.mock('@libs/Permissions/getLocationAccess', () => ({
  __esModule: true,
  default: jest.requireActual<{default: unknown}>(
    '@libs/Permissions/getLocationAccess/index.web',
  ).default,
}));
jest.mock('@hooks/useIsAppVisible', () => ({
  __esModule: true,
  default: () => true,
}));
jest.mock('@hooks/useNearbyFriends', () => ({
  __esModule: true,
  default: () => ({takesPart: true, pickedFriendIDs: ['kuba']}),
}));
jest.mock('@userActions/Nearby', () => ({turnOffNearby: jest.fn()}));

type Mocks = {default: Record<string, () => unknown>};
// Declared as a function: the mocks run before any `const` here is set.
function mockUi(name: string) {
  return jest.requireActual<Mocks>('../../utils/nearbyMocks').default[name]();
}
jest.mock('@hooks/useLocalize', () => mockUi('localize'));
jest.mock('@hooks/useThemeStyles', () => mockUi('styles'));
jest.mock('@hooks/useTheme', () => mockUi('theme'));
jest.mock('@components/Icon', () => mockUi('nothing'));
jest.mock('@components/Pressable', () => mockUi('pressable'));
jest.mock('@components/Text', () => mockUi('text'));

const originalNavigator = Object.getOwnPropertyDescriptor(
  globalThis,
  'navigator',
);

beforeAll(() => {
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      permissions: {query: () => Promise.resolve({state: mockState})},
      geolocation: {
        getCurrentPosition: (
          onPosition: (value: unknown) => void,
          onError: (error: {code: number}) => void,
        ) =>
          position === 'given'
            ? onPosition({coords: {latitude: 1, longitude: 2}, timestamp: 3})
            : onError({code: 1}),
      },
    },
  });
});

afterAll(() => {
  if (originalNavigator) {
    Object.defineProperty(globalThis, 'navigator', originalNavigator);
  }
});

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

const settle = () =>
  act(async () => {
    for (let i = 0; i < 10; i++) {
      // eslint-disable-next-line no-await-in-loop
      await Promise.resolve();
    }
  });
/** As a drink with its location would. */
const readElsewhere = async () => {
  await act(async () => {
    await getCurrentPosition();
  });
  await settle();
};
const line = () => screen.queryByTestId('nearby-home-line');

it('comes and goes with the position, whoever asked for it', async () => {
  mockState = 'prompt';
  render(<NearbyHomeLine />);
  await settle();
  expect(line()).toBeNull();

  position = 'given';
  await readElsewhere();
  expect(line()).toBeTruthy();

  position = 'denied';
  await readElsewhere();
  expect(line()).toBeNull();
});

it('notices a yes in the browser with the next position', async () => {
  position = 'given';
  await getCurrentPosition();
  mockState = 'denied';
  render(<NearbyHomeLine />);
  await settle();
  expect(line()).toBeNull();

  // Allowed again in the browser's own settings, which tells the page nothing.
  mockState = 'granted';
  await readElsewhere();
  expect(line()).toBeTruthy();
});
