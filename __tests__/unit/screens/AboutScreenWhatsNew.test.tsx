/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) and flag names are dictated by their modules */

/**
 * "What's new" in Settings > About (docs/whats-new.md, 7 and 8.3): the first
 * row, there only while its flag is on, and it opens the page.
 */
import {render} from '@testing-library/react-native';
import React from 'react';
import type {GestureResponderEvent} from 'react-native';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import type {MenuItemProps} from '@components/MenuItem';
import AboutScreen from '@screens/Settings/AboutScreen';
import ROUTES from '@src/ROUTES';

const mockFlags: Record<string, boolean> = {};
jest.mock('@hooks/useFeatureFlag', () => ({
  __esModule: true,
  default: (flag: string) => !!mockFlags[flag],
}));
jest.mock('@hooks/useIsPlusPlanOn', () => ({
  __esModule: true,
  default: () => false,
}));
jest.mock('@libs/SupporterUtils', () => ({
  __esModule: true,
  default: {isSupporterTierVisible: () => false},
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useResponsiveLayout', () => ({
  __esModule: true,
  default: () => ({shouldUseNarrowLayout: true}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
jest.mock('react-native-device-info', () => ({
  __esModule: true,
  default: {getBundleId: () => 'org.reactjs.native.example.alcohol-tracker'},
}));

const mockNavigate = jest.fn();
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {
    navigate: (route: string): unknown => mockNavigate(route),
    goBack: jest.fn(),
  },
}));

type PassThroughProps = {children?: React.ReactNode};
jest.mock('@components/ScreenWrapper', () => ({
  __esModule: true,
  default: ({children}: PassThroughProps) => children,
}));
jest.mock('@components/HeaderWithBackButton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/ScrollView', () => ({
  __esModule: true,
  default: ({children}: PassThroughProps) => children,
}));
jest.mock('@components/Section', () => ({
  __esModule: true,
  default: ({children}: PassThroughProps) => children,
}));

const mockMenu: {items: MenuItemProps[]} = {items: []};
jest.mock('@components/MenuItemList', () => ({
  __esModule: true,
  default: ({menuItems}: {menuItems: MenuItemProps[]}) => {
    mockMenu.items = menuItems;
    return null;
  },
}));

const TITLE = 'whatsNew.title';
const titles = () => mockMenu.items.map(({title}) => title);

beforeEach(() => {
  mockFlags.WHATS_NEW = true;
  mockMenu.items = [];
  mockNavigate.mockClear();
});

it('is the first row, with a star and the arrow of a row to a screen', () => {
  render(<AboutScreen />);

  const [row] = mockMenu.items;
  expect(row.title).toBe(TITLE);
  expect(row.icon).toBe(KirokuIcons.Star);
  expect(row.shouldShowRightIcon).toBe(true);
  // Without one of its own, MenuItem draws the arrow.
  expect(row.iconRight).toBeUndefined();
  expect(titles()).toHaveLength(5);
});

it('opens the page', () => {
  render(<AboutScreen />);
  mockMenu.items.at(0)?.onPress?.({} as GestureResponderEvent);

  expect(mockNavigate).toHaveBeenCalledWith(ROUTES.SETTINGS_WHATS_NEW);
});

it('is not there while the flag is off', () => {
  mockFlags.WHATS_NEW = false;
  render(<AboutScreen />);

  expect(titles()).toEqual([
    'settingsScreen.aboutScreen.viewTheCode',
    'settingsScreen.aboutScreen.joinDiscord',
    'common.termsOfService',
    'common.privacyPolicy',
  ]);
});
