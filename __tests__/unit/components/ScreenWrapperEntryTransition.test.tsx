/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * `onEntryTransitionEnd` has to run once for every screen that is entered, also
 * when the navigator never sends `transitionEnd`: the session screens clear the
 * full-screen loading text from it, and without the call that text stays up.
 */
import {NavigationContext} from '@react-navigation/native';
import type {NavigationProp, ParamListBase} from '@react-navigation/native';
import {act, render, screen} from '@testing-library/react-native';
import React from 'react';
import {View} from 'react-native';
import ScreenWrapper from '@components/ScreenWrapper';
import CONST from '@src/CONST';

/** A function declaration, so the hoisted `jest.mock` calls can reach it. */
function mockPassThrough() {
  return {
    __esModule: true,
    default: ({children}: {children?: React.ReactNode}) => children ?? null,
  };
}

jest.mock('@components/CustomDevMenu', () => mockPassThrough());
jest.mock('@components/KeyboardAvoidingView', () => mockPassThrough());
jest.mock('@components/OfflineIndicator', () => mockPassThrough());
jest.mock('@components/TestToolsModal', () => mockPassThrough());
jest.mock('@components/SafeAreaConsumer', () => ({
  __esModule: true,
  default: ({
    children,
  }: {
    children: (insets: Record<string, unknown>) => React.ReactNode;
  }) => children({}),
}));
jest.mock('@hooks/useEnvironment', () => ({
  __esModule: true,
  default: () => ({isDevelopment: false}),
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: false}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({windowHeight: 800}),
}));
jest.mock('@userActions/TestTool', () => ({
  __esModule: true,
  default: jest.fn(),
}));

type NavigationEvent = {data?: {closing: boolean}};
type Listener = (event?: NavigationEvent) => void;

/** A navigation object whose events the test sends itself. */
function createNavigation() {
  const listeners = new Map<string, Set<Listener>>();
  let isFocused = true;

  const emit = (type: string, event?: NavigationEvent) => {
    listeners.get(type)?.forEach(listener => listener(event));
  };

  return {
    isFocused: () => isFocused,
    addListener: (type: string, listener: Listener) => {
      const typeListeners = listeners.get(type) ?? new Set<Listener>();
      typeListeners.add(listener);
      listeners.set(type, typeListeners);
      return () => typeListeners.delete(listener);
    },
    endTransition: (closing: boolean) =>
      act(() => emit('transitionEnd', {data: {closing}})),
    setFocused: (focused: boolean) =>
      act(() => {
        isFocused = focused;
        emit(focused ? 'focus' : 'blur');
      }),
  };
}

function renderScreen(navigation: ReturnType<typeof createNavigation>) {
  const onEntryTransitionEnd = jest.fn();
  const {unmount} = render(
    <NavigationContext.Provider
      value={navigation as unknown as NavigationProp<ParamListBase>}>
      <ScreenWrapper
        testID="screen"
        onEntryTransitionEnd={onEntryTransitionEnd}>
        {({didScreenTransitionEnd}) => (
          <View testID={didScreenTransitionEnd ? 'entered' : 'entering'} />
        )}
      </ScreenWrapper>
    </NavigationContext.Provider>,
  );
  return {onEntryTransitionEnd, unmount};
}

const TIMEOUT = CONST.SCREEN_TRANSITION_END_TIMEOUT;

function wait(ms: number) {
  act(() => {
    jest.advanceTimersByTime(ms);
  });
}

describe('ScreenWrapper entry transition', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('ends on the timeout when transitionEnd never comes', () => {
    const {onEntryTransitionEnd} = renderScreen(createNavigation());

    wait(TIMEOUT - 1);
    expect(onEntryTransitionEnd).not.toHaveBeenCalled();
    expect(screen.getByTestId('entering')).toBeTruthy();

    wait(1);
    expect(onEntryTransitionEnd).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('entered')).toBeTruthy();
  });

  test('ends on transitionEnd, and the timeout does not repeat it', () => {
    const navigation = createNavigation();
    const {onEntryTransitionEnd} = renderScreen(navigation);

    navigation.endTransition(false);
    expect(onEntryTransitionEnd).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('entered')).toBeTruthy();

    wait(TIMEOUT * 2);
    expect(onEntryTransitionEnd).toHaveBeenCalledTimes(1);
  });

  test('a transitionEnd after the timeout does not repeat it', () => {
    const navigation = createNavigation();
    const {onEntryTransitionEnd} = renderScreen(navigation);

    wait(TIMEOUT);
    navigation.endTransition(false);
    expect(onEntryTransitionEnd).toHaveBeenCalledTimes(1);
  });

  test('never ends when the screen unmounts first', () => {
    const navigation = createNavigation();
    const {onEntryTransitionEnd, unmount} = renderScreen(navigation);

    unmount();
    wait(TIMEOUT * 2);
    navigation.endTransition(false);
    expect(onEntryTransitionEnd).not.toHaveBeenCalled();
  });

  test('never ends while the screen is sliding out', () => {
    const navigation = createNavigation();
    const {onEntryTransitionEnd} = renderScreen(navigation);

    wait(TIMEOUT / 2);
    navigation.setFocused(false);
    wait(TIMEOUT * 2);
    navigation.endTransition(true);
    expect(onEntryTransitionEnd).not.toHaveBeenCalled();
  });

  test('ends after the user comes back to a screen left too early', () => {
    const navigation = createNavigation();
    const {onEntryTransitionEnd} = renderScreen(navigation);

    navigation.setFocused(false);
    wait(TIMEOUT * 2);
    navigation.setFocused(true);
    expect(onEntryTransitionEnd).not.toHaveBeenCalled();

    wait(TIMEOUT);
    expect(onEntryTransitionEnd).toHaveBeenCalledTimes(1);
  });

  test('a later focus does not repeat it', () => {
    const navigation = createNavigation();
    const {onEntryTransitionEnd} = renderScreen(navigation);

    navigation.endTransition(false);
    navigation.setFocused(false);
    navigation.setFocused(true);
    wait(TIMEOUT * 2);
    expect(onEntryTransitionEnd).toHaveBeenCalledTimes(1);
  });
});
