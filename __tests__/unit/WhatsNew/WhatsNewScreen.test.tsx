/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The screen of a big release (docs/whats-new.md, 8.1 and 8.2): when its picture
 * is shown and when it's dropped, the fade while there's more below, and what it
 * says. Nothing is laid out in a test, so each one says how high things came out.
 * The lines have their own tests, and so does what's in the picture.
 */
import {fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import {StyleSheet} from 'react-native';
import type {StyleProp, ViewStyle} from 'react-native';
import WhatsNewScreen from '@components/WhatsNew/WhatsNewScreen';
import type {ReleaseNotes} from '@libs/WhatsNew';
import type {ThemeStyles} from '@styles/index';
import type {ThemeColors} from '@styles/theme/types';
import CONST from '@src/CONST';
import type Locale from '@src/types/onyx/Locale';

const mockLocale: {current: Locale} = {current: 'en'};
const mockFlagsOff = new Set<string>();
const mockInsets = {top: 0, bottom: 0, left: 0, right: 0};

jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useStyleUtils', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useTheme', () => ({__esModule: true, default: jest.fn()}));
jest.mock('@hooks/useSafeAreaInsets', () => ({
  __esModule: true,
  default: () => mockInsets,
}));
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({windowHeight: 667, windowWidth: 375}),
}));
jest.mock('@hooks/useFeatureFlagResolver', () => ({
  __esModule: true,
  default: () => (flag: string) => !mockFlagsOff.has(flag),
}));
// The screen's own words in both languages are part of this.
jest.mock('@hooks/useLocalize', () => {
  type Words = {
    common: {continue: string};
    whatsNew: {newIn: (params: unknown) => string};
  };
  const words = {
    en: jest.requireActual<{default: Words}>('@src/languages/en').default,
    cs_cz: jest.requireActual<{default: Words}>('@src/languages/cs_cz').default,
  };
  return {
    __esModule: true,
    default: () => ({
      translate: (key: string, params?: unknown) => {
        const {common, whatsNew} = words[mockLocale.current];
        return key === 'common.continue'
          ? common.continue
          : whatsNew.newIn(params);
      },
      preferredLocale: mockLocale.current,
    }),
  };
});
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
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
jest.mock('react-native-linear-gradient', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/WhatsNew/pictures', () => ({
  __esModule: true,
  default: {joinedNight: () => null},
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

const notes: ReleaseNotes = {
  version: '1.0.8',
  date: '2027-01-15',
  opens: true,
  headline: {en: 'Something big is here.', cs: 'Je tu něco velkého.'},
  items: [
    {icon: 'beer', text: {en: 'One', cs: 'Jedna'}},
    {icon: 'star', flag: 'NEW_STATISTICS', text: {en: 'Two', cs: 'Dva'}},
    {icon: 'users', text: {en: 'Three', cs: 'Tři'}},
    {icon: 'wine', text: {en: 'Four', cs: 'Čtyři'}},
  ],
};
const withPicture: ReleaseNotes = {...notes, picture: 'joinedNight'};

type Sizes = {
  /** Above the button */
  room: number;
  heading: number;
  firstLines: number;
  /** The heading and every line */
  text: number;
};

// What 1.0.6 comes to in Czech on a phone of 375 by 667.
const SMALL_PHONE: Sizes = {
  room: 559,
  heading: 148,
  firstLines: 148,
  text: 594,
};
/** As much room as the picture, the heading, three lines and the fade need. */
const ENOUGH = 238 + 148 + 148 + 40;

const layOutPart = (testID: string, height: number, width = 375) =>
  fireEvent(screen.getByTestId(testID), 'layout', {
    nativeEvent: {layout: {x: 0, y: 0, width, height}},
  });

function layOut({room, heading, firstLines, text}: Sizes) {
  layOutPart('whats-new-scroll', room);
  layOutPart('whats-new-heading', heading);
  layOutPart('release-notes-first-lines', firstLines);
  layOutPart('whats-new-text', text);
}

const scrollView = () => screen.getByTestId('whats-new-scroll');
const setContentHeight = (height: number) =>
  fireEvent(scrollView(), 'contentSizeChange', 375, height);
const scrollTo = (y: number) =>
  fireEvent.scroll(scrollView(), {nativeEvent: {contentOffset: {x: 0, y}}});

const picture = () =>
  screen.queryByTestId('whats-new-picture', {includeHiddenElements: true});
const fade = () => screen.queryByTestId('whats-new-fade');
const fadeOpacity = () =>
  StyleSheet.flatten(fade()?.props.style as StyleProp<ViewStyle>).opacity;
const isCentred = () =>
  StyleSheet.flatten(
    scrollView().props.contentContainerStyle as StyleProp<ViewStyle>,
  ).justifyContent === 'center';

const onClose = jest.fn();
const renderScreen = (shown: ReleaseNotes) =>
  render(<WhatsNewScreen notes={shown} onClose={onClose} />);

beforeEach(() => {
  jest.clearAllMocks();
  mockLocale.current = CONST.LOCALES.EN;
  mockFlagsOff.clear();
  mockInsets.top = 0;
  mockInsets.bottom = 0;
  mockOf('@hooks/useTheme').mockReturnValue(theme);
  mockOf('@hooks/useThemeStyles').mockReturnValue(styles);
  mockOf('@hooks/useStyleUtils').mockReturnValue(
    createStyleUtils(theme, styles),
  );
});

describe('the picture', () => {
  it('is shown where the headline and three lines are clear of the fade', () => {
    renderScreen(withPicture);
    layOut({...SMALL_PHONE, room: ENOUGH});

    expect(picture()).toBeOnTheScreen();
    expect(isCentred()).toBe(false);
  });

  it('is dropped where they are a point short of that', () => {
    renderScreen(withPicture);
    layOut({...SMALL_PHONE, room: ENOUGH - 1});

    expect(picture()).toBeNull();
  });

  it('is dropped for the Czech 1.0.6 notes on a small phone', () => {
    renderScreen(withPicture);
    layOut(SMALL_PHONE);

    expect(picture()).toBeNull();
  });

  it('is dropped on a large phone with large system text', () => {
    renderScreen(withPicture);
    layOut({room: 691, heading: 260, firstLines: 290, text: 1100});

    expect(picture()).toBeNull();
  });

  it('needs no room for the fade where everything fits', () => {
    renderScreen(withPicture);
    layOut({room: 238 + 304, heading: 148, firstLines: 148, text: 304});

    expect(picture()).toBeOnTheScreen();
  });

  it('is never seen before it is known whether it stays', () => {
    renderScreen(withPicture);
    expect(scrollView()).toHaveStyle({opacity: 0});

    layOutPart('whats-new-scroll', SMALL_PHONE.room);
    layOutPart('whats-new-heading', SMALL_PHONE.heading);
    layOutPart('release-notes-first-lines', SMALL_PHONE.firstLines);
    expect(scrollView()).toHaveStyle({opacity: 0});

    layOutPart('whats-new-text', SMALL_PHONE.text);
    expect(scrollView()).not.toHaveStyle({opacity: 0});
    expect(picture()).toBeNull();
  });

  it('is measured again when the room changes', () => {
    renderScreen(withPicture);
    layOut(SMALL_PHONE);
    layOutPart('whats-new-scroll', ENOUGH);

    expect(picture()).toBeOnTheScreen();
  });

  it('stays as it is where a scrollbar takes up room', () => {
    renderScreen(withPicture);
    // A browser window 650 high with 1.0.6 in English. The scrollbar is there
    // when the picture is, and a headline beside it takes a line more.
    const room = {width: 480, height: 562};
    const scrollbar = 15;
    const seen: boolean[] = [];
    for (let pass = 0; pass < 8; pass++) {
      const isShown = !!picture();
      seen.push(isShown);
      const {width = room.width - (isShown ? scrollbar : 0)} =
        StyleSheet.flatten(
          scrollView().props.contentContainerStyle as StyleProp<ViewStyle>,
        ) as {width?: number};
      const isNarrow = width < room.width;
      layOutPart('whats-new-scroll', room.height, room.width);
      layOutPart('whats-new-heading', isNarrow ? 148 : 120, width);
      layOutPart('release-notes-first-lines', isNarrow ? 148 : 128, width);
      layOutPart('whats-new-text', isNarrow ? 554 : 506, width);
    }

    // The first passes find out how wide the room is.
    expect(seen.slice(2)).toEqual([true, true, true, true, true, true]);
    expect(scrollView()).toHaveProp('showsVerticalScrollIndicator', false);
  });

  it('is hidden from a screen reader', () => {
    renderScreen(withPicture);
    layOut({...SMALL_PHONE, room: ENOUGH});

    expect(screen.queryByTestId('whats-new-picture')).toBeNull();
  });
});

describe('without a picture', () => {
  it('is there at once, in the middle of the room', () => {
    renderScreen(notes);

    expect(scrollView()).not.toHaveStyle({opacity: 0});
    expect(picture()).toBeNull();
    expect(isCentred()).toBe(true);
    expect(scrollView().props.contentContainerStyle).toContainEqual({
      flexGrow: 1,
    });
  });
});

describe('the fade', () => {
  it('is there while there is more below, and lets a touch through', () => {
    renderScreen(notes);
    layOut(SMALL_PHONE);
    setContentHeight(SMALL_PHONE.text);

    expect(fade()).toHaveStyle({
      height: 40,
      opacity: 1,
      pointerEvents: 'none',
    });
  });

  it('stays whole while a line is cut, and is gone at the end', () => {
    renderScreen(notes);
    layOut(SMALL_PHONE);
    setContentHeight(SMALL_PHONE.text);
    const end = SMALL_PHONE.text - SMALL_PHONE.room;

    scrollTo(end - 8);
    expect(fadeOpacity()).toBe(1);

    scrollTo(end - 4);
    expect(fadeOpacity()).toBe(0.5);

    // Where a screen rounds, the end is a fraction of a point short.
    scrollTo(end - 0.4);
    expect(fade()).toBeNull();

    scrollTo(0);
    expect(fadeOpacity()).toBe(1);
  });

  it('is not there when everything fits', () => {
    renderScreen(notes);
    layOut({...SMALL_PHONE, room: 700});
    setContentHeight(700);

    expect(fade()).toBeNull();
  });
});

describe('what it says', () => {
  const texts = () =>
    screen.getAllByText(/./).map(text => String(text.props.children));

  it('is in English', () => {
    renderScreen(notes);

    expect(texts()).toEqual([
      'New in 1.0.8',
      'Something big is here.',
      'One',
      'Two',
      'Three',
      'Four',
      'Continue',
    ]);
  });

  it('is in Czech', () => {
    mockLocale.current = CONST.LOCALES.CS_CZ;
    renderScreen(notes);

    expect(texts()).toEqual([
      'Novinky ve verzi 1.0.8',
      'Je tu něco velkého.',
      'Jedna',
      'Dva',
      'Tři',
      'Čtyři',
      'Pokračovat',
    ]);
  });

  it('leaves out a line whose feature is off', () => {
    mockFlagsOff.add('NEW_STATISTICS');
    renderScreen(notes);

    expect(screen.queryByText('Two')).toBeNull();
    expect(screen.getByText('Four')).toBeOnTheScreen();
  });

  it('has the headline as the heading', () => {
    renderScreen(notes);

    expect(screen.getByRole('heading')).toHaveTextContent(
      'Something big is here.',
    );
  });
});

describe('the edges', () => {
  const bottomSpace = () =>
    StyleSheet.flatten(
      screen.getByTestId('whats-new-footer').props
        .style as StyleProp<ViewStyle>,
    ).paddingBottom;

  it('closes on Continue', () => {
    renderScreen(notes);
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.press(screen.getByTestId('whats-new-continue'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps the top safe area empty', () => {
    mockInsets.top = 59;
    renderScreen(notes);

    expect(screen.getByTestId('whats-new')).toHaveStyle({
      paddingTop: 59,
      backgroundColor: theme.appBG,
    });
  });

  it('keeps the bottom safe area under the button, or 20', () => {
    renderScreen(notes);
    expect(bottomSpace()).toBe(20);

    mockInsets.bottom = 34;
    screen.rerender(<WhatsNewScreen notes={notes} onClose={onClose} />);
    expect(bottomSpace()).toBe(34);
  });
});
