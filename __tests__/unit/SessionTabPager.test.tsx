import {act, render, screen} from '@testing-library/react-native';
import React from 'react';
import {Platform, StyleSheet, View} from 'react-native';
import type {ViewStyle} from 'react-native';
import {State} from 'react-native-gesture-handler';
import type {PanGesture} from 'react-native-gesture-handler';
import {
  fireGestureHandler,
  getByGestureTestId,
} from 'react-native-gesture-handler/jest-utils';
import {useSharedValue} from 'react-native-reanimated';
import type * as Reanimated from 'react-native-reanimated';
import SessionTabPager from '@components/DrinkingSessionWindow/SessionTabPager';
import type {SessionTabPagerProps} from '@components/DrinkingSessionWindow/SessionTabPager';
import CONST from '@src/CONST';
import NAVIGATORS from '@src/NAVIGATORS';

const {ADD, DETAILS} = CONST.SESSION.SCREEN_TABS;

// Worklets' native part can't start in a test.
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

const mockSetOptions = jest.fn();
const mockModal = {
  getState: () => ({
    index: 0,
    routes: [{key: 'modal', name: NAVIGATORS.RIGHT_MODAL_NAVIGATOR}],
  }),
  setOptions: mockSetOptions,
  getParent: () => undefined,
};
const mockNavigation = {getParent: () => mockModal};
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => mockNavigation,
  useFocusEffect: (effect: React.EffectCallback) =>
    jest.requireActual<typeof React>('react').useEffect(effect, [effect]),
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

const onTabChange = jest.fn();

type PagerProps = Partial<
  Pick<SessionTabPagerProps, 'activeTab' | 'isSwipeEnabled'>
>;

function Pager({activeTab = ADD, isSwipeEnabled}: PagerProps) {
  const position = useSharedValue(0);
  return (
    <SessionTabPager
      activeTab={activeTab}
      onTabChange={onTabChange}
      position={position}
      isSwipeEnabled={isSwipeEnabled}
      addPanel={<View testID="drinks" />}
      detailsPanel={<View testID="details" />}
    />
  );
}

type CardSwipeOptions = {
  gestureEnabled: boolean;
  gestureResponseDistance: number;
};

const getCardSwipe = () =>
  (mockSetOptions.mock.lastCall as [CardSwipeOptions] | undefined)?.[0];

const CARD_SWIPE_ON = {gestureEnabled: true, gestureResponseDistance: 10000};
// Both are needed. Gesture-handler 2.28 turns a pan that was switched off under
// the finger back on, and the swipe back to Add then showed the home screen
// (software-mansion/react-native-gesture-handler#4140).
const CARD_SWIPE_OFF = {gestureEnabled: false, gestureResponseDistance: 0};

/** The styles of every view a panel's content sits in. */
function getStylesAround(testID: string): ViewStyle[] {
  const styles: ViewStyle[] = [];
  let node = screen.getByTestId(testID, {includeHiddenElements: true}).parent;
  while (node) {
    styles.push(
      StyleSheet.flatten((node.props as {style?: ViewStyle}).style) ?? {},
    );
    node = node.parent;
  }
  return styles;
}

function swipe(event: {translationX: number; velocityX: number}) {
  act(() =>
    fireGestureHandler<PanGesture>(getByGestureTestId('session-tab-swipe'), [
      {state: State.BEGAN},
      {state: State.ACTIVE},
      event,
      {state: State.END, ...event},
    ]),
  );
}

beforeEach(() => jest.clearAllMocks());

describe('SessionTabPager', () => {
  it('keeps both tabs mounted and hides the other one from screen readers', () => {
    const {rerender} = render(<Pager />);
    expect(screen.getByTestId('drinks')).toBeTruthy();
    expect(screen.queryByTestId('details')).toBeNull();
    expect(
      screen.getByTestId('details', {includeHiddenElements: true}),
    ).toBeTruthy();

    rerender(<Pager activeTab={DETAILS} />);
    expect(screen.getByTestId('details')).toBeTruthy();
    expect(screen.queryByTestId('drinks')).toBeNull();
  });

  // On iOS a `display: none` subtree loses its native views, and
  // gesture-handler 2.28 does not bind its recognizers to the new ones
  // (software-mansion/react-native-gesture-handler#3937). The wheel and
  // swipe-to-remove went dead that way after a visit to the Details tab.
  it('never takes a tab out with display: none', () => {
    render(<Pager activeTab={DETAILS} />);
    ['drinks', 'details'].forEach(testID =>
      getStylesAround(testID).forEach(style =>
        expect(style.display).not.toBe('none'),
      ),
    );
  });

  it('switches the tab once a swipe is let go', () => {
    render(<Pager />);
    swipe({translationX: -40, velocityX: -900});
    expect(onTabChange).toHaveBeenLastCalledWith(DETAILS);
  });

  it('stays on the tab after a small, slow swipe', () => {
    render(<Pager />);
    swipe({translationX: -40, velocityX: -100});
    expect(onTabChange).toHaveBeenLastCalledWith(ADD);
  });

  it('gives a tab pressed during a swipe the last word', () => {
    const {rerender} = render(<Pager />);
    const pan = getByGestureTestId('session-tab-swipe') as PanGesture;
    act(() => pan.handlers.onStart?.({} as never));
    rerender(<Pager activeTab={DETAILS} />);
    act(() => pan.handlers.onEnd?.({velocityX: 0} as never, true));
    expect(onTabChange).not.toHaveBeenCalled();
  });

  it('leaves the way back home to the card on Add, and takes it on Details', () => {
    expect(Platform.OS).toBe('ios');
    const {rerender} = render(<Pager />);
    expect(getCardSwipe()).toEqual(CARD_SWIPE_ON);

    rerender(<Pager activeTab={DETAILS} />);
    expect(getCardSwipe()).toEqual(CARD_SWIPE_OFF);

    rerender(<Pager />);
    expect(getCardSwipe()).toEqual(CARD_SWIPE_ON);
  });

  it('holds the card still during a swipe to Details', () => {
    render(<Pager />);
    const pan = getByGestureTestId('session-tab-swipe') as PanGesture;
    act(() => pan.handlers.onStart?.({} as never));
    expect(getCardSwipe()).toEqual(CARD_SWIPE_OFF);

    act(() => pan.handlers.onEnd?.({velocityX: 0} as never, true));
    expect(getCardSwipe()).toEqual(CARD_SWIPE_ON);
  });

  it('takes no swipe where there is one tab only', () => {
    render(<Pager activeTab={DETAILS} isSwipeEnabled={false} />);
    const pan = getByGestureTestId('session-tab-swipe') as PanGesture;
    expect(pan.config.enabled).toBe(false);
  });
});
