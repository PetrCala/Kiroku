/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Our own ads for Kiroku Plus on Home, in the feed and over Home (docs/premium.md,
 * 4): they're there only when one is due, they can be closed at once, their
 * button leads to the plan, a screen reader hears whose ad it is, and no number
 * on them looks like somebody's units.
 */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import type {StyleProp, ViewStyle} from 'react-native';
import {BackHandler, StyleSheet} from 'react-native';
import {State} from 'react-native-gesture-handler';
import type {PanGesture} from 'react-native-gesture-handler';
import {
  fireGestureHandler,
  getByGestureTestId,
} from 'react-native-gesture-handler/jest-utils';
import type {LocaleContextProps} from '@components/LocaleContextProvider';
import PlusFeedCard from '@components/PlusAds/PlusFeedCard';
import PlusFullScreenHost from '@components/PlusAds/PlusFullScreenHost';
import PlusHomeCard from '@components/PlusAds/PlusHomeCard';
import getPlusLimitTexts from '@components/PlusLimitSheet/getPlusLimitTexts';
import type {PlusSheetFeature} from '@components/PlusLimitSheet/getPlusLimitTexts';
import type {Nudge} from '@hooks/useNudge';
import getPlatform from '@libs/getPlatform';
import Navigation from '@libs/Navigation/Navigation';
import * as HomeLook from '@libs/Plus/homeLook';
import {PLUS_ADS} from '@libs/Plus/plan';
import type {PlusAdId} from '@libs/Plus/plan';
import type {ThemeStyles} from '@styles/index';
import type {ThemeColors} from '@styles/theme/types';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import type {GroupScreenMocks} from '../utils/groupScreenMocks';
import {buildPlus} from '../utils/plusFixtures';
import translateEn from '../utils/translateEn';

let mockNudge: Nudge | null = null;
const mockNudgeListeners = new Set<() => void>();
const mockUseNudge = jest.fn();
const mockPlus = buildPlus();
const mockPlanOn = {current: true};
/** How each slide ends, in the order they began. */
const mockSlides: Array<() => void> = [];
const mockEscape: {current?: () => void} = {};

// The page follows a finger on the UI thread, which a test doesn't have.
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
jest.mock('@hooks/useIsPlusPlanOn', () => ({
  __esModule: true,
  default: () => mockPlanOn.current,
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
// Asked for while the app's modules load, so it needs an answer from the start.
jest.mock('@libs/getPlatform', () => ({
  __esModule: true,
  default: jest.fn(() => 'ios'),
}));
// It tells whoever goes by it, like the real one.
jest.mock('@hooks/useNudge', () => {
  const {useSyncExternalStore} = jest.requireActual<typeof React>('react');
  const subscribe = (listener: () => void) => {
    mockNudgeListeners.add(listener);
    return () => mockNudgeListeners.delete(listener);
  };
  function useMockedNudge(surface: string) {
    mockUseNudge(surface);
    return useSyncExternalStore(subscribe, () => mockNudge);
  }
  return {__esModule: true, default: useMockedNudge};
});
jest.mock('@hooks/usePlus', () => ({
  __esModule: true,
  default: () => mockPlus,
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn()},
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useTheme', () => ({__esModule: true, default: jest.fn()}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: jest.requireActual<{default: unknown}>('../utils/translateEn')
      .default,
  }),
}));
jest.mock('@hooks/useSafeAreaInsets', () => ({
  __esModule: true,
  default: () => ({top: 0, bottom: 0, left: 0, right: 0}),
}));
jest.mock('@components/CustomStatusBarAndBackground', () => {
  const {View} = jest.requireActual<{View: React.ElementType}>('react-native');
  return {__esModule: true, default: () => <View testID="status-bar" />};
});
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/Icon/KirokuIcons', () => ({}));
jest.mock('@components/PlusAds/PlusAdPicture', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Plus/PlusCoin', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Pressable', () => {
  const {Pressable} = jest.requireActual<{Pressable: unknown}>('react-native');
  return {
    __esModule: true,
    PressableWithFeedback: Pressable,
    PressableWithoutFeedback: Pressable,
  };
});
jest.mock(
  '@components/Button',
  () =>
    jest.requireActual<GroupScreenMocks>('../utils/groupScreenMocks').button,
);

const {default: createStyles} = jest.requireActual<{
  default: (theme: ThemeColors) => ThemeStyles;
}>('@styles/index');
const {default: theme} = jest.requireActual<{default: ThemeColors}>(
  '@styles/theme/themes/dark',
);

