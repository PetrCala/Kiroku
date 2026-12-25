/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/** How tall the tab bar is, and what of it is left to the system's own bar. */
import type {BottomTabBarProps} from '@react-navigation/bottom-tabs';
import {render, screen} from '@testing-library/react-native';
import React from 'react';
import {StyleSheet} from 'react-native';
import type {ViewStyle} from 'react-native';
import BottomTabBar from '@navigation/AppNavigator/createCustomBottomTabNavigator/BottomTabBar';

let mockBottomInset: number;
jest.mock('@hooks/useSafeAreaInsets', () => ({
  __esModule: true,
  default: () => ({top: 24, bottom: mockBottomInset, left: 0, right: 0}),
}));
// Tests resolve iOS files, which is the plain one here, the same as on web.
let mockIsAndroid: boolean;
jest.mock('@hooks/useBottomTabBarInset', () => {
  type Hook = {default: () => number};
  const flat = jest.requireActual<Hook>('@hooks/useBottomTabBarInset/index');
  const android = jest.requireActual<Hook>(
    '@hooks/useBottomTabBarInset/index.android',
  );
  return {
    __esModule: true,
    default: () => (mockIsAndroid ? android : flat).default(),
  };
});
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useLocalize', () => {
  const translate = (key: string) => key;
  return {__esModule: true, default: () => ({translate})};
});
jest.mock('@libs/FriendsOpenMetrics', () => ({
  __esModule: true,
  default: {start: jest.fn()},
}));
jest.mock('@components/BottomTabBarIcon', () => ({
  __esModule: true,
  default: () => null,
}));
// The real one pulls in every tab's screen.
jest.mock('@navigation/AppNavigator/Navigators/bottomTabConfig', () => ({
  __esModule: true,
  default: [],
}));

/** The bar's own style, with what's left of its height for the tabs. */
function getBar(isAndroid: boolean, bottomInset: number) {
  mockIsAndroid = isAndroid;
  mockBottomInset = bottomInset;
  const props = {
    state: {index: 0, routes: []},
    navigation: {emit: jest.fn(), navigate: jest.fn()},
  } as unknown as BottomTabBarProps;
  // eslint-disable-next-line react/jsx-props-no-spreading
  render(<BottomTabBar {...props} />);
  const bar = screen.toJSON() as unknown as {props: {style: ViewStyle}};
  const style = StyleSheet.flatten(bar.props.style);
  const height = Number(style.height);
  const paddingBottom = Number(style.paddingBottom);
  return {
    height,
    paddingBottom,
    heightForTabs: height - paddingBottom,
    hasBackground: !!style.backgroundColor,
  };
}

describe('BottomTabBar', () => {
  it.each([
    ['three buttons', 48],
    ['gestures', 24],
  ])(
    'keeps the tabs above the system bar on Android with %s',
    (_name, inset) => {
      // One box, so its background carries on below the tabs.
      expect(getBar(true, inset)).toEqual({
        height: 72 + inset,
        paddingBottom: inset,
        heightForTabs: 72,
        hasBackground: true,
      });
    },
  );

  it('is flat on Android where the app ends above the system bar', () => {
    expect(getBar(true, 0)).toMatchObject({height: 72, paddingBottom: 0});
  });

  it('stays flat on iOS and web, over the home indicator', () => {
    expect(getBar(false, 34)).toMatchObject({height: 72, paddingBottom: 0});
  });
});
