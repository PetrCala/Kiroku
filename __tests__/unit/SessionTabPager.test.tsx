import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React, {useEffect} from 'react';
import {Platform, StyleSheet, View} from 'react-native';
import type {ViewStyle} from 'react-native';
import {Gesture, State} from 'react-native-gesture-handler';
import type {PanGesture} from 'react-native-gesture-handler';
import {
  fireGestureHandler,
  getByGestureTestId,
} from 'react-native-gesture-handler/jest-utils';
import {useSharedValue} from 'react-native-reanimated';
import type * as Reanimated from 'react-native-reanimated';
import SessionTabPager from '@components/DrinkingSessionWindow/SessionTabPager';
import type {SessionTabPagerProps} from '@components/DrinkingSessionWindow/SessionTabPager';
import {getTabPosition} from '@components/DrinkingSessionWindow/sessionTabPosition';
import CONST from '@src/CONST';
import NAVIGATORS from '@src/NAVIGATORS';

const {ADD, DETAILS, TOGETHER} = CONST.SESSION.SCREEN_TABS;

// Worklets' native part can't start in a test.
jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);

/** Where a slide is when a test looks, if not at its end. */
let mockSlidTo: number | undefined;
/** Where the last one started. */
let mockSlidFrom: number | undefined;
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
    withSpring: (end: number) => mockSlidTo ?? end,
    cancelAnimation: (position: Reanimated.SharedValue<number>) => {
      mockSlidFrom = position.get();
    },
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
> & {isTogether?: boolean};

const reportPosition = jest.fn<void, [Reanimated.SharedValue<number>]>();
const getPosition = () => reportPosition.mock.lastCall?.[0].get();

