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
import WhatsNewHost from '@components/WhatsNew/WhatsNewHost';
import type {WhatsNewScreenProps} from '@components/WhatsNew/WhatsNewScreen';
import * as RecapOpening from '@libs/RecapOpening';
import {RELEASE_NOTES} from '@libs/WhatsNew';
import * as WhatsNewOpening from '@libs/WhatsNew/opening';
import type {ThemeStyles} from '@styles/index';
import type {ThemeColors} from '@styles/theme/types';
import {markWhatsNewSeen} from '@userActions/Preferences';
import {leaveAppAndComeBack} from '../../utils/appTrips';

/** How each slide ends, in the order they began. */
const mockSlides: Array<() => void> = [];
jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);
// A slide ends when the test says so.
jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual<Record<string, unknown>>(
    'react-native-reanimated/mock',
  ),
  withTiming: (
    value: number,
    _config: unknown,
    onEnd?: (isFinished: boolean) => void,
  ) => {
    mockSlides.push(() => onEnd?.(true));
    return value;
  },
}));
// The test tools are there with the screen itself switched off.
jest.mock('@hooks/useFeatureFlag', () => ({
  __esModule: true,
  default: () => false,
}));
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
  markWhatsNewSeen: jest.fn(() => Promise.resolve()),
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
      <WhatsNewHost>{null}</WhatsNewHost>
    </>,
  );
const findScreen = () =>
  screen.queryByTestId('screen', {includeHiddenElements: true});
const finishSlide = () => act(() => mockSlides.splice(0).at(-1)?.());
/** From when it's up, its button rests for a moment. */
const pressContinue = () => {
  act(() => jest.advanceTimersByTime(400));
  fireEvent.press(screen.getByTestId('screen'));
  finishSlide();
};
const tap = (version: string) =>
  fireEvent.press(screen.getByTestId(`test-tools-whats-new-${version}`));

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockSlides.length = 0;
  mockAuth.currentUser = {uid: 'me'};
  jest
    .requireMock<{default: jest.Mock}>('@hooks/useThemeStyles')
    .default.mockReturnValue(createStyles(theme));
});

afterEach(() => {
  act(() => WhatsNewOpening.remove());
  jest.useRealTimers();
});

it('has every version in the build, the ones that never open by themselves too', () => {
  renderBoth();

  expect(RELEASE_NOTES.some(({opens}) => !opens)).toBe(true);
  RELEASE_NOTES.forEach(({version}) =>
    expect(screen.getByText(version)).toBeOnTheScreen(),
  );
  expect(findScreen()).toBeNull();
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
  expect(findScreen()).toHaveTextContent('1.0.5');
  finishSlide();
  expect(screen.getByTestId('screen')).toHaveTextContent('1.0.5');
});

it('goes away on Continue, and can be opened again', () => {
  renderBoth();
  tap('1.0.6');
  finishSlide();
  pressContinue();
  expect(findScreen()).toBeNull();

  tap('1.0.6');
  finishSlide();
  expect(screen.getByTestId('screen')).toHaveTextContent('1.0.6');
});

it('shows another one where one is up already, from the start', () => {
  renderBoth();
  tap('1.0.6');
  finishSlide();
  tap('1.0.5');
  expect(findScreen()).toHaveTextContent('1.0.5');
  expect(WhatsNewOpening.getShown()?.stage).toBe('coming');

  finishSlide();
  expect(WhatsNewOpening.getShown()?.stage).toBe('up');
});

it('goes away on a touch while it slides in, like the real one', () => {
  renderBoth();
  tap('1.0.6');
  act(() => WhatsNewOpening.noticeTouch());
  expect(findScreen()).toBeNull();
});

it('remembers nothing', () => {
  const writes = (['merge', 'set', 'update', 'multiSet'] as const).map(method =>
    jest.spyOn(Onyx, method),
  );
  renderBoth();
  tap('1.0.6');
  finishSlide();
  pressContinue();

  expect(markWhatsNewSeen).not.toHaveBeenCalled();
  writes.forEach(write => {
    expect(write).not.toHaveBeenCalled();
    write.mockRestore();
  });
});

it('leaves the chance of this return alone', () => {
  act(leaveAppAndComeBack);
  renderBoth();
  tap('1.0.6');
  finishSlide();
  pressContinue();

  expect(RecapOpening.getChance()).toBe('waiting');
  expect(RecapOpening.hasWhatsNewOpened()).toBe(false);
});
