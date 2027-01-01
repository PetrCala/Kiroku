/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The picture of joined sessions on a big release's screen (docs/whats-new.md,
 * 8.2): the app's real cards with made-up people. Nothing in it can be tapped or
 * read out, its days stay close to today, and it needs nothing of the account's.
 */
import {fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import Onyx from 'react-native-onyx';
import getJoinedNightSamples from '@components/WhatsNew/pictures/getJoinedNightSamples';
import JoinedNightPicture from '@components/WhatsNew/pictures/JoinedNightPicture';
import WhatsNewPictureFrame from '@components/WhatsNew/WhatsNewPictureFrame';
import type {ThemeStyles} from '@styles/index';
import type {ThemeColors} from '@styles/theme/types';
import {fetchSessionPhotoUrls} from '@userActions/SessionPhoto';
import CONST from '@src/CONST';
import type Locale from '@src/types/onyx/Locale';

const mockLocale: {current: Locale} = {current: 'en'};
const mockToday = {current: 0};

jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useStyleUtils', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useTheme', () => ({__esModule: true, default: jest.fn()}));
jest.mock('@hooks/useToday', () => ({
  __esModule: true,
  default: () => mockToday.current,
}));
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({windowHeight: 852, windowWidth: 393}),
}));
// The app's own words, as what the cards say is what the picture is for.
jest.mock('@hooks/useLocalize', () => {
  const {translate} = jest.requireActual<{
    translate: (locale: Locale, key: never, ...params: never[]) => string;
  }>('@libs/Localize');
  return {
    __esModule: true,
    default: () => ({
      translate: (key: never, ...params: never[]) =>
        translate(mockLocale.current, key, ...params),
      preferredLocale: mockLocale.current,
    }),
  };
});
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/ProfileImage', () => {
  const {View} = jest.requireActual<{
    View: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({photoUrl}: {photoUrl?: string}) => (
      <View testID="face" source={photoUrl} />
    ),
  };
});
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
// A copy of the names out of sight, which a device measures them by.
jest.mock('@components/SessionFeed/TextLines', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('expo-image', () => ({__esModule: true, Image: () => null}));
jest.mock('@components/SessionPhotoViewer', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@userActions/SessionPhoto', () => ({
  __esModule: true,
  fetchSessionPhotoUrls: jest.fn(() => Promise.resolve({})),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn()},
}));

const {default: createStyles} = jest.requireActual<{
  default: (theme: ThemeColors) => ThemeStyles;
}>('@styles/index');
const {default: createStyleUtils} = jest.requireActual<{
  default: (theme: ThemeColors, styles: ThemeStyles) => unknown;
}>('@styles/utils');
const {default: theme} = jest.requireActual<{default: ThemeColors}>(
  '@styles/theme/themes/light',
);
const styles = createStyles(theme);

const mockOf = (path: string) =>
  jest.requireMock<{default: jest.Mock}>(path).default;

const HIDDEN = {includeHiddenElements: true};
// A Thursday at noon, so the nights were a Wednesday's and a Tuesday's.
const THURSDAY = new Date(2027, 0, 14, 12).getTime();

const renderPicture = () =>
  render(<WhatsNewPictureFrame picture="joinedNight" />);

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({now: THURSDAY});
  mockLocale.current = CONST.LOCALES.EN;
  mockToday.current = THURSDAY;
  mockOf('@hooks/useTheme').mockReturnValue(theme);
  mockOf('@hooks/useThemeStyles').mockReturnValue(styles);
  mockOf('@hooks/useStyleUtils').mockReturnValue(
    createStyleUtils(theme, styles),
  );
});

afterEach(() => {
  jest.useRealTimers();
});

it('shows a night two people had together, and an ordinary one', () => {
  renderPicture();

  expect(screen.getByText('You and Kuba', HIDDEN)).toBeOnTheScreen();
  expect(screen.getByText('Terka', HIDDEN)).toBeOnTheScreen();
  expect(screen.getByText(/Wednesday evening.*Yesterday/, HIDDEN)).toBeTruthy();
  expect(screen.getByText(/Tuesday night.*2 days ago/, HIDDEN)).toBeTruthy();
});

it("is in the app's language", () => {
  mockLocale.current = CONST.LOCALES.CS_CZ;
  renderPicture();

  expect(screen.getByText('Vy a Kuba', HIDDEN)).toBeOnTheScreen();
  expect(screen.getByText(/Včera$/, HIDDEN)).toBeOnTheScreen();
  expect(screen.getByText(/před 2 dny$/, HIDDEN)).toBeOnTheScreen();
});

it('says yesterday whenever it is opened', () => {
  const monthsLater = new Date(2027, 5, 5, 12).getTime();
  jest.setSystemTime(monthsLater);
  mockToday.current = monthsLater;
  renderPicture();

  expect(screen.getByText(/Friday evening.*Yesterday/, HIDDEN)).toBeTruthy();
  expect(screen.getByText(/Thursday night.*2 days ago/, HIDDEN)).toBeTruthy();
});

it('has nothing for a screen reader', () => {
  renderPicture();

  expect(screen.queryAllByText(/./)).toHaveLength(0);
  expect(screen.queryAllByRole('button')).toHaveLength(0);
});

// Each of these is checked by itself, as together they'd hide that one is gone.
it.each([
  ['aria-hidden', true],
  ['accessibilityElementsHidden', true],
  ['importantForAccessibility', 'no-hide-descendants'],
  ['pointerEvents', 'none'],
])('has %s on its frame', (prop, value) => {
  renderPicture();

  expect(screen.getByTestId('whats-new-picture', HIDDEN)).toHaveProp(
    prop,
    value,
  );
});

// Without the frame, which already stops every tap.
it('has cards that lead nowhere', () => {
  render(<JoinedNightPicture />);

  const buttons = screen.getAllByRole('button');
  expect(buttons.length).toBeGreaterThan(0);
  buttons.forEach(button => fireEvent.press(button));
  expect(
    jest.requireMock<{default: {navigate: jest.Mock}}>(
      '@libs/Navigation/Navigation',
    ).default.navigate,
  ).not.toHaveBeenCalled();
});

it('is made of nobody real, and asks for nothing', () => {
  const writes = (['merge', 'set', 'update', 'multiSet'] as const).map(method =>
    jest.spyOn(Onyx, method),
  );
  renderPicture();

  const {people, friend} = getJoinedNightSamples(THURSDAY);
  [...people, friend].forEach(({item, profile}) => {
    expect(item.ownerID).toMatch(/^whats-new-sample-/);
    expect(item.session.photos).toBeUndefined();
    expect(profile?.photo_url).toMatch(/^data:image\/svg\+xml;base64,/);
  });
  expect(
    screen
      .getAllByTestId('face', HIDDEN)
      .every(face => String(face.props.source).startsWith('data:')),
  ).toBe(true);
  expect(fetchSessionPhotoUrls).not.toHaveBeenCalled();
  writes.forEach(write => {
    expect(write).not.toHaveBeenCalled();
    write.mockRestore();
  });
});
