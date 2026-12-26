/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys are dictated by the mocked modules */

/**
 * What a tap on a tab does to the screen behind it: the app's own tab bar in a
 * real tab navigator, with a stack around it for what opens over the tabs.
 */
import {createBottomTabNavigator} from '@react-navigation/bottom-tabs';
import type {BottomTabBarProps} from '@react-navigation/bottom-tabs';
import type * as ReactNavigation from '@react-navigation/native';
import {
  createNavigationContainerRef,
  NavigationContainer,
} from '@react-navigation/native';
import {createStackNavigator} from '@react-navigation/stack';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React, {useEffect, useRef} from 'react';
import {useReducedMotion} from 'react-native-reanimated';
import BottomTabBar from '@navigation/AppNavigator/createCustomBottomTabNavigator/BottomTabBar';
import useScrollToTopOnTabPress from '@hooks/useScrollToTopOnTabPress';
import SCREENS from '@src/SCREENS';

// See the same two mocks in `NavigationFlows.test`.
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual<typeof ReactNavigation>('@react-navigation/native'),
  NavigationProvider: undefined,
}));
jest.mock('react-native/Libraries/EventEmitter/NativeEventEmitter', () => ({
  __esModule: true,
  default: class {
    addListener = () => ({remove: () => {}});
  },
}));

jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@libs/FriendsOpenMetrics', () => ({
  __esModule: true,
  default: {start: jest.fn()},
}));
// The real one pulls in every tab's screen.
jest.mock('@navigation/AppNavigator/Navigators/bottomTabConfig', () => {
  const {default: ACTUAL_SCREENS} = jest.requireActual<{
    default: typeof SCREENS;
  }>('@src/SCREENS');
  return {
    __esModule: true,
    default: [
      {name: ACTUAL_SCREENS.HOME, labelKey: 'home'},
      {name: ACTUAL_SCREENS.SOCIAL.ROOT, labelKey: 'friends'},
    ],
  };
});
jest.mock('@components/BottomTabBarIcon', () => {
  const {Text} = jest.requireActual<{
    Text: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({label, onPress}: {label: string; onPress: () => void}) => (
      <Text onPress={onPress}>{label}</Text>
    ),
  };
});
jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);
jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual<Record<string, unknown>>(
    'react-native-reanimated/mock',
  ),
  useReducedMotion: jest.fn(),
}));

const scrollToOffset = jest.fn();
const scrollTo = jest.fn();
const onStart = jest.fn();
let scrollable: Parameters<typeof useScrollToTopOnTabPress>[0]['current'];
let scrollToTop: () => void;

function HomeTab() {
  const ref = useRef(scrollable);
  const scroll = useScrollToTopOnTabPress(ref, onStart);
  useEffect(() => {
    scrollToTop = scroll;
  }, [scroll]);
  return null;
}
function NoScreen() {
  return null;
}

const Tab = createBottomTabNavigator();
const renderTabBar = (props: BottomTabBarProps) => (
  // eslint-disable-next-line react/jsx-props-no-spreading
  <BottomTabBar {...props} />
);
function Tabs() {
  return (
    <Tab.Navigator screenOptions={{headerShown: false}} tabBar={renderTabBar}>
      <Tab.Screen name={SCREENS.HOME} component={HomeTab} />
      <Tab.Screen name={SCREENS.SOCIAL.ROOT} component={NoScreen} />
    </Tab.Navigator>
  );
}
const Stack = createStackNavigator();
const navigationRef = createNavigationContainerRef<{
  Tabs: undefined;
  Profile: undefined;
}>();

function renderApp() {
  render(
    <NavigationContainer ref={navigationRef}>
      <Stack.Navigator screenOptions={{headerShown: false}}>
        <Stack.Screen name="Tabs" component={Tabs} />
        <Stack.Screen name="Profile" component={NoScreen} />
      </Stack.Navigator>
    </NavigationContainer>,
  );
}

/** Tap a tab and let the frame pass in which the scroll starts. */
async function tap(label: string) {
  // The bar is out of a screen reader's reach while a screen is over it.
  fireEvent.press(screen.getByText(label, {includeHiddenElements: true}));
  await act(async () => {
    await new Promise<void>(resolve => {
      requestAnimationFrame(() => resolve());
    });
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  scrollable = {scrollToOffset};
  jest.mocked(useReducedMotion).mockReturnValue(false);
});

it('scrolls to the top when the user is on the tab already', async () => {
  renderApp();
  await tap('home');
  expect(scrollToOffset).toHaveBeenCalledTimes(1);
  expect(scrollToOffset).toHaveBeenCalledWith({offset: 0, animated: true});
  expect(onStart).toHaveBeenCalledTimes(1);
});

it('only switches when they come from another tab', async () => {
  renderApp();
  await tap('friends');
  await tap('home');
  expect(scrollToOffset).not.toHaveBeenCalled();

  await tap('home');
  expect(scrollToOffset).toHaveBeenCalledTimes(1);
});

it('leaves it alone under a screen that is open over the tabs', async () => {
  renderApp();
  act(() => navigationRef.navigate('Profile'));
  await tap('home');
  expect(scrollToOffset).not.toHaveBeenCalled();
});

it('jumps with reduced motion', async () => {
  jest.mocked(useReducedMotion).mockReturnValue(true);
  renderApp();
  await tap('home');
  expect(scrollToOffset).toHaveBeenCalledWith({offset: 0, animated: false});
});

it('scrolls a plain scroll view too', async () => {
  scrollable = {scrollTo};
  renderApp();
  await tap('home');
  expect(scrollTo).toHaveBeenCalledWith({y: 0, animated: true});
});

it('does nothing while there is nothing to scroll', async () => {
  scrollable = null;
  renderApp();
  await tap('home');
  expect(onStart).not.toHaveBeenCalled();
});

it('gives a button the same scroll', () => {
  renderApp();
  scrollToTop();
  expect(onStart).toHaveBeenCalledTimes(1);
  expect(scrollToOffset).toHaveBeenCalledWith({offset: 0, animated: true});
});
