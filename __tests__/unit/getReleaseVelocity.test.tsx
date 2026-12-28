/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The speed of a release. In a browser gesture-handler hands out the speed of
 * the last move, so a finger that went fast, stopped and then let go counted as
 * a flick. Here every gesture that asks for the speed gets such a release, with
 * the browser's own file in place of the phones' one.
 */
import {act, render, screen} from '@testing-library/react-native';
import React from 'react';
import {View} from 'react-native';
import type * as Reanimated from 'react-native-reanimated';
import DrinkWheel from '@components/DrinkingSessionWindow/DrinkWheel';
import SessionTabPager from '@components/DrinkingSessionWindow/SessionTabPager';
import SessionsCalendarView from '@components/SessionsCalendar/SessionsCalendarView';
import SwipeBackGestureDetector from '@components/SwipeBackGestureDetector';
import SwipeToRevealRow from '@components/SwipeToRevealRow';
import {dateToDateData} from '@libs/DataHandling';
import type GetReleaseVelocity from '@libs/getReleaseVelocity/types';
import CONST from '@src/CONST';
import type {DrinkKey} from '@src/types/onyx';

type Release = {
  translationX: number;
  translationY: number;
  velocityX: number;
  velocityY: number;
};
type Pan = {
  onStart?: (event: Release) => void;
  onUpdate?: (event: Release) => void;
  onEnd?: (event: Release, didSucceed: boolean) => void;
};

/** The pan of the last gesture on screen, by what it does at each point. */
let mockPan: Pan = {};

jest.mock('react-native-gesture-handler', () => ({
  __esModule: true,
  PointerType: {TOUCH: 0, STYLUS: 1, MOUSE: 2},
  Gesture: {
    Pan: () => {
      const handlers: Record<string, unknown> = {};
      const pan: unknown = new Proxy(handlers, {
        get: (_, name: string) =>
          name === 'handlers'
            ? handlers
            : (value: unknown) => {
                handlers[name] = value;
                return pan;
              },
      });
      return pan;
    },
  },
  GestureDetector: ({
    gesture,
    children,
  }: {
    gesture: {handlers: Pan};
    children: React.ReactNode;
  }) => {
    mockPan = gesture.handlers;
    return children;
  },
}));
jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);
// The library's mock hands out a new shared value on every render.
jest.mock('react-native-reanimated', () => {
  const {useRef} = jest.requireActual<typeof React>('react');
  const reanimated = jest.requireActual<typeof Reanimated>(
    'react-native-reanimated/mock',
  );
  return {
    ...reanimated,
    useSharedValue: (initial: unknown) =>
      useRef(reanimated.useSharedValue(initial)).current,
  };
});
// By its full name, or the phones' one would be taken.
jest.mock('@libs/getReleaseVelocity', () => ({
  __esModule: true,
  default: jest.requireActual<{default: unknown}>(
    '@libs/getReleaseVelocity/index.ts',
  ).default,
}));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({getParent: () => undefined}),
  useFocusEffect: () => undefined,
}));
jest.mock(
  '@libs/Navigation/AppNavigator/getRootNavigatorScreenOptions',
  () => ({
    hasPoppableInnerStack: () => false,
    RIGHT_MODAL_SWIPE_BACK_WIDTH: 10000,
  }),
);
jest.mock('@components/ScreenWrapper', () => ({
  ScreenWrapperStatusContext: jest
    .requireActual<typeof React>('react')
    .createContext({didScreenTransitionEnd: true}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () =>
    new Proxy(
      {},
      {
        get: (_, key) =>
          typeof key === 'string' && key.startsWith('Symbol') ? undefined : {},
      },
    ),
}));
jest.mock('@hooks/useTheme', () => ({__esModule: true, default: () => ({})}));
jest.mock('@hooks/useStyleUtils', () => ({
  __esModule: true,
  default: () => ({
    getBackgroundColorStyle: () => ({}),
    getSessionsCalendarStyle: () => ({}),
    getTextColorStyle: () => ({}),
  }),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useThemePreference', () => ({
  __esModule: true,
  default: () => 'dark',
}));
jest.mock('@hooks/useToday', () => {
  const today = new Date(2026, 11, 25);
  return {__esModule: true, default: () => today};
});
jest.mock('react-native-calendars', () => ({
  __esModule: true,
  Calendar: () => null,
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn()},
}));
jest.mock('@libs/setCalendarLocale', () => ({
  __esModule: true,
  default: () => undefined,
}));
jest.mock('@components/SessionsCalendar/DayComponent', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkTypeIcon', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/Icon/KirokuIcons', () => ({__esModule: true}));
jest.mock('@components/Text', () => ({__esModule: true, default: () => null}));
jest.mock('@components/Pressable', () => {
  const {Pressable} = jest.requireActual<{Pressable: React.ElementType}>(
    'react-native',
  );
  return {
    __esModule: true,
    PressableWithFeedback: Pressable,
    PressableWithoutFeedback: Pressable,
  };
});
jest.mock('@components/Pressable/PressableWithFeedback', () => ({
  __esModule: true,
  default: () => null,
}));

const {default: getReleaseVelocityInBrowser} = jest.requireActual<{
  default: GetReleaseVelocity;
}>('@libs/getReleaseVelocity/index.ts');
const {default: getReleaseVelocityOnPhone} = jest.requireActual<{
  default: GetReleaseVelocity;
}>('@libs/getReleaseVelocity/index.native.ts');

