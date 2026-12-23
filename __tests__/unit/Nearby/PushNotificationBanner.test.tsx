/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/** What a push that arrives while the app is open puts on screen. */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import {StyleSheet} from 'react-native';
import type {ViewStyle} from 'react-native';
import PushNotificationBanner from '@components/PushNotifications/PushNotificationBanner';
import type {PushNotificationMessage} from '@libs/Notification/PushNotification/types';
import {readNearbyMatches} from '@userActions/Nearby';
import {openNotification} from '@userActions/PushNotification';

let mockReceive: (message: PushNotificationMessage) => void = () => {};

jest.mock('@libs/Notification/PushNotification', () => ({
  __esModule: true,
  default: {
    onForegroundMessage: (
      callback: (message: PushNotificationMessage) => void,
    ) => {
      mockReceive = callback;
      return () => {};
    },
  },
}));
jest.mock('@userActions/Nearby', () => ({readNearbyMatches: jest.fn()}));
jest.mock('@userActions/PushNotification', () => ({
  openNotification: jest.fn(),
}));

// Its native half isn't here.
jest.mock('react-native-reanimated', () => {
  const {View} = jest.requireActual<{
    View: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {__esModule: true, default: {View}, FadeInUp: {}, FadeOutUp: {}};
});

type Mocks = {default: Record<string, () => unknown>};
// Declared as a function: the mocks run before any `const` here is set.
function mockUi(name: string) {
  return jest.requireActual<Mocks>('../../utils/nearbyMocks').default[name]();
}
// The real ones: how the banner looks is part of what's tested.
jest.mock('@hooks/useThemeStyles', () => {
  const {default: getStyles} = jest.requireActual<{
    default: (theme: unknown) => unknown;
  }>('@styles/index');
  const {default: theme} = jest.requireActual<{default: unknown}>(
    '@styles/theme/themes/light',
  );
  const mockStyles = getStyles(theme);
  return {__esModule: true, default: () => mockStyles};
});
jest.mock('@hooks/useSafeAreaInsets', () => ({
  __esModule: true,
  default: () => ({top: 47, bottom: 34, left: 0, right: 0}),
}));
jest.mock('@components/Text', () => mockUi('text'));
jest.mock('@components/Pressable', () => mockUi('pressable'));

const receive = (message: Partial<PushNotificationMessage>) =>
  act(() => mockReceive(message as PushNotificationMessage));

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  render(<PushNotificationBanner />);
});

afterEach(() => {
  jest.useRealTimers();
});

it('shows a push, opens it on a tap and goes', () => {
  receive({title: 'Eva', body: 'Accepted your friend request'});
  fireEvent.press(screen.getByText('Eva'));
  expect(openNotification).toHaveBeenCalledTimes(1);
  expect(screen.queryByText('Eva')).toBeNull();
});

it('fills the width below the safe area, as it always did', () => {
  receive({title: 'Eva'});
  const banner = screen.toJSON() as {props: {style: ViewStyle}} | null;
  expect(StyleSheet.flatten(banner?.props.style)).toEqual({
    position: 'absolute',
    top: 55,
    left: 12,
    right: 12,
    zIndex: 1000,
  });
});

it('hides itself, and gives a newer push its full time', () => {
  receive({title: 'Eva'});
  act(() => jest.advanceTimersByTime(4000));
  receive({title: 'Tom'});
  act(() => jest.advanceTimersByTime(4000));
  expect(screen.getByText('Tom')).toBeTruthy();
  act(() => jest.advanceTimersByTime(1000));
  expect(screen.queryByText('Tom')).toBeNull();
});

it.each(['friend_nearby', 'friend_nearby_ask'])(
  'leaves %s to the banner that can name the friend, and looks again',
  type => {
    receive({type, title: 'A friend might be nearby'});
    expect(screen.queryByText('A friend might be nearby')).toBeNull();
    expect(readNearbyMatches).toHaveBeenCalledTimes(1);
  },
);
