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
import {StyleSheet} from 'react-native';
import type {LocaleContextProps} from '@components/LocaleContextProvider';
import PlusFeedCard from '@components/PlusAds/PlusFeedCard';
import PlusFullScreenAd from '@components/PlusAds/PlusFullScreenAd';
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

// The page follows a finger on the UI thread, which a test doesn't have.
jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);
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
jest.mock('@components/CustomStatusBarAndBackground', () => ({
  __esModule: true,
  default: () => null,
}));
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
  it('is nothing when no ad is due', () => {
    render(<PlusFullScreenAd />);
    expect(mockUseNudge).toHaveBeenCalledWith('FULL_SCREEN');
    expect(screen.toJSON()).toBeNull();
    expect(onShown).not.toHaveBeenCalled();
  });

  it('can be closed in every way, by the X from its first moment', () => {
    setAd('ad_free');
    render(<PlusFullScreenAd />);
    fireEvent.press(screen.getByTestId('plus-full-screen-close'));
    fireEvent.press(screen.getByTestId('plus-full-screen-not-now'));
    // Android's back button.
    fireEvent(screen.getByTestId('plus-full-screen'), 'requestClose');
    expect(onDismiss).toHaveBeenCalledTimes(3);
    expect(mockedNavigate).not.toHaveBeenCalled();
  });

  it('opens the plan', () => {
    setAd('ad_free');
    render(<PlusFullScreenAd />);
    fireEvent.press(screen.getByTestId('plus-full-screen-open'));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(mockedNavigate).toHaveBeenCalledWith(
      ROUTES.SETTINGS_PLUS.getRoute('full_screen'),
    );
  });

  describe('and its two buttons', () => {
    const areOn = () =>
      StyleSheet.flatten(
        screen.getByTestId('plus-full-screen-buttons').props
          .style as StyleProp<ViewStyle>,
      ).pointerEvents !== 'none';
    const wait = (time: number) => act(() => jest.advanceTimersByTime(time));

    beforeEach(() => {
      jest.useFakeTimers();
      setAd('ad_free');
    });
    afterEach(() => {
      jest.useRealTimers();
      jest.mocked(getPlatform).mockReturnValue(CONST.PLATFORM.IOS);
    });

    // Android says so when the slide begins, which takes another 200 ms.
    it.each([
      [CONST.PLATFORM.IOS, 400],
      [CONST.PLATFORM.WEB, 400],
      [CONST.PLATFORM.ANDROID, 600],
    ])('take no tap at first on %s, for %i ms', (platform, restMs) => {
      jest.mocked(getPlatform).mockReturnValue(platform);
      render(<PlusFullScreenAd />);
      wait(5000);
      expect(areOn()).toBe(false);

      fireEvent(screen.getByTestId('plus-full-screen'), 'show');
      wait(restMs - 1);
      expect(areOn()).toBe(false);
      wait(1);
      expect(areOn()).toBe(true);
    });

    // Until then a touch on Home takes it back, and then nobody has seen it.
    it.each([
      [CONST.PLATFORM.IOS, 0],
      [CONST.PLATFORM.WEB, 0],
      [CONST.PLATFORM.ANDROID, 200],
    ])('come with a page that counts once it is up on %s', (platform, ms) => {
      jest.mocked(getPlatform).mockReturnValue(platform);
      render(<PlusFullScreenAd />);
      wait(5000);
      expect(onShown).not.toHaveBeenCalled();

      fireEvent(screen.getByTestId('plus-full-screen'), 'show');
      wait(Math.max(0, ms - 1));
      expect(onShown).toHaveBeenCalledTimes(ms ? 0 : 1);
      wait(1);
      expect(onShown).toHaveBeenCalledTimes(1);
    });

    it('rest again the next time it comes up', () => {
      render(<PlusFullScreenAd />);
      fireEvent(screen.getByTestId('plus-full-screen'), 'show');
      wait(400);
      setAd(null);
      setAd('palette');
      wait(5000);
      expect(areOn()).toBe(false);
    });
  });

  it('is down, and counts for nothing, while another screen is in front', () => {
    HomeLook.leaveHome();
    setAd('ad_free');
    render(<PlusFullScreenAd />);
    expect(screen.queryByTestId('plus-full-screen-close')).toBeNull();
    expect(onShown).not.toHaveBeenCalled();

    act(() => HomeLook.enterHome());
    expect(screen.getByTestId('plus-full-screen-close')).toBeTruthy();
    act(() => HomeLook.leaveHome());
    expect(screen.queryByTestId('plus-full-screen-close')).toBeNull();
  });

  describe('when it is taken back on its way up', () => {
    const findModal = () => screen.queryByTestId('plus-full-screen');
    const comeAndGo = () => {
      setAd('ad_free');
      render(<PlusFullScreenAd />);
      setAd(null);
    };

    afterEach(() => {
      jest.mocked(getPlatform).mockReturnValue(CONST.PLATFORM.IOS);
    });

    it.each([CONST.PLATFORM.WEB, CONST.PLATFORM.ANDROID])(
      'is gone at once on %s, without a slide',
      platform => {
        jest.mocked(getPlatform).mockReturnValue(platform);
        comeAndGo();
        expect(screen.toJSON()).toBeNull();
        expect(onDismiss).not.toHaveBeenCalled();

        setAd('palette');
        expect(findModal()).toHaveProp('animationType', 'slide');
        expect(screen.getByTestId('plus-full-screen-close')).toBeTruthy();
      },
    );

    // A modal that iOS is still putting up can't be taken down.
    it('is empty from then on, on iOS, and gone as soon as it is up', () => {
      comeAndGo();
      expect(screen.queryByTestId('plus-full-screen-page')).toBeNull();
      expect(findModal()).toHaveProp('visible', true);

      fireEvent(screen.getByTestId('plus-full-screen'), 'show');
      expect(screen.queryByTestId('plus-full-screen-page')).toBeNull();
      expect(findModal()?.props.visible ?? false).toBe(false);
      expect(onShown).not.toHaveBeenCalled();
      expect(onDismiss).not.toHaveBeenCalled();

      setAd('palette');
      expect(findModal()).toHaveProp('animationType', 'slide');
      expect(screen.getByTestId('plus-full-screen-close')).toBeTruthy();
    });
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