const onShown = jest.fn();
const onDismiss = jest.fn();
const onOpen = jest.fn();
const mockedNavigate = jest.mocked(Navigation.navigate);
const AD_IDS = Object.keys(PLUS_ADS) as PlusAdId[];

const setAd = (id: PlusAdId | null) =>
  act(() => {
    const ad = id && {id, feature: PLUS_ADS[id].feature};
    mockNudge = ad && {ad, ads: [ad], onShown, onDismiss, onOpen};
    mockNudgeListeners.forEach(listener => listener());
  });

beforeEach(() => {
  jest.clearAllMocks();
  mockNudge = null;
  HomeLook.enterHome();
  jest
    .requireMock<{default: jest.Mock}>('@hooks/useTheme')
    .default.mockReturnValue(theme);
  jest
    .requireMock<{default: jest.Mock}>('@hooks/useThemeStyles')
    .default.mockReturnValue(createStyles(theme));
});

describe('the card on Home', () => {
  it('is nothing when no ad is due', () => {
    render(<PlusHomeCard />);
    expect(mockUseNudge).toHaveBeenCalledWith('HOME_CARD');
    expect(screen.toJSON()).toBeNull();
  });

  it.each(AD_IDS)('shows "%s", counts it and can be closed', id => {
    setAd(id);
    render(<PlusHomeCard />);
    expect(onShown).toHaveBeenCalled();
    expect(screen.getByText('Our own ad')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Close. Our own ad'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(mockedNavigate).not.toHaveBeenCalled();
  });

  it('opens the plan, or the palettes it is about', () => {
    setAd('crews');
    render(<PlusHomeCard />);
    fireEvent.press(screen.getByTestId('plus-home-card-open'));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(mockedNavigate).toHaveBeenLastCalledWith(
      ROUTES.SETTINGS_PLUS.getRoute('home_card'),
    );
    setAd('spritz');
    fireEvent.press(screen.getByTestId('plus-home-card-open'));
    expect(mockedNavigate).toHaveBeenLastCalledWith(
      ROUTES.SETTINGS_COLOR_PALETTE,
    );
  });
});

describe('the card in the feed', () => {
  it.each(AD_IDS)('says whose it is before what "%s" says', id => {
    const onClose = jest.fn();
    const open = jest.fn();
    render(<PlusFeedCard id={id} onOpen={open} onClose={onClose} />);
    expect(screen.getByLabelText('Our own ad. Kiroku Plus')).toBeTruthy();

    fireEvent.press(screen.getByTestId('plus-feed-card-open'));
    expect(open).toHaveBeenCalledTimes(1);
    fireEvent.press(screen.getByLabelText('Close. Our own ad'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('the page over Home', () => {
  const PLATFORMS = [
    CONST.PLATFORM.IOS,
    CONST.PLATFORM.ANDROID,
    CONST.PLATFORM.WEB,
  ];
  // While it slides it's hidden from a screen reader, and so from the queries.
  const hidden = {includeHiddenElements: true};
  const findPage = () => screen.queryByTestId('plus-full-screen', hidden);
  const takesTouches = (testID: string) =>
    StyleSheet.flatten(
      screen.getByTestId(testID, hidden).props.style as StyleProp<ViewStyle>,
    ).pointerEvents !== 'none';
  const wait = (time: number) => act(() => jest.advanceTimersByTime(time));
  /** The slide that's under way gets to its end. */
  const finishSlide = () => act(() => mockSlides.splice(0).at(-1)?.());

  const renderApp = jest.fn();
  function App() {
    renderApp();
    return null;
  }
  const openApp = () =>
    render(
      <PlusFullScreenHost>
        <App />
      </PlusFullScreenHost>,
    );
  const comeUp = () => {
    setAd('ad_free');
    openApp();
    finishSlide();
  };

  beforeEach(() => {
    jest.useFakeTimers();
    mockPlanOn.current = true;
    mockSlides.length = 0;
    mockEscape.current = undefined;
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.mocked(getPlatform).mockReturnValue(CONST.PLATFORM.IOS);
  });

  it('is nothing when no ad is due', () => {
    openApp();
    expect(mockUseNudge).toHaveBeenCalledWith('FULL_SCREEN');
    expect(findPage()).toBeNull();
    expect(onShown).not.toHaveBeenCalled();
  });

  it('is not even asked for with the plan off', () => {
    mockPlanOn.current = false;
    setAd('ad_free');
    openApp();
    expect(mockUseNudge).not.toHaveBeenCalled();
    expect(findPage()).toBeNull();
    expect(renderApp).toHaveBeenCalledTimes(1);
  });

  // The start button is under it, and so is everything else.
  it.each(PLATFORMS)(
    'leaves every touch to Home on %s until it is all the way up',
    platform => {
      jest.mocked(getPlatform).mockReturnValue(platform);
      setAd('ad_free');
      openApp();
      wait(5000);
      expect(takesTouches('plus-full-screen')).toBe(false);
      expect(mockEscape.current).toBeUndefined();
      expect(onShown).not.toHaveBeenCalled();

      finishSlide();
      expect(takesTouches('plus-full-screen')).toBe(true);
      expect(onShown).toHaveBeenCalledTimes(1);
    },
  );

  it('takes a tap on its two buttons a moment later, each time it comes', () => {
    comeUp();
    wait(399);
    expect(takesTouches('plus-full-screen-buttons')).toBe(false);
    wait(1);
    expect(takesTouches('plus-full-screen-buttons')).toBe(true);

    setAd(null);
    setAd('palette');
    finishSlide();
    expect(takesTouches('plus-full-screen-buttons')).toBe(false);
  });

  const goBack = () => act(() => mockEscape.current?.());
  const pressButton = (testID: string) => () =>
    fireEvent.press(screen.getByTestId(testID));
  it.each<[string, () => void]>([
    ['the X, right away', pressButton('plus-full-screen-close')],
    [
      '"Not now"',
      () => {
        wait(400);
        pressButton('plus-full-screen-not-now')();
      },
    ],
    ['Escape', goBack],
  ])('closes with %s, and slides away', (_name, close) => {
    comeUp();
    close();
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(mockedNavigate).not.toHaveBeenCalled();
    setAd(null);
    // Nothing waits for it any more.
    expect(takesTouches('plus-full-screen')).toBe(false);
    finishSlide();
    expect(findPage()).toBeNull();
  });

  it("closes with Android's back button, which is Home's until it is up", () => {
    jest.mocked(getPlatform).mockReturnValue(CONST.PLATFORM.ANDROID);
    const remove = jest.fn();
    const listen = jest
      .spyOn(BackHandler, 'addEventListener')
      .mockReturnValue({remove});
    setAd('ad_free');
    openApp();
    expect(listen).not.toHaveBeenCalled();
    finishSlide();
    let isHandled: boolean | null | undefined;
    act(() => {
      isHandled = listen.mock.lastCall?.[1]();
    });
    expect(isHandled).toBe(true);
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledTimes(listen.mock.calls.length);
    listen.mockRestore();
  });

  /** The finger drags it down and lets go. It flies on until its slide ends. */
  const letGoOfDrag = () =>
    act(() => {
      fireGestureHandler<PanGesture>(
        getByGestureTestId('plus-full-screen-drag'),
        [
          {state: State.BEGAN, translationX: 0, translationY: 0},
          {state: State.ACTIVE, translationX: 0, translationY: 40},
          {translationX: 0, translationY: 300, velocityY: 1500},
          {
            state: State.END,
            translationX: 0,
            translationY: 300,
            velocityY: 1500,
          },
        ],
      );
    });
  it.each<[string, Array<() => void>]>([
    ['a drag', [letGoOfDrag]],
    ['a drag, and back before it is off the screen', [letGoOfDrag, goBack]],
    ['back while the finger still drags it', [goBack, letGoOfDrag]],
  ])('is closed once by %s', (_name, steps) => {
    comeUp();
    steps.forEach(step => step());
    act(() => mockSlides.splice(0).forEach(end => end()));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(findPage()).toBeNull();

    // The next one can be closed again.
    setAd(null);
    setAd('palette');
    finishSlide();
    goBack();
    expect(onDismiss).toHaveBeenCalledTimes(2);
  });

  it('is only opened when a drag was about to take it away', () => {
    comeUp();
    wait(400);
    letGoOfDrag();
    fireEvent.press(screen.getByTestId('plus-full-screen-open'));
    act(() => mockSlides.splice(0).forEach(end => end()));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('opens the plan, and slides away over it', () => {
    comeUp();
    wait(400);
    fireEvent.press(screen.getByTestId('plus-full-screen-open'));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(mockedNavigate).toHaveBeenCalledWith(
      ROUTES.SETTINGS_PLUS.getRoute('full_screen'),
    );
    setAd(null);
    act(() => HomeLook.leaveHome());
    expect(takesTouches('plus-full-screen')).toBe(false);
    finishSlide();
    expect(findPage()).toBeNull();
  });

  it('is not there while another screen is in front', () => {
    HomeLook.leaveHome();
    setAd('ad_free');
    openApp();
    expect(findPage()).toBeNull();
    act(() => HomeLook.enterHome());
    expect(findPage()).not.toBeNull();
  });

  it.each<[string, () => void]>([
    ['on its way up', () => undefined],
    ['up', finishSlide],
    [
      'on its way down',
      () => {
        finishSlide();
        fireEvent.press(screen.getByTestId('plus-full-screen-close'));
        onDismiss.mockClear();
      },
    ],
  ])('is gone at once for another screen when it is %s', (_name, begin) => {
    setAd('ad_free');
    openApp();
    begin();
    act(() => HomeLook.leaveHome());
    expect(findPage()).toBeNull();
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it.each<[string, () => void]>([
    ['on its way up', () => undefined],
    ['up', finishSlide],
  ])('is gone at once if it is taken back when it is %s', (_name, begin) => {
    setAd('ad_free');
    openApp();
    begin();
    setAd(null);
    expect(findPage()).toBeNull();
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('is gone at once for a touch on Home while it slides away', () => {
    comeUp();
    fireEvent.press(screen.getByTestId('plus-full-screen-close'));
    setAd(null);
    act(() => HomeLook.touchHome());
    expect(findPage()).toBeNull();
  });

  it('is all that a screen reader finds while it is up', () => {
    const readBelow = () =>
      (
        screen.getByTestId('plus-full-screen-below', hidden).props as {
          importantForAccessibility: string;
        }
      ).importantForAccessibility;
    setAd('ad_free');
    openApp();
    expect(readBelow()).toBe('auto');
    expect(findPage()).toHaveProp('aria-hidden', true);
    expect(findPage()).toHaveProp('accessibilityViewIsModal', false);

    finishSlide();
    expect(readBelow()).toBe('no-hide-descendants');
    expect(findPage()).toHaveProp('aria-hidden', false);
    expect(findPage()).toHaveProp('accessibilityViewIsModal', true);
    expect(findPage()).toHaveProp('role', 'dialog');
    expect(findPage()).toHaveProp('aria-modal', true);

    fireEvent.press(screen.getByTestId('plus-full-screen-close'));
    expect(readBelow()).toBe('auto');
    // The app under it had nothing to do with any of that.
    expect(renderApp).toHaveBeenCalledTimes(1);
  });

  it('has the clock dark on the yellow only while it is up', () => {
    const findBar = () => screen.queryByTestId('status-bar', hidden);
    setAd('ad_free');
    openApp();
    expect(findBar()).toBeNull();
    finishSlide();
    expect(findBar()).not.toBeNull();
    fireEvent.press(screen.getByTestId('plus-full-screen-close'));
    expect(findBar()).toBeNull();
  });
});

describe("the limit's sheet", () => {
  const {plan} = buildPlus();
  const read = (
    feature: PlusSheetFeature,
    limit: number,
    hasOwnPalette = false,
  ) =>
    getPlusLimitTexts(
      feature,
      {limit, plan, hasOwnPalette},
      translateEn as LocaleContextProps['translate'],
    );

  it('names the limit they reached and the one with Plus', () => {
    expect(read('OWN_CREWS', 1)).toEqual({
      title: 'One crew is free. This would be one more.',
      text: "With Kiroku Plus you can start up to 20. Joining somebody else's crew never costs anything.",
    });
    expect(read('OWN_CREWS', 3).title).toMatch(/^3 crews are free/);
    expect(read('OWN_CREWS', 0).title).toBe(
      'Starting a crew is part of Kiroku Plus.',
    );
    expect(read('SESSION_PHOTOS', 7).title).toContain('7 photos');
    expect(read('SESSION_PHOTOS', 7).text).toContain('40');
    expect(read('SHARED_SESSION_PEOPLE', 5).title).toMatch(/^5 people/);
  });

  it('says that a palette they mixed stays theirs, if there is one', () => {
    const keeps = 'The palette you have stays yours.';
    expect(read('CUSTOM_PALETTE', 0).text).not.toContain(keeps);
    expect(read('CUSTOM_PALETTE', 0, true).text).toContain(keeps);
  });
});