/** What the browser says about a finger, at a time of our choosing. */
function sendPointer(type: string, timeStamp: number) {
  const event = new window.Event(type);
  Object.defineProperty(event, 'timeStamp', {value: timeStamp});
  window.dispatchEvent(event);
}

let now = 1000;
/** A finger that moves, rests for this long, and is gone. */
function rest(duration: number, end = 'pointerup') {
  now += 1000;
  sendPointer('pointermove', now);
  sendPointer(end, now + duration);
}

/** Longer than between the last move of a flick and its release. */
const HELD = 300;
/** A frame. */
const FLICKED = 16;

describe('the speed of a release', () => {
  it('is none in a browser once the finger has held still', () => {
    rest(HELD);
    expect(getReleaseVelocityInBrowser(940)).toBe(0);
    expect(getReleaseVelocityInBrowser(-940)).toBe(0);
    rest(HELD, 'pointercancel');
    expect(getReleaseVelocityInBrowser(940)).toBe(0);
  });

  it('is that of the last move in a browser when the finger let go on the way', () => {
    rest(FLICKED);
    expect(getReleaseVelocityInBrowser(-940)).toBe(-940);
    // Two frames of a phone that saves power, more than gesture-handler allows
    // between two moves.
    rest(67);
    expect(getReleaseVelocityInBrowser(940)).toBe(940);
  });

  it('is left alone on a phone', () => {
    rest(HELD);
    expect(getReleaseVelocityOnPhone(940)).toBe(940);
    expect(getReleaseVelocityOnPhone(-12.5)).toBe(-12.5);
  });
});

/** A short, fast drag, let go of after a rest of this long. */
function drag(event: Partial<Release>, restedFor: number) {
  const release = {
    translationX: 0,
    translationY: 0,
    velocityX: 0,
    velocityY: 0,
    ...event,
  };
  act(() => {
    mockPan.onStart?.({...release, translationX: 0, translationY: 0});
    mockPan.onUpdate?.(release);
    rest(restedFor);
    mockPan.onEnd?.(release, true);
  });
}

describe('a fast drag in a browser', () => {
  const {ADD, DETAILS} = CONST.SESSION.SCREEN_TABS;

  it('switches the session tab, unless it was held before it was let go', () => {
    const onTabChange = jest.fn();
    const position = {get: () => 0, set: jest.fn()};
    render(
      <SessionTabPager
        activeTab={ADD}
        onTabChange={onTabChange}
        position={position as unknown as Reanimated.SharedValue<number>}
        addPanel={<View />}
        detailsPanel={<View />}
      />,
    );
    drag({translationX: -40, velocityX: -940}, HELD);
    expect(onTabChange).toHaveBeenLastCalledWith(ADD);
    drag({translationX: -40, velocityX: -940}, FLICKED);
    expect(onTabChange).toHaveBeenLastCalledWith(DETAILS);
  });

  it('turns the wheel on, unless it was held before it was let go', () => {
    const onSelect = jest.fn();
    const drinkKeys: DrinkKey[] = ['wine', 'beer', 'cocktail', 'strong_shot'];
    render(
      <DrinkWheel
        drinkKeys={drinkKeys}
        selectedKey="wine"
        onSelect={onSelect}
        counts={{}}
      />,
    );
    drag({translationY: -10, velocityY: -500}, HELD);
    expect(onSelect).toHaveBeenLastCalledWith('wine');
    drag({translationY: -10, velocityY: -500}, FLICKED);
    expect(onSelect).toHaveBeenLastCalledWith('beer');
  });

  it("uncovers a row's buttons, unless it was held before it was let go", () => {
    render(
      <SwipeToRevealRow
        rowID="row"
        onPress={jest.fn()}
        accessibilityLabel="Row"
        actions={[
          {
            name: 'delete',
            label: 'Delete',
            icon: () => null,
            backgroundColor: 'red',
            color: 'white',
            onPress: jest.fn(),
            testID: 'delete',
          },
        ]}>
        <View />
      </SwipeToRevealRow>,
    );
    drag({translationX: -15, velocityX: -940}, HELD);
    expect(screen.queryByTestId('delete')).toBeNull();
    drag({translationX: -15, velocityX: -940}, FLICKED);
    expect(screen.getByTestId('delete')).toBeTruthy();
  });

  it('turns the calendar back a month, unless it was held before it was let go', () => {
    const onLeftArrowPress = jest.fn();
    render(
      <SessionsCalendarView
        markedDates={{}}
        unitsMap={new Map()}
        visibleDate={dateToDateData(new Date(2026, 11, 25))}
        onLeftArrowPress={onLeftArrowPress}
        onRightArrowPress={jest.fn()}
      />,
    );
    drag({translationX: 40, velocityX: 940}, HELD);
    expect(onLeftArrowPress).not.toHaveBeenCalled();
    drag({translationX: 40, velocityX: 940}, FLICKED);
    expect(onLeftArrowPress).toHaveBeenCalledTimes(1);
  });

  it('goes back, unless it was held before it was let go', () => {
    const goBack = jest.fn();
    render(
      <SwipeBackGestureDetector onSwipeBack={goBack}>
        <View />
      </SwipeBackGestureDetector>,
    );
    drag({translationX: 40, velocityX: 940}, HELD);
    expect(goBack).not.toHaveBeenCalled();
    drag({translationX: 40, velocityX: 940}, FLICKED);
    expect(goBack).toHaveBeenCalledTimes(1);
  });
});
