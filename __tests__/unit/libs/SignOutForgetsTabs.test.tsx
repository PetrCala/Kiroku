/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys are dictated by the mocked modules */

/**
 * Signing out and back in has to open Home, whichever tab was selected. The
 * signed-out screens reuse the tabs' route name, so React Navigation hands them
 * the route with the tabs' state, and the next sign-in would get it back.
 *
 * Runs the real container, `PublicScreens` and `Navigation.forgetTabs`. The
 * signed-in screens are reduced to the tabs.
 */
import {createBottomTabNavigator} from '@react-navigation/bottom-tabs';
import type * as ReactNavigation from '@react-navigation/native';
import {NavigationContainer, TabActions} from '@react-navigation/native';
import {createStackNavigator} from '@react-navigation/stack';
import {act, render} from '@testing-library/react-native';
import React from 'react';
import PublicScreens from '@libs/Navigation/AppNavigator/PublicScreens';
import Navigation, {navigationRef} from '@libs/Navigation/Navigation';
import NAVIGATORS from '@src/NAVIGATORS';
import SCREENS from '@src/SCREENS';

// `@react-navigation/elements` names an export the installed version lacks.
// Metro and webpack leave it undefined; Bun refuses to link the import.
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual<typeof ReactNavigation>('@react-navigation/native'),
  NavigationProvider: undefined,
}));

// The stack's cards drop their animation listeners when they unmount, which
// needs a subscription the shared mock doesn't return.
jest.mock('react-native/Libraries/EventEmitter/NativeEventEmitter', () => ({
  __esModule: true,
  default: class {
    addListener = () => ({remove: () => {}});
  },
}));

jest.mock('@libs/Log', () => ({
  __esModule: true,
  default: {hmmm: jest.fn(), info: jest.fn(), warn: jest.fn()},
}));

const Stack = createStackNavigator();
const Tab = createBottomTabNavigator();

function EmptyScreen() {
  return null;
}

function TestTabs() {
  return (
    <Tab.Navigator screenOptions={{headerShown: false}}>
      <Tab.Screen name={SCREENS.HOME} component={EmptyScreen} />
      <Tab.Screen name={SCREENS.SETTINGS.ROOT} component={EmptyScreen} />
    </Tab.Navigator>
  );
}

function TestAuthScreens() {
  return (
    <Stack.Navigator screenOptions={{headerShown: false}}>
      <Stack.Screen
        name={NAVIGATORS.BOTTOM_TAB_NAVIGATOR}
        component={TestTabs}
      />
    </Stack.Navigator>
  );
}

// The signed-out screens themselves don't matter, only the stack they're in.
jest.mock('@screens/SignUp/InitialScreen', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@screens/SignUp/AuthScreen', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@screens/SignUp/ForgotPasswordScreen', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@screens/Social/AddFriendScreen', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@screens/Groups/JoinGroupScreen', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@screens/SharedSession/JoinSharedSessionScreen', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Modals/ForceUpdateModal', () => ({
  __esModule: true,
  default: () => null,
}));

function app(authenticated: boolean) {
  return (
    <NavigationContainer ref={navigationRef}>
      {authenticated ? <TestAuthScreens /> : <PublicScreens />}
    </NavigationContainer>
  );
}

function settle() {
  act(() => {
    jest.runAllTimers();
  });
}

const currentScreen = () => navigationRef.getCurrentRoute()?.name;

it('opens Home after signing out from another tab and back in', () => {
  jest.useFakeTimers();
  const view = render(app(true));
  settle();
  act(() => {
    navigationRef.dispatch(TabActions.jumpTo(SCREENS.SETTINGS.ROOT));
  });
  settle();
  expect(currentScreen()).toBe(SCREENS.SETTINGS.ROOT);

  view.rerender(app(false));
  settle();
  act(() => {
    Navigation.forgetTabs();
  });
  settle();
  view.rerender(app(true));
  settle();

  expect(currentScreen()).toBe(SCREENS.HOME);
});

it('does nothing when no navigator is up', () => {
  expect(() => Navigation.forgetTabs()).not.toThrow();
});