function Pager({
  activeTab = ADD,
  isSwipeEnabled,
  isTogether = false,
}: PagerProps) {
  const position = useSharedValue(getTabPosition(activeTab));
  useEffect(() => reportPosition(position), [position]);
  return (
    <SessionTabPager
      activeTab={activeTab}
      onTabChange={onTabChange}
      position={position}
      isSwipeEnabled={isSwipeEnabled}
      addPanel={<View testID="drinks" />}
      detailsPanel={<View testID="details" />}
      togetherPanel={isTogether ? <View testID="together" /> : undefined}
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

const WIDTH = 300;
const layOut = () =>
  fireEvent(screen.getByTestId('session-tab-pager'), 'layout', {
    nativeEvent: {layout: {width: WIDTH}},
  });

const getPan = () => getByGestureTestId('session-tab-swipe') as PanGesture;
const startSwipe = () => act(() => getPan().handlers.onStart?.({} as never));
const drag = (translationX: number) =>
  act(() => getPan().handlers.onUpdate?.({translationX} as never));
const letGo = (velocityX = 0) =>
  act(() => getPan().handlers.onEnd?.({velocityX} as never, true));

/** Gesture-handler passes a changed gesture on a moment later. */
const reachHandler = () => act(async () => {});

/** Whether a panel shows, or lies out of sight. */
const isInSight = (testID: string) =>
  getStylesAround(testID).every(({opacity}) => opacity !== 0);

beforeEach(() => {
  jest.clearAllMocks();
  mockSlidTo = undefined;
});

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

  describe('with a third tab', () => {
    it('keeps all of them mounted, and only one for screen readers', () => {
      const {rerender} = render(<Pager isTogether />);
      const all = ['drinks', 'details', 'together'];
      const front = () => all.filter(testID => !!screen.queryByTestId(testID));
      all.forEach(testID => {
        expect(
          screen.getByTestId(testID, {includeHiddenElements: true}),
        ).toBeTruthy();
        getStylesAround(testID).forEach(style =>
          expect(style.display).not.toBe('none'),
        );
      });
      expect(front()).toEqual(['drinks']);
      rerender(<Pager isTogether activeTab={DETAILS} />);
      expect(front()).toEqual(['details']);
      rerender(<Pager isTogether activeTab={TOGETHER} />);
      expect(front()).toEqual(['together']);
    });

    it('starts a swipe towards a tab only, from the middle both ways', async () => {
      const {rerender} = render(<Pager isTogether />);
      const getWays = async () => {
        await reachHandler();
        const {
          activeOffsetXStart,
          activeOffsetXEnd,
          failOffsetXStart,
          failOffsetXEnd,
        } = getPan().config;
        return {
          active: [activeOffsetXStart, activeOffsetXEnd],
          fail: [failOffsetXStart, failOffsetXEnd],
        };
      };
      const onlyOn = {active: [-20, undefined], fail: [undefined, 20]};
      const onlyBack = {active: [undefined, 20], fail: [-20, undefined]};
      expect(await getWays()).toEqual(onlyOn);
      rerender(<Pager isTogether activeTab={DETAILS} />);
      expect(await getWays()).toEqual({
        active: [-20, 20],
        fail: [undefined, undefined],
      });
      rerender(<Pager isTogether activeTab={TOGETHER} />);
      expect(await getWays()).toEqual(onlyBack);
      // With two tabs the second is the last.
      rerender(<Pager activeTab={DETAILS} />);
      expect(await getWays()).toEqual(onlyBack);
      rerender(<Pager />);
      expect(await getWays()).toEqual(onlyOn);
    });

    it.each([
      ['on from the first', ADD, -1, DETAILS],
      ['on from the middle', DETAILS, -1, TOGETHER],
      ['back from the middle', DETAILS, 1, ADD],
      ['back from the last', TOGETHER, 1, DETAILS],
    ])('goes one tab %s', (_, from, way, to) => {
      render(<Pager isTogether activeTab={from} />);
      layOut();
      startSwipe();
      // Further than the screen is wide
      drag(way * 2 * WIDTH);
      expect(getPosition()).toBe(getTabPosition(to));
      letGo(way * 3000);
      expect(getPosition()).toBe(getTabPosition(to));
      expect(onTabChange).toHaveBeenLastCalledWith(to);
    });

    it('has the way back home on the first tab alone', () => {
      const {rerender} = render(<Pager isTogether />);
      expect(getCardSwipe()).toEqual(CARD_SWIPE_ON);
      rerender(<Pager isTogether activeTab={DETAILS} />);
      expect(getCardSwipe()).toEqual(CARD_SWIPE_OFF);
      rerender(<Pager isTogether activeTab={TOGETHER} />);
      expect(getCardSwipe()).toEqual(CARD_SWIPE_OFF);
      startSwipe();
      letGo();
      expect(getCardSwipe()).toEqual(CARD_SWIPE_OFF);
      rerender(<Pager isTogether />);
      expect(getCardSwipe()).toEqual(CARD_SWIPE_ON);
    });

    it('slides past the middle one without showing it', () => {
      const {rerender} = render(<Pager isTogether />);
      layOut();
      mockSlidTo = 1.2;
      rerender(<Pager isTogether activeTab={TOGETHER} />);
      rerender(<Pager isTogether activeTab={TOGETHER} />);
      expect(getPosition()).toBe(1.2);
      expect(isInSight('drinks')).toBe(true);
      expect(isInSight('together')).toBe(true);
      expect(isInSight('details')).toBe(false);
    });

    it('can be caught on the way past the middle one, and taken back', () => {
      const {rerender} = render(<Pager isTogether />);
      layOut();
      mockSlidTo = 1.2;
      rerender(<Pager isTogether activeTab={TOGETHER} />);
      mockSlidTo = undefined;
      startSwipe();
      // A width of the screen is all of the way from the first to the last.
      drag(WIDTH / 2);
      expect(getPosition()).toBeCloseTo(0.2);
      letGo();
      expect(getPosition()).toBe(0);
      expect(onTabChange).toHaveBeenLastCalledWith(ADD);
    });
  });

  describe('when another tab is pressed during a slide', () => {
    it('can be caught on the way through the middle one, without a jump', () => {
      const {rerender} = render(<Pager isTogether />);
      layOut();
      mockSlidTo = 0.4;
      rerender(<Pager isTogether activeTab={DETAILS} />);
      mockSlidTo = 0.8;
      rerender(<Pager isTogether activeTab={TOGETHER} />);
      startSwipe();
      drag(0);
      expect(getPosition()).toBeCloseTo(0.8);
      drag(-30);
      expect(getPosition()).toBeCloseTo(0.9);
      // One page at most, from where it was heading.
      drag(WIDTH);
      expect(getPosition()).toBeCloseTo(0.8);
      mockSlidTo = undefined;
      letGo();
      expect(onTabChange).toHaveBeenLastCalledWith(DETAILS);
      expect(getPosition()).toBe(1);
    });

    it.each([
      // How far it is from Add to Together, and which of them stays in place.
      [0.4, 'drinks', 0.4],
      [0.75, 'together', 1.75],
    ])(
      'lets the middle one in at %d of the way past it, and keeps %s in place',
      (progress, _, position) => {
        const {rerender} = render(<Pager isTogether />);
        layOut();
        mockSlidTo = 2 * progress;
        rerender(<Pager isTogether activeTab={TOGETHER} />);
        mockSlidTo = undefined;
        rerender(<Pager isTogether activeTab={DETAILS} />);
        expect(mockSlidFrom).toBeCloseTo(position);
        expect(getPosition()).toBe(1);
      },
    );
  });

  describe('when the third tab comes', () => {
    it('moves nothing, and leaves the swipe from the first tab alone', () => {
      const {rerender} = render(<Pager />);
      const buildPan = jest.spyOn(Gesture, 'Pan');
      rerender(<Pager isTogether />);
      expect(getPosition()).toBe(0);
      expect(buildPan).not.toHaveBeenCalled();
      expect(onTabChange).not.toHaveBeenCalled();
      buildPan.mockRestore();
    });

    it("doesn't change the swipe that is on, which can then go there", async () => {
      const {rerender} = render(<Pager activeTab={DETAILS} />);
      layOut();
      startSwipe();
      drag(30);
      const buildPan = jest.spyOn(Gesture, 'Pan');
      rerender(<Pager isTogether activeTab={DETAILS} />);
      expect(buildPan).not.toHaveBeenCalled();
      expect(getPosition()).toBeCloseTo(0.9);
      drag(-150);
      expect(getPosition()).toBeCloseTo(1.5);
      letGo();
      expect(onTabChange).toHaveBeenLastCalledWith(TOGETHER);
      // From now on a swipe starts both ways.
      expect(buildPan).toHaveBeenCalled();
      await reachHandler();
      expect(getPan().config.activeOffsetXStart).toBe(-20);
      buildPan.mockRestore();
    });

    it('stays where a swipe has just gone, before its tab is the active one', () => {
      const {rerender} = render(<Pager />);
      layOut();
      startSwipe();
      drag(-200);
      letGo();
      rerender(<Pager isTogether />);
      expect(getPosition()).toBe(1);
    });
  });

  describe('when the third tab goes', () => {
    it('is on the first at once, with the way back home', () => {
      const {rerender} = render(<Pager isTogether activeTab={TOGETHER} />);
      layOut();
      // A slide would leave it at this.
      mockSlidTo = 1.5;
      rerender(<Pager />);
      expect(getPosition()).toBe(0);
      expect(getCardSwipe()).toEqual(CARD_SWIPE_ON);
      rerender(<Pager />);
      expect(isInSight('drinks')).toBe(true);
      expect(screen.queryByTestId('session-together-tab')).toBeNull();
    });

    it('moves nothing on the others', () => {
      const {rerender} = render(<Pager isTogether activeTab={DETAILS} />);
      rerender(<Pager activeTab={DETAILS} />);
      expect(getPosition()).toBe(1);
      expect(onTabChange).not.toHaveBeenCalled();
    });

    it('takes a swipe to it back', () => {
      const {rerender} = render(<Pager isTogether activeTab={DETAILS} />);
      layOut();
      startSwipe();
      drag(-150);
      expect(getPosition()).toBeCloseTo(1.5);
      rerender(<Pager activeTab={DETAILS} />);
      expect(getPosition()).toBe(1);
      // The finger is still down, and moves nothing any more.
      drag(-200);
      expect(getPosition()).toBe(1);
      letGo(-3000);
      expect(getPosition()).toBe(1);
      expect(onTabChange).not.toHaveBeenCalled();
    });

    it('ends a slide on its way there or from there', () => {
      const {rerender} = render(<Pager isTogether />);
      layOut();
      mockSlidTo = 1.2;
      rerender(<Pager isTogether activeTab={TOGETHER} />);
      rerender(<Pager isTogether />);
      expect(getPosition()).toBe(1.2);
      rerender(<Pager />);
      expect(getPosition()).toBe(0);
    });
  });
});
