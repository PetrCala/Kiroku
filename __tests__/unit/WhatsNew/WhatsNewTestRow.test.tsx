/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The row in the test tools that opens the screen of any release in the build
 * (docs/whats-new.md, 5.6), and the place it's shown in. What the account has
 * seen is left alone.
 */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import Onyx from 'react-native-onyx';
import WhatsNewTestRow from '@components/TestToolsModal/WhatsNewTestRow';
import * as TestScreen from '@components/WhatsNew/testScreen';
import WhatsNewTestHost from '@components/WhatsNew/WhatsNewTestHost';
import type {WhatsNewScreenProps} from '@components/WhatsNew/WhatsNewScreen';
import {RELEASE_NOTES} from '@libs/WhatsNew';
import type {ThemeStyles} from '@styles/index';
import type {ThemeColors} from '@styles/theme/types';
import {updatePreferences} from '@userActions/Preferences';

jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
const mockAuth: {currentUser: {uid: string} | null} = {currentUser: null};
jest.mock('@context/global/FirebaseContext', () => ({
  __esModule: true,
  useFirebase: () => ({auth: mockAuth}),
}));
jest.mock('@components/Button', () => {
  const {Pressable, Text} = jest.requireActual<{
    Pressable: React.ComponentType<Record<string, unknown>>;
    Text: React.ComponentType<{children: React.ReactNode}>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({
      text,
      onPress,
      testID,
    }: {
      text: string;
      onPress: () => void;
      testID: string;
    }) => (
      <Pressable accessibilityRole="button" onPress={onPress} testID={testID}>
        <Text>{text}</Text>
      </Pressable>
    ),
  };
});
// The screen has its own tests; here it's which release it's for, and its way out.
jest.mock('@components/WhatsNew/WhatsNewScreen', () => {
  const {Text} = jest.requireActual<{
    Text: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({notes, onClose}: WhatsNewScreenProps) => (
      <Text testID="screen" onPress={onClose}>
        {notes.version}
      </Text>
    ),
  };
});
jest.mock('@userActions/Preferences', () => ({
  __esModule: true,
  updatePreferences: jest.fn(() => Promise.resolve()),
}));

const {default: createStyles} = jest.requireActual<{
  default: (theme: ThemeColors) => ThemeStyles;
}>('@styles/index');
const {default: theme} = jest.requireActual<{default: ThemeColors}>(
  '@styles/theme/themes/light',
);

const closeTools = jest.fn();
const renderBoth = () =>
  render(
    <>
      <WhatsNewTestRow onClose={closeTools} />
      <WhatsNewTestHost />
    </>,
  );
const tap = (version: string) =>
  fireEvent.press(screen.getByTestId(`test-tools-whats-new-${version}`));

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.currentUser = {uid: 'me'};
  jest
    .requireMock<{default: jest.Mock}>('@hooks/useThemeStyles')
    .default.mockReturnValue(createStyles(theme));
});

afterEach(() => {
  act(() => TestScreen.close());
});

it('has every version in the build, the ones that never open by themselves too', () => {
  renderBoth();

  expect(RELEASE_NOTES.some(({opens}) => !opens)).toBe(true);
  RELEASE_NOTES.forEach(({version}) =>
    expect(screen.getByText(version)).toBeOnTheScreen(),
  );
  expect(screen.queryByTestId('screen')).toBeNull();
});

it('is left out while nobody is signed in, as the screen has no place then', () => {
  mockAuth.currentUser = null;
  renderBoth();

  expect(screen.queryAllByText(/./)).toHaveLength(0);
});

it('closes the test tools, and shows the screen of the version tapped', () => {
  renderBoth();
  tap('1.0.5');

  expect(closeTools).toHaveBeenCalledTimes(1);
  expect(screen.getByTestId('screen')).toHaveTextContent('1.0.5');
});

it('goes away on Continue, and can be opened again', () => {
  renderBoth();
  tap('1.0.6');
  fireEvent.press(screen.getByTestId('screen'));
  expect(screen.queryByTestId('screen')).toBeNull();

  tap('1.0.6');
  expect(screen.getByTestId('screen')).toHaveTextContent('1.0.6');
});

it('remembers nothing', () => {
  const writes = (['merge', 'set', 'update', 'multiSet'] as const).map(method =>
    jest.spyOn(Onyx, method),
  );
  renderBoth();
  tap('1.0.6');
  fireEvent.press(screen.getByTestId('screen'));

  expect(updatePreferences).not.toHaveBeenCalled();
  writes.forEach(write => {
    expect(write).not.toHaveBeenCalled();
    write.mockRestore();
  });
});
