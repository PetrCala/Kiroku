/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The screen of a big release as a page over the app (docs/whats-new.md, 3.1 to
 * 3.5): who gets the touches while it slides, what closes it and from when, and
 * what a screen reader finds. When it opens has its own tests.
 */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import type {StyleProp, ViewStyle} from 'react-native';
import {AccessibilityInfo, BackHandler, StyleSheet} from 'react-native';
import WhatsNewHost from '@components/WhatsNew/WhatsNewHost';
import getPlatform from '@libs/getPlatform';
import * as RecapOpening from '@libs/RecapOpening';
import type {ReleaseNotes} from '@libs/WhatsNew';
import * as WhatsNewOpening from '@libs/WhatsNew/opening';
import type {ThemeStyles} from '@styles/index';
import type {ThemeColors} from '@styles/theme/types';
import * as PreferencesActions from '@userActions/Preferences';
import CONST from '@src/CONST';
import {leaveAppAndComeBack} from '../../utils/appTrips';

/** How each slide ends, in the order they began, and where it goes. */
const mockSlides: Array<{to: number; ms?: number; end: () => void}> = [];
const mockEscape: {current?: () => void} = {};
type TrapProps = {
  active: boolean;
  initialFocus: () => unknown;
  children: React.ReactNode;
};
const mockTrap: {current?: TrapProps} = {};
type ViewRef = {current: {props: {testID: string}} | null};
/** What the web has put out of reach. */
const mockInert = new Map<ViewRef, boolean>();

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
    to: number,
    config: {duration?: number},
    onEnd?: (isFinished: boolean) => void,
  ) => {
    mockSlides.push({to, ms: config.duration, end: () => onEnd?.(true)});
    return to;
  },
}));
jest.mock('@hooks/useKeyboardShortcut', () => ({
  __esModule: true,
  default: (
    _shortcut: unknown,
    callback: () => void,
    {isActive}: {isActive: boolean},
  ) => {
    mockEscape.current = isActive ? callback : undefined;
  },
}));
jest.mock('@components/FocusTrap/FocusTrapForModal', () => ({
  __esModule: true,
  default: (props: TrapProps) => {
    mockTrap.current = props;
    return props.children;
  },
}));
// It works on the page's own elements, which a test doesn't have.
jest.mock('@hooks/useInert', () => ({
  __esModule: true,
  default: (ref: ViewRef, isInert: boolean) => {
    mockInert.set(ref, isInert);
  },
}));
// Asked for while the app's modules load, so it needs an answer from the start.
jest.mock('@libs/getPlatform', () => ({
  __esModule: true,
  default: jest.fn(() => 'ios'),
}));
jest.mock('@userActions/Preferences', () => ({
  __esModule: true,
  markWhatsNewSeen: jest.fn(() => Promise.resolve()),
}));
jest.mock('@hooks/useFeatureFlag', () => ({
  __esModule: true,
  default: () => false,
}));
jest.mock('@hooks/useFeatureFlagResolver', () => ({
  __esModule: true,
  default: () => () => true,
}));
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
  default: () => ({top: 0, bottom: 0, left: 0, right: 0}),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (key: string) => key,
    preferredLocale: 'en',
  }),
}));
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/ScrollView', () => {
  const {ScrollView} = jest.requireActual<{
    ScrollView: React.ComponentType;
  }>('react-native');
  return {__esModule: true, default: ScrollView};
});
jest.mock('@components/Button', () => {
  const {Pressable} = jest.requireActual<{
    Pressable: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({onPress, testID}: {onPress: () => void; testID: string}) => (
      <Pressable accessibilityRole="button" onPress={onPress} testID={testID} />
    ),
  };
});
jest.mock('react-native-linear-gradient', () => ({
  __esModule: true,
  default: () => null,
}));
// The phones have no outline, and the tests get their file.
jest.mock('@styles/utils/addOutlineWidth', () => ({
  __esModule: true,
  default: jest.requireActual<{default: unknown}>(
    // eslint-disable-next-line import/extensions -- without it that's the native one
    '@styles/utils/addOutlineWidth/index.ts',
  ).default,
}));
jest.mock('@components/WhatsNew/pictures', () => ({
  __esModule: true,
  default: {},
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
  items: [{icon: 'beer', text: {en: 'One', cs: 'Jedna'}}],
};

const PLATFORMS = [
  CONST.PLATFORM.IOS,
  CONST.PLATFORM.ANDROID,
  CONST.PLATFORM.WEB,
];
// While it slides it's hidden from a screen reader, and so from the queries.
const hidden = {includeHiddenElements: true};
const findPage = () => screen.queryByTestId('whats-new-page', hidden);
const takesTouches = (testID: string) =>
  StyleSheet.flatten(
    screen.getByTestId(testID, hidden).props.style as StyleProp<ViewStyle>,
  ).pointerEvents !== 'none';
const wait = (time: number) => act(() => jest.advanceTimersByTime(time));
/** The slide that's under way gets to its end. */
const finishSlide = () => act(() => mockSlides.splice(0).at(-1)?.end());
const pressContinue = () =>
  fireEvent.press(screen.getByTestId('whats-new-continue', hidden));
const stage = () => WhatsNewOpening.getShown()?.stage;

const renderApp = jest.fn();
function App() {
  renderApp();
  return null;
}
/** It starts to slide in, the way it does by itself. */
const begin = () => {
  render(
    <WhatsNewHost>
      <App />
    </WhatsNewHost>,
  );
  act(() => WhatsNewOpening.open(notes));
  expect(stage()).toBe('coming');
};
const comeUp = () => {
  begin();
  finishSlide();
  expect(stage()).toBe('up');
};

let pressBack: (() => boolean | null | undefined) | undefined;

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  jest.mocked(getPlatform).mockReturnValue(CONST.PLATFORM.IOS);
  mockOf('@hooks/useTheme').mockReturnValue(theme);
  mockOf('@hooks/useThemeStyles').mockReturnValue(styles);
  mockOf('@hooks/useStyleUtils').mockReturnValue(
    createStyleUtils(theme, styles),
  );
  mockSlides.length = 0;
  mockEscape.current = undefined;
  mockInert.clear();
  pressBack = undefined;
  jest
    .spyOn(BackHandler, 'addEventListener')
    .mockImplementation((_type, listener) => {
      pressBack = listener;
      return {
        remove: () => {
          pressBack = undefined;
        },
      };
    });
  act(leaveAppAndComeBack);
  RecapOpening.startCounting();
});

