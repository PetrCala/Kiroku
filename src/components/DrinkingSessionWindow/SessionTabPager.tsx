import React, {
  useCallback,
  useContext,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type {ReactNode} from 'react';
import {Platform, View} from 'react-native';
import {Gesture, GestureDetector} from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  runOnJS,
  runOnUI,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import type {SharedValue} from 'react-native-reanimated';
import {useFocusEffect, useNavigation} from '@react-navigation/native';
import type {
  NavigationProp,
  ParamListBase,
  Route,
} from '@react-navigation/native';
import {ScreenWrapperStatusContext} from '@components/ScreenWrapper';
import useThemeStyles from '@hooks/useThemeStyles';
import {
  hasPoppableInnerStack,
  RIGHT_MODAL_SWIPE_BACK_WIDTH,
} from '@libs/Navigation/AppNavigator/getRootNavigatorScreenOptions';
import RightModalSwipeBackContext from '@libs/Navigation/AppNavigator/RightModalSwipeBackContext';
import swallowClickAfterDrag from '@libs/swallowClickAfterDrag';
import CONST from '@src/CONST';
import NAVIGATORS from '@src/NAVIGATORS';
import {
  ADD_POSITION,
  DETAILS_POSITION,
  getSettledPosition,
  getTabPosition,
} from './sessionTabPosition';
import type {SessionTab} from './SessionTabs';

/**
 * A drag counts as a swipe between the tabs once it has moved this far
 * sideways. Twice the distance a drink row needs, so a left drag that starts
 * on a row is the row's, and removes the drink.
 */
const SWIPE_START_DISTANCE = 20;
/** ...unless it moved this far up or down first, which is a scroll or a turn of the wheel. */
const SCROLL_START_DISTANCE = 20;
/** Comes to rest without swinging past the edge, at the speed the finger had. */
const SETTLE_SPRING = {
  mass: 1,
  stiffness: 400,
  damping: 40,
  overshootClamping: true,
};

const IS_WEB = Platform.OS === 'web';

type NestedState = Parameters<typeof hasPoppableInnerStack>[0];

type SessionTabPagerProps = {
  /** The tab on screen */
  activeTab: SessionTab;

  /** Called with the tab a swipe came to rest on */
  onTabChange: (tab: SessionTab) => void;

  /**
   * How far the pager is from the first tab (0) to the second (1). It follows
   * the finger, and the tab bar follows it.
   */
  position: SharedValue<number>;

  /** Whether a swipe can switch the tab. Not where there is only one to see. */
  isSwipeEnabled?: boolean;

  /** What the Add tab holds */
  addPanel: ReactNode;

  /** What the Details tab holds */
  detailsPanel: ReactNode;
};

/**
 * The navigation of the right-hand modal the session screen sits in, whose
 * card swipes back home, and that modal's route.
 */
function findRightModal(navigation: NavigationProp<ParamListBase>) {
  let current = navigation.getParent<NavigationProp<ParamListBase>>();
  while (current) {
    const state = current.getState();
    const route = state?.routes[state.index] as
      (Route<string> & {state?: NestedState}) | undefined;
    if (route?.name === NAVIGATORS.RIGHT_MODAL_NAVIGATOR) {
      return {navigation: current, route};
    }
    current = current.getParent<NavigationProp<ParamListBase>>();
  }
  return undefined;
}

/**
 * The options that switch the card's swipe back home on or off.
 *
 * `gestureEnabled` alone doesn't keep it off. A swipe to Details switches the
 * card off while the card is tracking that same finger, and gesture-handler
 * 2.28 turns such a recognizer back on as it resets (fixed in 3.0,
 * software-mansion/react-native-gesture-handler#4140). The next swipe, back to
 * Add, then pulled the card along and showed the home screen beside it. A card
 * with no width to start a swipe in gets no touches, whatever its state.
 */
function getCardSwipeOptions(isOn: boolean) {
  return {
    gestureEnabled: isOn,
    gestureResponseDistance: isOn ? RIGHT_MODAL_SWIPE_BACK_WIDTH : 0,
  };
}

/**
 * Slides the pager over to where it is to rest.
 *
 * The clamped spring counts a move away from its target as an overshoot and
 * jumps to the end. So a slide that is still running is stopped first, which
 * would pass its speed on, and the finger's speed is only carried on when it
 * was going the right way.
 */
function slideTo(
  position: SharedValue<number>,
  nextPosition: number,
  velocity: number,
) {
  'worklet';

  cancelAnimation(position);
  const isOnItsWay = velocity * (nextPosition - position.get()) > 0;
  position.set(
    withSpring(nextPosition, {
      ...SETTLE_SPRING,
      velocity: isOnItsWay ? velocity : 0,
    }),
  );
}

/**
 * The session screen's two tabs side by side. A sideways swipe moves them with
 * the finger, and a press on the tab bar slides them.
 *
 * Both stay mounted, so the drink list keeps its place and a swipe has the
 * other tab to show from its first pixel. The one that isn't on screen is
 * moved out of the way and never gets `display: none`: on iOS that kills the
 * drag gestures of the wheel and the drink rows for good.
 *
 * On iOS a right swipe anywhere on the modal's card goes back home, and it
 * arms after a few points, before anything inside the screen can claim the
 * drag. That is what the Add tab wants. On the Details tab a right swipe goes
 * back to Add instead, so the card's swipe is switched off while Details is
 * up, and back on, by the same rule the navigator uses, when Add returns.
 * It is off during a swipe to Details too: the card counts the speed of the
 * release more than the distance, so flicking that swipe back would close the
 * whole screen. While the screen is covered (a sub-screen pushed on it) the
 * card swipe stays off, as it would be with an inner card to pop.
 */
function SessionTabPager({
  activeTab,
  onTabChange,
  position,
  isSwipeEnabled = true,
  addPanel,
  detailsPanel,
}: SessionTabPagerProps) {
  const styles = useThemeStyles();
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const {didScreenTransitionEnd} = useContext(ScreenWrapperStatusContext);
  const swipeBackRef = useContext(RightModalSwipeBackContext);
  const isAddTab = activeTab === CONST.SESSION.SCREEN_TABS.ADD;
  const [isSwiping, setIsSwiping] = useState(false);
  const width = useSharedValue(0);
  const startPosition = useSharedValue(0);
  // Whether the pager is under the finger. A press on the tab bar meanwhile,
  // with another finger, takes it away from there.
  const isFollowingFinger = useSharedValue(false);
  // Where the pager rests, or is heading: the swipe's own answer until the tab
  // it switched to comes back as `activeTab`.
  const restingPosition = useSharedValue(getTabPosition(activeTab));

  // The second tab is built once the screen has slid in, or when it is needed
  // sooner, and then stays.
  const isDetailsNeeded = didScreenTransitionEnd || isSwiping || !isAddTab;
  const [isDetailsMounted, setIsDetailsMounted] = useState(isDetailsNeeded);
  if (isDetailsNeeded && !isDetailsMounted) {
    setIsDetailsMounted(true);
  }
  // Out of sight its rows render after everything else, so that adding a drink
  // doesn't wait for them.
  const deferredDetailsPanel = useDeferredValue(
    isDetailsMounted ? detailsPanel : null,
  );
  const isDetailsInSight = isSwiping || !isAddTab;

  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'ios') {
        return;
      }
      const rightModal = findRightModal(navigation);
      if (!rightModal) {
        return;
      }
      rightModal.navigation.setOptions(
        getCardSwipeOptions(
          isAddTab &&
            !isSwiping &&
            !hasPoppableInnerStack(rightModal.route.state),
        ),
      );
      return () => rightModal.navigation.setOptions(getCardSwipeOptions(false));
    }, [isAddTab, isSwiping, navigation]),
  );

  // A tab switched by anything but a swipe slides over. A swipe is already on
  // its way there.
  useEffect(() => {
    const nextPosition = getTabPosition(activeTab);
    runOnUI(() => {
      'worklet';

      if (restingPosition.get() === nextPosition) {
        return;
      }
      isFollowingFinger.set(false);
      restingPosition.set(nextPosition);
      slideTo(position, nextPosition, 0);
    })();
  }, [activeTab, isFollowingFinger, position, restingPosition]);

  /** @param settledPosition Where the swipe left the pager, if it had a say */
  const endSwipe = useCallback(
    (settledPosition?: number) => {
      swallowClickAfterDrag();
      setIsSwiping(false);
      if (settledPosition === undefined) {
        return;
      }
      onTabChange(
        settledPosition === DETAILS_POSITION
          ? CONST.SESSION.SCREEN_TABS.DETAILS
          : CONST.SESSION.SCREEN_TABS.ADD,
      );
    },
    [onTabChange],
  );

  // The card's pan has no direction of its own: the stack asks for a
  // rightward one, but the gesture handler drops those settings, so the card
  // claims any drag after a few points, left ones too, and would cancel this
  // one. The two run together instead. This one starts only towards the other
  // tab, so a right drag on Add moves the card and nothing else.
  const swipe = useMemo(() => {
    const pan = Gesture.Pan()
      .enabled(isSwipeEnabled)
      .activeOffsetX(isAddTab ? -SWIPE_START_DISTANCE : SWIPE_START_DISTANCE)
      .failOffsetX(isAddTab ? SWIPE_START_DISTANCE : -SWIPE_START_DISTANCE)
      .failOffsetY([-SCROLL_START_DISTANCE, SCROLL_START_DISTANCE])
      .withTestId('session-tab-swipe')
      .onStart(() => {
        'worklet';

        isFollowingFinger.set(true);
        startPosition.set(position.get());
        runOnJS(setIsSwiping)(true);
      })
      .onUpdate(event => {
        'worklet';

        if (!isFollowingFinger.get() || width.get() <= 0) {
          return;
        }
        const dragged = startPosition.get() - event.translationX / width.get();
        position.set(
          Math.min(DETAILS_POSITION, Math.max(ADD_POSITION, dragged)),
        );
      })
      .onEnd((event, didSucceed) => {
        'worklet';

        if (!isFollowingFinger.get()) {
          runOnJS(endSwipe)();
          return;
        }
        isFollowingFinger.set(false);
        if (didSucceed) {
          restingPosition.set(
            getSettledPosition(
              position.get(),
              restingPosition.get(),
              event.velocityX,
            ),
          );
        }
        slideTo(
          position,
          restingPosition.get(),
          width.get() > 0 ? -event.velocityX / width.get() : 0,
        );
        runOnJS(endSwipe)(restingPosition.get());
      });
    if (swipeBackRef && typeof swipeBackRef === 'object') {
      return pan.simultaneousWithExternalGesture(
        swipeBackRef as React.RefObject<React.ComponentType | undefined>,
      );
    }
    return pan;
  }, [
    endSwipe,
    isAddTab,
    isFollowingFinger,
    isSwipeEnabled,
    position,
    restingPosition,
    startPosition,
    swipeBackRef,
    width,
  ]);

  // On web a panel out of sight could still be reached with the Tab key, and
  // the browser would scroll it into view. `visibility` takes it out of reach.
  const addPanelStyle = useAnimatedStyle(() => {
    const isInSight = position.get() < DETAILS_POSITION;
    return {
      opacity: isInSight ? 1 : 0,
      transform: [{translateX: -position.get() * width.get()}],
      ...(IS_WEB && {visibility: isInSight ? 'visible' : 'hidden'}),
    };
  });
  const detailsPanelStyle = useAnimatedStyle(() => {
    const isInSight = position.get() > ADD_POSITION;
    return {
      opacity: isInSight ? 1 : 0,
      transform: [
        {translateX: (DETAILS_POSITION - position.get()) * width.get()},
      ],
      ...(IS_WEB && {visibility: isInSight ? 'visible' : 'hidden'}),
    };
  });

  return (
    <GestureDetector gesture={swipe} touchAction="pan-y">
      <View
        style={[styles.flex1, styles.overflowHidden]}
        onLayout={event => width.set(event.nativeEvent.layout.width)}
        testID="session-tab-pager">
        <Animated.View
          aria-hidden={!isAddTab}
          style={[styles.sessionTabPanel, addPanelStyle]}
          testID="session-add-tab">
          {addPanel}
        </Animated.View>
        <Animated.View
          aria-hidden={isAddTab}
          style={[styles.sessionTabPanel, detailsPanelStyle]}>
          {isDetailsInSight ? detailsPanel : deferredDetailsPanel}
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

SessionTabPager.displayName = 'SessionTabPager';

export default SessionTabPager;
export type {SessionTabPagerProps};
