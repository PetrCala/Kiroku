/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The one-time screen before the Home feed and the two-answer control it
 * shares with Settings > Privacy (docs/session-feed.md, 8.10): "Friends" is
 * chosen at first, a tap moves the choice, and Continue stores the answer with
 * the time it was given. The preview's cards are covered by the card's own
 * tests and stand in as an empty view here.
 */
import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react-native';
import FeedIntro from '@components/FeedIntro';
import SessionVisibilityChoice from '@components/SessionVisibilityChoice';
import type {ThemeStyles} from '@styles/index';
import type {ThemeColors} from '@styles/theme/types';
import * as PreferencesActions from '@userActions/Preferences';
import CONST from '@src/CONST';

jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({windowHeight: 812, windowWidth: 375}),
}));
jest.mock('@components/Pressable', () => {
  const {Pressable} = jest.requireActual<{
    Pressable: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    PressableWithFeedback: Pressable,
    PressableWithoutFeedback: Pressable,
  };
});
jest.mock('@components/ScrollView', () => {
  const {ScrollView} = jest.requireActual<{
    ScrollView: React.ComponentType;
  }>('react-native');
  return {__esModule: true, default: ScrollView};
});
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
jest.mock('@components/FeedIntro/FeedIntroPreview', () => {
  const {View} = jest.requireActual<{
    View: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({visibility}: {visibility: string}) => (
      <View testID={`feed-intro-preview-${visibility}`} />
    ),
  };
});
jest.mock('@userActions/Preferences', () => ({
  updatePreferences: jest.fn(() => Promise.resolve()),
}));

const {default: createStyles} = jest.requireActual<{
  default: (theme: ThemeColors) => ThemeStyles;
}>('@styles/index');
const {default: theme} = jest.requireActual<{default: ThemeColors}>(
  '@styles/theme/themes/light',
);
const styles = createStyles(theme);

const mockOf = (path: string) =>
  jest.requireMock<{default: jest.Mock}>(path).default;

const {FRIENDS, PRIVATE} = CONST.SESSION.VISIBILITY;
const PRIVATE_ALREADY = {default_session_visibility: PRIVATE};

const choice = (value: string) =>
  screen.getByTestId(`session-visibility-choice-${value}`);
// Pressable hands aria-checked to its view as accessibilityState.checked.
const isChecked = (value: string) =>
  (choice(value).props.accessibilityState as {checked?: boolean} | undefined)
    ?.checked;

beforeEach(() => {
  jest.clearAllMocks();
  mockOf('@hooks/useThemeStyles').mockReturnValue(styles);
});

describe('SessionVisibilityChoice', () => {
  it('marks the chosen answer and reports a tap on the other', () => {
    const onChange = jest.fn();
    render(
      <SessionVisibilityChoice
        value={FRIENDS}
        onChange={onChange}
        accessibilityLabel="question"
      />,
    );

    expect(isChecked(FRIENDS)).toBe(true);
    expect(isChecked(PRIVATE)).toBe(false);
    expect(choice(FRIENDS).props.role).toBe(CONST.ROLE.RADIO);

    fireEvent.press(choice(PRIVATE));
    expect(onChange).toHaveBeenCalledWith(PRIVATE);
  });

  it('outlines only the chosen answer in the text colour', () => {
    render(
      <SessionVisibilityChoice
        value={PRIVATE}
        onChange={jest.fn()}
        accessibilityLabel="question"
      />,
    );
    expect(choice(PRIVATE)).toHaveStyle({borderColor: theme.text});
    expect(choice(FRIENDS)).toHaveStyle({borderColor: theme.border});
  });
});

describe('FeedIntro', () => {
  const renderIntro = (preferences = {}) =>
    render(
      <FeedIntro
        isVisible
        userID="me"
        profile={{display_name: 'Petr', photo_url: ''}}
        preferences={preferences as never}
      />,
    );

  it('starts on "Friends" and stores it with the time on Continue', () => {
    const before = Date.now();
    renderIntro();

    expect(isChecked(FRIENDS)).toBe(true);
    expect(screen.getByTestId(`feed-intro-preview-${FRIENDS}`)).toBeTruthy();

    fireEvent.press(screen.getByTestId('feed-intro-continue'));

    const update = jest.mocked(PreferencesActions.updatePreferences);
    expect(update).toHaveBeenCalledTimes(1);
    const [patch] = update.mock.calls[0];
    expect(patch.default_session_visibility).toBe(FRIENDS);
    expect(patch.feed_intro_seen_at).toBeGreaterThanOrEqual(before);
  });

  it('stores "Only you" when that is the answer, and the preview follows it', () => {
    renderIntro();

    fireEvent.press(choice(PRIVATE));
    expect(isChecked(PRIVATE)).toBe(true);
    expect(screen.getByTestId(`feed-intro-preview-${PRIVATE}`)).toBeTruthy();

    fireEvent.press(screen.getByTestId('feed-intro-continue'));
    expect(
      jest.mocked(PreferencesActions.updatePreferences).mock.calls[0][0]
        .default_session_visibility,
    ).toBe(PRIVATE);
  });

  // A refused write is only worth an alert when it undoes something they chose.
  it.each([
    ['the default', {}, null, false],
    ['an answer they had given', PRIVATE_ALREADY, null, false],
    ['a new answer', {}, PRIVATE, true],
  ])(
    'says whether going on with %s changes anything',
    (_, preferences, tapped, isUserChange) => {
      renderIntro(preferences);
      if (tapped) {
        fireEvent.press(choice(tapped));
      }
      fireEvent.press(screen.getByTestId('feed-intro-continue'));

      expect(
        jest.mocked(PreferencesActions.updatePreferences).mock.calls[0][1],
      ).toEqual({isUserChange});
    },
  );

  it('opens on an answer the user already gave', () => {
    renderIntro({default_session_visibility: PRIVATE});
    expect(isChecked(PRIVATE)).toBe(true);
  });

  it('drops the preview when the screen is too short for it', () => {
    renderIntro();
    fireEvent(screen.getByTestId('feed-intro-scroll'), 'layout', {
      nativeEvent: {layout: {height: 500}},
    });
    fireEvent(screen.getByTestId('feed-intro-body'), 'layout', {
      nativeEvent: {layout: {height: 400}},
    });
    expect(screen.queryByTestId(`feed-intro-preview-${FRIENDS}`)).toBeNull();
  });
});
