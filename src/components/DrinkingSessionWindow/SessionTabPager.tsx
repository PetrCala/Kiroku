import React, {
  useCallback,
  useContext,
  useDeferredValue,
  useLayoutEffect,
  useMemo,
  useState,
} from 'react';
import type {ReactNode} from 'react';
import {Platform, View} from 'react-native';
import {Gesture, GestureDetector} from 'react-native-gesture-handler';
import {
  cancelAnimation,
  runOnJS,
  runOnUI,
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
import getReleaseVelocity from '@libs/getReleaseVelocity';
import swallowClickAfterDrag from '@libs/swallowClickAfterDrag';
import CONST from '@src/CONST';
import NAVIGATORS from '@src/NAVIGATORS';
import {
  getSessionTabs,
  getSettledPosition,
  getSwipeReach,
  getTabAt,
  getTabPosition,
} from './sessionTabPosition';
import type {PagePair} from './sessionTabPosition';
import SessionTabPanel from './SessionTabPanel';
import type {SessionTab} from './SessionTabs';

const {ADD, DETAILS, EVERYONE} = CONST.SESSION.SCREEN_TABS;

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

type NestedState = Parameters<typeof hasPoppableInnerStack>[0];

type SessionTabPagerProps = {
  /** The tab on screen */
  activeTab: SessionTab;

  /** Called with the tab a swipe came to rest on */
  onTabChange: (tab: SessionTab) => void;

  /**
   * Where the pager is, counted in tabs from the first one (0). It follows the
   * finger, and the tab bar follows it.
   */
  position: SharedValue<number>;

  /** Whether a swipe can switch the tab. Not where there is only one to see. */
  isSwipeEnabled?: boolean;

  /** What the Add tab holds */
  addPanel: ReactNode;

  /** What the Details tab holds */
  detailsPanel: ReactNode;

  /**
   * What the "Everyone" tab holds. That tab is there for as long as this is, which
   * can change at any moment.
   */
  everyonePanel?: ReactNode;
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
 * The session screen's tabs side by side. A sideways swipe moves them with the
 * finger, one tab at a time, and a press on the tab bar slides them.
 *
 * All stay mounted, so the drink list keeps its place and a swipe has the next
 * tab to show from its first pixel. The ones that aren't on screen are moved
 * out of the way and never get `display: none`: on iOS that kills the drag
 * gestures of the wheel and the drink rows for good.
 *
 * On iOS a right swipe anywhere on the modal's card goes back home, and it
 * arms after a few points, before anything inside the screen can claim the
 * drag. That is what the Add tab wants. On the others a right swipe goes back
 * one tab instead, so the card's swipe is switched off while one of them is
 * up, and back on, by the same rule the navigator uses, when Add returns.
 * It is off during a swipe away from Add too: the card counts the speed of the
 * release more than the distance, so flicking that swipe back would close the
 * whole screen. While the screen is covered (a sub-screen pushed on it) the
 * card swipe stays off, as it would be with an inner card to pop.
 *
 * The last tab can go while it's on screen, when the user is out with nobody
 * any more. The pager is then on the active tab at once: there's nothing left to
 * slide out.
 */
function SessionTabPager({
  activeTab,
  onTabChange,
  position,
  isSwipeEnabled = true,
  addPanel,
  detailsPanel,
  everyonePanel,
}: SessionTabPagerProps) {
  const styles = useThemeStyles();
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const {didScreenTransitionEnd} = useContext(ScreenWrapperStatusContext);
  const swipeBackRef = useContext(RightModalSwipeBackContext);
  const isAddTab = activeTab === ADD;
  const activePosition = getTabPosition(activeTab);
  const lastPosition = getSessionTabs(!!everyonePanel).length - 1;
  const [isSwiping, setIsSwiping] = useState(false);
  const width = useSharedValue(0);
  const startPosition = useSharedValue(0);
  // Whether the pager is under the finger. A press on the tab bar meanwhile,
  // with another finger, takes it away from there.
  const isFollowingFinger = useSharedValue(false);
  // Where the pager rests, or is heading: the swipe's own answer until the tab
  // it switched to comes back as `activeTab`.
  const restingPosition = useSharedValue(activePosition);
  // The pages it's sliding between when it goes past another one.
  const crossing = useSharedValue<PagePair | null>(null);
  // How far it can go, for a swipe that is on while the last tab comes.
  const lastPositionNow = useSharedValue(lastPosition);
  // The active tab it last heard of. A tab that comes or goes is no reason to
  // go to it again: a swipe may just have left it.
  const knownActivePosition = useSharedValue(activePosition);

  // The tabs after the first are built once the screen has slid in, or when one
  // is needed sooner, and then stay.
  const areOthersNeeded = didScreenTransitionEnd || isSwiping || !isAddTab;
  const [areOthersMounted, setAreOthersMounted] = useState(areOthersNeeded);
  if (areOthersNeeded && !areOthersMounted) {
    setAreOthersMounted(true);
  }
  // Out of sight their rows render after everything else, so that adding a drink
  // doesn't wait for them.
  const deferredDetailsPanel = useDeferredValue(
    areOthersMounted ? detailsPanel : null,
  );
  const deferredEveryonePanel = useDeferredValue(
    areOthersMounted ? everyonePanel : null,
  );

  // Which ways a swipe can start. It stays as it is during one: a pan that is
  // changed under the finger could drop it.
  const canGoBack = activePosition > 0;
  const canGoOn = activePosition < lastPosition;
  const [swipeWays, setSwipeWays] = useState({canGoBack, canGoOn});
  if (
    !isSwiping &&
    (swipeWays.canGoBack !== canGoBack || swipeWays.canGoOn !== canGoOn)
  ) {
    setSwipeWays({canGoBack, canGoOn});
  }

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
  useLayoutEffect(() => {
    runOnUI(() => {
      'worklet';

      const hasSwitched = knownActivePosition.get() !== activePosition;
      knownActivePosition.set(activePosition);
      lastPositionNow.set(lastPosition);
      const resting = restingPosition.get();
      const pair = crossing.get();
      if (
        resting > lastPosition ||
        position.get() > lastPosition ||
        (pair && pair.high > lastPosition)
      ) {
        cancelAnimation(position);
        isFollowingFinger.set(false);
        crossing.set(null);
        restingPosition.set(activePosition);
        position.set(activePosition);
        return;
      }
      if (!hasSwitched || resting === activePosition) {
        return;
      }
      if (position.get() === resting) {
        crossing.set(
          Math.abs(activePosition - resting) > 1
            ? {
                low: Math.min(activePosition, resting),
                high: Math.max(activePosition, resting),
              }
            : null,
        );
      } else if (
        pair &&
        activePosition !== pair.low &&
        activePosition !== pair.high
      ) {
        // To the page it was going past. That one comes in where the lesser of
        // the two is, and the other stays where it is.
        const progress = (position.get() - pair.low) / (pair.high - pair.low);
        crossing.set(null);
        position.set(
          progress < 0.5 ? pair.low + progress : pair.high - 1 + progress,
        );
      }
      isFollowingFinger.set(false);
      restingPosition.set(activePosition);
      slideTo(position, activePosition, 0);
    })();
  }, [
    activePosition,
    crossing,
    isFollowingFinger,
    knownActivePosition,
    lastPosition,
    lastPositionNow,
    position,
    restingPosition,
  ]);

  /** @param settledPosition Where the swipe left the pager, if it had a say */
  const endSwipe = useCallback(
    (settledPosition?: number) => {
      swallowClickAfterDrag();
      setIsSwiping(false);
      if (settledPosition === undefined) {
        return;
      }
      onTabChange(getTabAt(settledPosition));
    },
    [onTabChange],
  );

  // The card's pan has no direction of its own: the stack asks for a
  // rightward one, but the gesture handler drops those settings, so the card
  // claims any drag after a few points, left ones too, and would cancel this
  // one. The two run together instead. This one starts only towards another
  // tab, so a right drag on Add moves the card and nothing else.
  const swipe = useMemo(() => {
    const pan = Gesture.Pan().enabled(isSwipeEnabled);
    if (swipeWays.canGoBack && swipeWays.canGoOn) {
      pan.activeOffsetX([-SWIPE_START_DISTANCE, SWIPE_START_DISTANCE]);
    } else {
      const way = swipeWays.canGoOn ? -1 : 1;
      pan
        .activeOffsetX(way * SWIPE_START_DISTANCE)
        .failOffsetX(-way * SWIPE_START_DISTANCE);
    }
    pan
      .failOffsetY([-SCROLL_START_DISTANCE, SCROLL_START_DISTANCE])
      .withTestId('session-tab-swipe')
      .onStart(() => {
        'worklet';

        isFollowingFinger.set(true);
        if (position.get() === restingPosition.get()) {
          crossing.set(null);
        }
        startPosition.set(position.get());
        runOnJS(setIsSwiping)(true);
      })
      .onUpdate(event => {
        'worklet';

        if (!isFollowingFinger.get() || width.get() <= 0) {
          return;
        }
        const {low, high} = getSwipeReach(
          restingPosition.get(),
          lastPositionNow.get(),
          crossing.get(),
        );
        // One width is one page, also where that's the page after the next.
        const step = crossing.get() ? high - low : 1;
        const start = startPosition.get();
        const dragged = start - (event.translationX / width.get()) * step;
        // It can be caught further away than that, on its way there.
        position.set(
          Math.min(
            Math.max(high, start),
            Math.max(Math.min(low, start), dragged),
          ),
        );
      })
      .onEnd((event, didSucceed) => {
        'worklet';

        if (!isFollowingFinger.get()) {
          runOnJS(endSwipe)();
          return;
        }
        isFollowingFinger.set(false);
        const reach = getSwipeReach(
          restingPosition.get(),
          lastPositionNow.get(),
          crossing.get(),
        );
        const step = crossing.get() ? reach.high - reach.low : 1;
        const velocityX = getReleaseVelocity(event.velocityX);
        if (didSucceed) {
          restingPosition.set(
            getSettledPosition(
              position.get(),
              restingPosition.get(),
              velocityX,
              reach,
            ),
          );
        }
        slideTo(
          position,
          restingPosition.get(),
          width.get() > 0 ? (-velocityX / width.get()) * step : 0,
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
    crossing,
    endSwipe,
    isFollowingFinger,
    isSwipeEnabled,
    lastPositionNow,
    position,
    restingPosition,
    startPosition,
    swipeBackRef,
    swipeWays.canGoBack,
    swipeWays.canGoOn,
    width,
  ]);

  const place = {position, crossing, width};
  return (
    <GestureDetector gesture={swipe} touchAction="pan-y">
      <View
        style={[styles.flex1, styles.overflowHidden]}
        onLayout={event => width.set(event.nativeEvent.layout.width)}
        testID="session-tab-pager">
        <SessionTabPanel
          page={getTabPosition(ADD)}
          isInFront={isAddTab}
          place={place}
          testID="session-add-tab">
          {addPanel}
        </SessionTabPanel>
        <SessionTabPanel
          page={getTabPosition(DETAILS)}
          isInFront={activeTab === DETAILS}
          place={place}>
          {isSwiping || activeTab === DETAILS
            ? detailsPanel
            : deferredDetailsPanel}
        </SessionTabPanel>
        {!!everyonePanel && (
          <SessionTabPanel
            page={getTabPosition(EVERYONE)}
            isInFront={activeTab === EVERYONE}
            place={place}
            testID="session-everyone-tab">
            {isSwiping || activeTab === EVERYONE
              ? everyonePanel
              : deferredEveryonePanel}
          </SessionTabPanel>
        )}
      </View>
    </GestureDetector>
  );
}

SessionTabPager.displayName = 'SessionTabPager';

export default SessionTabPager;
export type {SessionTabPagerProps};
