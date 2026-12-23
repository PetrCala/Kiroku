/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The part of the new screen that every app start loads: it shows the skeleton
 * by itself, only then asks for the rest, and says so when that can't be had.
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import * as Localize from '@libs/Localize';
import type {ImportOptions} from '@screens/Statistics/period/importOrReloadPage/types';
import PeriodStatisticsScreen from '@screens/Statistics/period/PeriodStatisticsScreen';
import type {ThemeStyles} from '@styles/index';
import type {ThemeColors} from '@styles/theme/types';
import CONST from '@src/CONST';
import type {TranslationPaths} from '@src/languages/types';

type Load = () => Promise<unknown>;

let mockIsFocused: boolean;
let mockIsOffline: boolean;
const mockImport = jest.fn<Promise<unknown>, [Load, ImportOptions]>();
const mockTranslate = (key: TranslationPaths, ...params: never[]) =>
  Localize.translate(CONST.LOCALES.EN, key, ...params);

jest.mock('@react-navigation/native', () => ({
  __esModule: true,
  useIsFocused: () => mockIsFocused,
}));
jest.mock('@screens/Statistics/period/importOrReloadPage', () => ({
  __esModule: true,
  default: (load: Load, options: ImportOptions) => mockImport(load, options),
}));
jest.mock('@screens/Statistics/period/PeriodStatistics', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<Record<string, unknown>>;
  };
  return {__esModule: true, default: () => <View testID="content" />};
});
jest.mock('@screens/Statistics/period/PeriodStatisticsSkeleton', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<Record<string, unknown>>;
  };
  return {
    __esModule: true,
    default: ({kind}: {kind: string}) => <View testID={`skeleton-${kind}`} />,
  };
});
jest.mock('@screens/Statistics/period/usePeriodKind', () => ({
  __esModule: true,
  default: () => ({kind: 'year', selectKind: jest.fn(), isLoading: false}),
}));
jest.mock('@components/ScreenWrapper', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/HeaderWithBackButton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/OfflineIndicator', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Button', () => {
  const {Pressable, Text} = require('react-native') as Record<
    'Pressable' | 'Text',
    React.ComponentType<Record<string, unknown>>
  >;
  return {
    __esModule: true,
    default: ({text, onPress}: {text: string; onPress: () => void}) => (
      <Pressable accessibilityRole="button" onPress={onPress}>
        <Text>{text}</Text>
      </Pressable>
    ),
  };
});
jest.mock('@hooks/useBottomTabBarHeight', () => ({
  __esModule: true,
  default: () => 0,
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: mockTranslate}),
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: mockIsOffline}),
}));
jest.mock('@hooks/useStyleUtils', () => ({
  __esModule: true,
  default: () => ({getMarginBottom: () => ({})}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useTheme', () => ({__esModule: true, default: jest.fn()}));
jest.mock('@libs/Log', () => ({__esModule: true, default: {warn: jest.fn()}}));

const theme = jest.requireActual<{default: ThemeColors}>(
  '@styles/theme/themes/light',
).default;
const createStyles = jest.requireActual<{
  default: (colors: ThemeColors) => ThemeStyles;
}>('@styles/index').default;

const failOnce = () =>
  mockImport.mockRejectedValueOnce(new Error('Loading chunk 1 failed'));

function open() {
  const {rerender} = render(<PeriodStatisticsScreen />);
  return {
    /** Leaves the tab or comes to it, or the connection comes or goes. */
    change: ({isFocused = mockIsFocused, isOffline = mockIsOffline}) => {
      mockIsFocused = isFocused;
      mockIsOffline = isOffline;
      rerender(<PeriodStatisticsScreen />);
    },
  };
}

beforeEach(() => {
  mockIsFocused = true;
  mockIsOffline = false;
  mockImport.mockReset();
  mockImport.mockImplementation(load => load());
  jest
    .requireMock<{default: jest.Mock}>('@hooks/useTheme')
    .default.mockReturnValue(theme);
  jest
    .requireMock<{default: jest.Mock}>('@hooks/useThemeStyles')
    .default.mockReturnValue(createStyles(theme));
});

it('shows the skeleton with the chosen kind, then loads the content once', async () => {
  const {change} = open();
  expect(screen.getByTestId('skeleton-year')).toBeTruthy();

  expect(await screen.findByTestId('content')).toBeTruthy();
  expect(screen.queryByTestId('skeleton-year')).toBeNull();

  change({isFocused: false});
  change({isFocused: true});
  expect(screen.getByTestId('content')).toBeTruthy();
  expect(mockImport).toHaveBeenCalledTimes(1);
});

it('says that it could not be loaded, and tries again when asked', async () => {
  failOnce();
  open();
  expect(await screen.findByTestId('statistics-not-loaded')).toHaveTextContent(
    "Couldn't load this screen.Try again",
  );
  expect(screen.queryByTestId('skeleton-year')).toBeNull();
  expect(mockImport.mock.lastCall?.[1].isAskedFor).toBe(false);

  fireEvent.press(screen.getByRole('button'));
  expect(screen.getByTestId('skeleton-year')).toBeTruthy();
  expect(await screen.findByTestId('content')).toBeTruthy();
  expect(mockImport.mock.lastCall?.[1].isAskedFor).toBe(true);
});

it('tries again on the next visit', async () => {
  failOnce();
  const {change} = open();
  await screen.findByTestId('statistics-not-loaded');

  change({isFocused: false});
  expect(mockImport).toHaveBeenCalledTimes(1);
  change({isFocused: true});
  expect(await screen.findByTestId('content')).toBeTruthy();
});

it('asks for a connection, and loads when there is one', async () => {
  mockIsOffline = true;
  failOnce();
  const {change} = open();
  expect(await screen.findByTestId('statistics-not-loaded')).toHaveTextContent(
    /^This screen isn't on this device yet\. Connect to load it\./,
  );

  change({isOffline: false});
  expect(await screen.findByTestId('content')).toBeTruthy();
});

it('gives up an attempt when it is left, so that no reload follows', async () => {
  let fail: (error: Error) => void = () => {};
  mockImport.mockReturnValueOnce(
    new Promise((_, reject) => {
      fail = reject;
    }),
  );
  const {change} = open();
  const [, {signal}] = mockImport.mock.calls[0];
  expect(signal.aborted).toBe(false);
  change({isFocused: false});
  expect(signal.aborted).toBe(true);

  // Nobody is there to read that it failed, and the next visit asks again.
  await act(async () => fail(new Error('Loading chunk 1 failed')));
  expect(screen.getByTestId('skeleton-year')).toBeTruthy();
  change({isFocused: true});
  expect(await screen.findByTestId('content')).toBeTruthy();
});