afterEach(() => {
  act(() => WhatsNewOpening.remove());
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('slides over the app in 300 ms, and down again', () => {
  begin();
  expect(mockSlides.at(-1)).toMatchObject({to: 0, ms: 300});
  finishSlide();
  act(() => WhatsNewOpening.close());
  expect(mockSlides.at(-1)?.ms).toBe(300);
  expect(mockSlides.at(-1)?.to).toBeGreaterThan(0);
  finishSlide();
  expect(findPage()).toBeNull();
});

// The plus button is under it, and so is everything else.
it.each(PLATFORMS)(
  'leaves every touch and key to Home on %s until it is all the way up',
  platform => {
    jest.mocked(getPlatform).mockReturnValue(platform);
    begin();
    wait(5000);
    expect(takesTouches('whats-new-page')).toBe(false);
    expect(mockEscape.current).toBeUndefined();
    expect(pressBack).toBeUndefined();
    expect(mockTrap.current?.active).toBe(false);
    expect(PreferencesActions.markWhatsNewSeen).not.toHaveBeenCalled();

    finishSlide();
    expect(takesTouches('whats-new-page')).toBe(true);
    expect(PreferencesActions.markWhatsNewSeen).toHaveBeenCalledTimes(1);
    expect(PreferencesActions.markWhatsNewSeen).toHaveBeenCalledWith('1.0.8');
  },
);

it('takes nothing on Continue for 400 ms, by a tap or a key', () => {
  comeUp();
  wait(399);
  expect(takesTouches('whats-new-footer')).toBe(false);
  // A key gets there without a tap.
  pressContinue();
  expect(stage()).toBe('up');

  wait(1);
  expect(takesTouches('whats-new-footer')).toBe(true);
  pressContinue();
  expect(stage()).toBe('leaving');
});

it('rests again the next time it opens', () => {
  comeUp();
  wait(400);
  act(() => WhatsNewOpening.openForTest(notes));
  finishSlide();
  expect(takesTouches('whats-new-footer')).toBe(false);
});

it.each<[string, () => void]>([
  [
    'Continue',
    () => {
      wait(400);
      pressContinue();
    },
  ],
  ['Escape', () => act(() => mockEscape.current?.())],
  [
    "Android's back button",
    () =>
      act(() => {
        // Or the app would be left.
        expect(pressBack?.()).toBe(true);
      }),
  ],
])(
  'closes with %s: it slides away, and Home has the touches',
  (_name, close) => {
    jest.mocked(getPlatform).mockReturnValue(CONST.PLATFORM.ANDROID);
    comeUp();
    close();
    expect(stage()).toBe('leaving');
    expect(takesTouches('whats-new-page')).toBe(false);
    expect(pressBack).toBeUndefined();
    expect(mockEscape.current).toBeUndefined();
    finishSlide();
    expect(findPage()).toBeNull();
    expect(PreferencesActions.markWhatsNewSeen).toHaveBeenCalledTimes(1);
  },
);

it('closes with nothing else', () => {
  comeUp();
  wait(400);
  ['whats-new-page', 'whats-new', 'whats-new-scroll'].forEach(testID =>
    fireEvent.press(screen.getByTestId(testID)),
  );
  WhatsNewOpening.noticeTouch();
  act(() => RecapOpening.endChance('touch'));
  expect(stage()).toBe('up');
});

it('is out of the way at once for a touch while it slides away', () => {
  comeUp();
  act(() => WhatsNewOpening.close());
  act(() => WhatsNewOpening.noticeTouch());
  expect(findPage()).toBeNull();
});

it('is all that a screen reader finds while it is up', () => {
  const readBelow = () =>
    (
      screen.getByTestId('whats-new-below', hidden).props as {
        importantForAccessibility: string;
      }
    ).importantForAccessibility;
  /** What Tab can't get into on the web. */
  const inert = () =>
    [...mockInert]
      .filter(([, isInert]) => isInert)
      .map(([ref]) => ref.current?.props.testID);
  begin();
  expect(readBelow()).toBe('auto');
  expect(inert()).toEqual(['whats-new-page']);
  expect(findPage()).toHaveProp('aria-hidden', true);
  expect(findPage()).toHaveProp('accessibilityViewIsModal', false);

  finishSlide();
  expect(readBelow()).toBe('no-hide-descendants');
  expect(findPage()).toHaveProp('aria-hidden', false);
  expect(findPage()).toHaveProp('accessibilityViewIsModal', true);
  expect(findPage()).toHaveProp('role', 'dialog');
  expect(findPage()).toHaveProp('aria-modal', true);
  expect(mockTrap.current?.active).toBe(true);
  expect(inert()).toEqual(['whats-new-below']);

  act(() => WhatsNewOpening.close());
  expect(readBelow()).toBe('auto');
  expect(inert()).toEqual(['whats-new-page']);
  // The app under it had nothing to do with any of that.
  expect(renderApp).toHaveBeenCalledTimes(1);
});

describe('a screen reader starts at the headline', () => {
  const headline = () => screen.getByTestId('whats-new-headline');

  it.each([CONST.PLATFORM.IOS, CONST.PLATFORM.ANDROID])(
    'on %s, as it is up and not before',
    platform => {
      jest.mocked(getPlatform).mockReturnValue(platform);
      const focus = jest
        .spyOn(AccessibilityInfo, 'sendAccessibilityEvent')
        .mockImplementation(() => {});
      begin();
      expect(focus).not.toHaveBeenCalled();
      finishSlide();
      expect(focus).toHaveBeenCalledTimes(1);
      const [target, event] = focus.mock.calls[0] as unknown as [
        {props: {testID: string}},
        string,
      ];
      expect(event).toBe('focus');
      expect(target.props.testID).toBe('whats-new-headline');
    },
  );

  it('on the web, where the focus goes there and Tab does not', () => {
    jest.mocked(getPlatform).mockReturnValue(CONST.PLATFORM.WEB);
    comeUp();
    const target = mockTrap.current?.initialFocus() as {
      props: {testID: string};
    };
    expect(target.props.testID).toBe('whats-new-headline');
    expect(headline()).toHaveProp('tabIndex', -1);
    // Nobody gets to see that: no ring of the browser's around it.
    expect(headline()).toHaveStyle({outlineWidth: 0, outlineStyle: 'none'});
  });
});

it('goes with the account, and is not there for the next one', () => {
  comeUp();
  screen.unmount();
  expect(WhatsNewOpening.getShown()).toBeUndefined();
});
