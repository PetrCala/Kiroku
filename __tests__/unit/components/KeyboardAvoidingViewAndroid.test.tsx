/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Who makes room for the keyboard: on Android 15 and newer the app does, on
 * older Android the system does by making the window smaller, and never both.
 * Sizes are in dp, from an Android 16 phone with three navigation buttons.
 */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import fs from 'fs';
import path from 'path';
import React from 'react';
import {
  Keyboard,
  Platform,
  KeyboardAvoidingView as RNKeyboardAvoidingView,
  StyleSheet,
} from 'react-native';
import type {KeyboardMetrics, ViewStyle} from 'react-native';
import type {KeyboardAvoidingViewProps} from '@components/KeyboardAvoidingView/types';

type Component = {default: React.ComponentType<KeyboardAvoidingViewProps>};

const SCREEN_HEIGHT = 914;
const SYSTEM_BAR = 48;
const TAB_BAR = 72;
const KEYBOARD_TOP = 578;
const KEYBOARD: KeyboardMetrics = {
  screenX: 0,
  screenY: KEYBOARD_TOP,
  width: 411,
  height: SCREEN_HEIGHT - KEYBOARD_TOP - SYSTEM_BAR,
};

let mockBottomInset: number;
jest.mock('@hooks/useSafeAreaInsets', () => ({
  __esModule: true,
  default: () => ({top: 24, bottom: mockBottomInset, left: 0, right: 0}),
}));
jest.mock('@hooks/useStyleUtils', () => ({
  __esModule: true,
  default: () => ({
    getPaddingBottom: (paddingBottom: number) => ({paddingBottom}),
  }),
}));

const listeners = new Set<{eventName: string; listener: () => void}>();
let shownKeyboard: KeyboardMetrics | undefined;

/** Opens the keyboard, or closes it when called with nothing. */
function setKeyboard(metrics?: KeyboardMetrics) {
  act(() => {
    shownKeyboard = metrics;
    const sent = metrics ? 'keyboardDidShow' : 'keyboardDidHide';
    listeners.forEach(
      ({eventName, listener}) => eventName === sent && listener(),
    );
  });
}

function setApiLevel(apiLevel: number) {
  Object.defineProperty(Platform, 'Version', {
    configurable: true,
    get: () => apiLevel,
  });
}

// Tests resolve iOS files, so each platform's file is named.
const {default: AndroidView} = jest.requireActual<Component>(
  '@components/KeyboardAvoidingView/index.android',
);
const {default: IOSView} = jest.requireActual<Component>(
  '@components/KeyboardAvoidingView/index.ios',
);
const {default: WebView} = jest.requireActual<Component>(
  '../../../src/components/KeyboardAvoidingView/index.tsx',
);

function renderView(
  View: Component['default'],
  props?: KeyboardAvoidingViewProps,
) {
  // eslint-disable-next-line react/jsx-props-no-spreading
  render(<View testID="view" behavior="padding" {...props} />);
}

/** Lays the view out between the status bar and `bottom`. */
function layOut(bottom: number) {
  fireEvent(screen.getByTestId('view'), 'layout', {
    nativeEvent: {layout: {x: 0, y: 24, width: 411, height: bottom - 24}},
  });
}

function getPadding() {
  const {style} = screen.getByTestId('view').props as {style?: ViewStyle};
  return StyleSheet.flatten(style)?.paddingBottom ?? 0;
}

beforeEach(() => {
  mockBottomInset = SYSTEM_BAR;
  shownKeyboard = undefined;
  listeners.clear();
  jest.spyOn(Keyboard, 'metrics').mockImplementation(() => shownKeyboard);
  jest
    .spyOn(Keyboard, 'addListener')
    .mockImplementation((eventName, listener) => {
      const entry = {eventName, listener: listener as () => void};
      listeners.add(entry);
      return {remove: () => listeners.delete(entry)} as unknown as ReturnType<
        typeof Keyboard.addListener
      >;
    });
});

describe.each([35, 36, 37])('on Android API %i', apiLevel => {
  beforeEach(() => setApiLevel(apiLevel));

  it.each([
    ['a screen down to the edge', SCREEN_HEIGHT],
    ['a screen that ends above the system bar', SCREEN_HEIGHT - 34],
    ['a tab', SCREEN_HEIGHT - TAB_BAR],
    ['a tab over a bar with the inset', SCREEN_HEIGHT - TAB_BAR - SYSTEM_BAR],
  ])('ends %s right at the keyboard', (_name, bottom) => {
    renderView(AndroidView);
    layOut(bottom);
    expect(getPadding()).toBe(0);

    setKeyboard(KEYBOARD);
    expect(bottom - Number(getPadding())).toBe(KEYBOARD_TOP);
  });

  it('goes all the way back when the keyboard closes', () => {
    renderView(AndroidView);
    layOut(SCREEN_HEIGHT);
    setKeyboard(KEYBOARD);
    setKeyboard();
    expect(getPadding()).toBe(0);
  });
});

