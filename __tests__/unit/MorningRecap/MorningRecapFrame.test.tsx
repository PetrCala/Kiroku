/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys are dictated by the mocked modules */

/** The frame: the room it gives the recap, and that it's gone before the app moves on. */
import {act, render, screen} from '@testing-library/react-native';
import React from 'react';
import {View} from 'react-native';
import type * as Reanimated from 'react-native-reanimated';
import type {RecapSize} from '@components/MorningRecap/types';
import MorningRecapFrame from '@screens/MorningRecap/MorningRecapFrame';
import useRecapExit from '@screens/MorningRecap/useRecapExit';
import type {UseRecapExit} from '@screens/MorningRecap/useRecapExit';

let mockWindow = {windowWidth: 390, windowHeight: 844};
let mockIsInPhoneFrame = false;
let mockEscape: (() => void) | undefined;
let mockFocusTrapSettings: unknown;

type MockFocusTrapProps = {
  children: React.ReactNode;
  focusTrapSettings?: unknown;
};

jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);
jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual<typeof Reanimated>('react-native-reanimated/mock'),
  __esModule: true,
  useReducedMotion: () => false,
}));
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));
jest.mock('@hooks/useOnboardingLayout', () => ({
  __esModule: true,
  default: () => ({isMediumOrLargerScreenWidth: mockWindow.windowWidth > 800}),
}));
jest.mock('@hooks/useIsInPhoneFrame', () => ({
  __esModule: true,
  default: () => mockIsInPhoneFrame,
}));
jest.mock('@hooks/useSafeAreaInsets', () => ({
  __esModule: true,
  default: () => ({top: 47, bottom: 34, left: 0, right: 0}),
}));
jest.mock('@hooks/useKeyboardShortcut', () => ({
  __esModule: true,
  default: (_: unknown, callback: () => void) => {
    mockEscape = callback;
  },
}));
jest.mock('@components/FocusTrap/FocusTrapForScreen', () => ({
  __esModule: true,
  default: ({children, focusTrapSettings}: MockFocusTrapProps) => {
    mockFocusTrapSettings = focusTrapSettings;
    return children;
  },
}));
jest.mock('@components/MorningRecap/RecapBackdrop', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@libs/Navigation/AppNavigator/Navigators/Overlay', () => {
  const {View: MockView} = jest.requireActual<{
    View: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {__esModule: true, default: () => <MockView testID="overlay" />};
});

const onEscape = jest.fn();
const onSize = jest.fn<void, [RecapSize]>();
const onExit = jest.fn<void, [UseRecapExit['close']]>();

/** Closes the recap, as its cross does. */
const close = (then: () => void) => onExit.mock.lastCall?.[0](then);

function Host() {
  const {exit, close: closeRecap} = useRecapExit();
  onExit(closeRecap);
  return (
    <MorningRecapFrame
      exit={exit}
      onEscape={onEscape}
      label="Friday"
      testID="frame">
      {size => {
        onSize(size);
        return <View testID="content" />;
      }}
    </MorningRecapFrame>
  );
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockWindow = {windowWidth: 390, windowHeight: 844};
  mockIsInPhoneFrame = false;
});

afterEach(() => {
  jest.useRealTimers();
});

describe('MorningRecapFrame', () => {
  it('takes the whole phone, without its safe areas', () => {
    render(<Host />);
    expect(onSize).toHaveBeenLastCalledWith({width: 390, height: 763});
    expect(screen.queryByTestId('overlay')).not.toBeOnTheScreen();
  });

  it.each([
    [900, 732],
    [600, 600],
  ])('is a card in a wide window %i points high', (windowHeight, height) => {
    mockWindow = {windowWidth: 1400, windowHeight};
    render(<Host />);
    expect(onSize).toHaveBeenLastCalledWith({width: 500, height});
    expect(screen.getByTestId('overlay')).toBeOnTheScreen();
  });

  it.each([
    [{windowWidth: 667, windowHeight: 375}, 667],
    [{windowWidth: 1400, windowHeight: 420}, 500],
  ])(
    'gives a window too low for it more room than it has: %o',
    (window, width) => {
      mockWindow = window;
      render(<Host />);
      expect(onSize).toHaveBeenLastCalledWith({width, height: 540});
    },
  );

  it('is a card in a wide browser window, where the app is as wide as a phone', () => {
    mockWindow = {windowWidth: 480, windowHeight: 860};
    mockIsInPhoneFrame = true;
    render(<Host />);
    expect(onSize).toHaveBeenLastCalledWith({width: 500, height: 732});
    expect(screen.getByTestId('overlay')).toBeOnTheScreen();
  });

  it('fades out before the app moves on, and does that once', () => {
    render(<Host />);
    const first = jest.fn();
    const second = jest.fn();
    act(() => close(first));
    act(() => close(second));
    act(() => jest.advanceTimersByTime(259));
    expect(first).not.toHaveBeenCalled();
    act(() => jest.advanceTimersByTime(1000));
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
  });

  it('hands Escape over', () => {
    render(<Host />);
    mockEscape?.();
    expect(onEscape).toHaveBeenCalledTimes(1);
    // The recap may stay, and the focus then has to stay in it.
    expect(mockFocusTrapSettings).toMatchObject({
      focusTrapOptions: {escapeDeactivates: false},
    });
  });
});