describe('on Android 15 and newer', () => {
  beforeEach(() => setApiLevel(35));

  it('makes room on a screen that opens while the keyboard is up', () => {
    shownKeyboard = KEYBOARD;
    renderView(AndroidView);
    layOut(SCREEN_HEIGHT);
    expect(getPadding()).toBe(SCREEN_HEIGHT - KEYBOARD_TOP);
  });

  it('leaves alone what the keyboard does not reach', () => {
    renderView(AndroidView);
    layOut(KEYBOARD_TOP - 10);
    setKeyboard(KEYBOARD);
    expect(getPadding()).toBe(0);
  });

  it('adds nothing if the window was made smaller after all', () => {
    renderView(AndroidView);
    layOut(SCREEN_HEIGHT);
    setKeyboard(KEYBOARD);
    layOut(KEYBOARD_TOP);
    expect(getPadding()).toBe(0);
  });

  it('adds nothing for a floating keyboard', () => {
    renderView(AndroidView);
    layOut(SCREEN_HEIGHT);
    setKeyboard({
      ...KEYBOARD,
      screenY: SCREEN_HEIGHT - SYSTEM_BAR,
      height: -SYSTEM_BAR,
    });
    expect(getPadding()).toBe(0);
  });

  it("adds no more than the keyboard's height after a tablet is turned", () => {
    renderView(AndroidView);
    layOut(800);
    setKeyboard({screenX: 0, screenY: 432, width: 1280, height: 344});
    mockBottomInset = 24;
    // Upright now, and the position is still the one from lying down.
    layOut(1280);
    expect(getPadding()).toBe(368);
  });

  it('does nothing when it is switched off', () => {
    renderView(AndroidView, {enabled: false});
    layOut(SCREEN_HEIGHT);
    setKeyboard(KEYBOARD);
    expect(getPadding()).toBe(0);
  });

  it('still tells its parent about the layout and keeps its style', () => {
    const onLayout = jest.fn();
    renderView(AndroidView, {onLayout, style: {height: '100%'}});
    layOut(SCREEN_HEIGHT);
    setKeyboard(KEYBOARD);
    expect(onLayout).toHaveBeenCalledTimes(1);
    const {style} = screen.getByTestId('view').props as {style: ViewStyle};
    expect(StyleSheet.flatten(style)).toEqual({
      height: '100%',
      paddingBottom: SCREEN_HEIGHT - KEYBOARD_TOP,
    });
  });
});

describe('on Android 7 to 14', () => {
  it.each([24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34])(
    'leaves the keyboard to the system on API %i',
    apiLevel => {
      setApiLevel(apiLevel);
      mockBottomInset = 0;
      renderView(AndroidView);
      // Before the window gets smaller, which is when it would jump.
      layOut(SCREEN_HEIGHT);
      setKeyboard(KEYBOARD);
      expect(getPadding()).toBe(0);
      layOut(KEYBOARD_TOP);
      expect(getPadding()).toBe(0);
      expect(listeners.size).toBe(0);
    },
  );

  // Any of these would move the line between the two groups of versions.
  it('is where the native settings put the line', () => {
    const read = (file: string) =>
      fs.readFileSync(
        path.resolve(__dirname, '../../../android', file),
        'utf8',
      );
    const target = /targetSdkVersion = (\d+)/.exec(read('build.gradle'))?.[1];
    expect(Number(target)).toBeGreaterThanOrEqual(35);
    expect(read('gradle.properties')).not.toMatch(/edgeToEdgeEnabled *= *true/);
    expect(read('app/src/main/AndroidManifest.xml')).toContain(
      'android:windowSoftInputMode="adjustResize"',
    );
    const res = path.resolve(__dirname, '../../../android/app/src/main/res');
    const themes = fs
      .readdirSync(res)
      .filter(folder => folder.startsWith('values'))
      .flatMap(folder =>
        fs
          .readdirSync(path.join(res, folder))
          .map(file => fs.readFileSync(path.join(res, folder, file), 'utf8')),
      );
    expect(themes.join()).not.toContain('windowOptOutEdgeToEdgeEnforcement');
  });
});

describe('elsewhere', () => {
  it("uses React Native's own view on iOS", () => {
    renderView(IOSView);
    expect(screen.UNSAFE_getByType(RNKeyboardAvoidingView).props).toEqual({
      testID: 'view',
      behavior: 'padding',
    });
  });

  it('is a plain view on web', () => {
    renderView(WebView);
    layOut(SCREEN_HEIGHT);
    setKeyboard(KEYBOARD);
    expect(getPadding()).toBe(0);
    expect(listeners.size).toBe(0);
  });
});
