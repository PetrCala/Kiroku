import React, {useCallback, useContext, useMemo} from 'react';
import type {ReactNode} from 'react';
import {Platform, View} from 'react-native';
import {Gesture, GestureDetector} from 'react-native-gesture-handler';
import {useFocusEffect, useNavigation} from '@react-navigation/native';
import type {
  NavigationProp,
  ParamListBase,
  Route,
} from '@react-navigation/native';
import useThemeStyles from '@hooks/useThemeStyles';
import {hasPoppableInnerStack} from '@libs/Navigation/AppNavigator/getRootNavigatorScreenOptions';
import RightModalSwipeBackContext from '@libs/Navigation/AppNavigator/RightModalSwipeBackContext';
import CONST from '@src/CONST';
import NAVIGATORS from '@src/NAVIGATORS';
import type {SessionTab} from './SessionTabs';

/**
 * A drag counts as a swipe between the tabs once it has moved this far
 * sideways. Twice the distance a drink row needs, so a left drag that starts
 * on a row is the row's, and removes the drink.
 */
const SWIPE_START_DISTANCE = 20;
/** ...unless it moved this far up or down first, which is a scroll or a turn of the wheel. */
const SCROLL_START_DISTANCE = 20;
/** Letting go past this distance, or faster than the speed below, switches the tab. */
const SWITCH_DISTANCE = 60;
const SWITCH_VELOCITY = 500;

type NestedState = Parameters<typeof hasPoppableInnerStack>[0];

type SessionTabSwipeAreaProps = {
  /** The tab on screen */
  activeTab: SessionTab;

  /** Called with the tab a swipe moved to */
  onTabChange: (tab: SessionTab) => void;

  children: ReactNode;
};

/**
 * The tab a finished horizontal swipe moves to, or null when it moves nowhere.
 *
 * Left goes from Add to Details, right from Details back to Add. Right on
 * the Add tab is not a tab change: on iOS the screen's own card swipe takes
 * it there and goes back home.
 */
function getSwipedTab(
  activeTab: SessionTab,
  translationX: number,
  velocityX: number,
): SessionTab | null {
  const isLeft =
    translationX < 0 &&
    (translationX < -SWITCH_DISTANCE || velocityX < -SWITCH_VELOCITY);
  const isRight =
    translationX > 0 &&
    (translationX > SWITCH_DISTANCE || velocityX > SWITCH_VELOCITY);
  if (isLeft && activeTab === CONST.SESSION.SCREEN_TABS.ADD) {
    return CONST.SESSION.SCREEN_TABS.DETAILS;
  }
  if (isRight && activeTab === CONST.SESSION.SCREEN_TABS.DETAILS) {
    return CONST.SESSION.SCREEN_TABS.ADD;
  }
  return null;
}

/**
 * The navigation of the right-hand modal the session screen sits in, whose
 * card swipes back home, and that modal's route.
 */
function findRightModal(navigation: NavigationProp<ParamListBase>) {
  let current = navigation.getParent<NavigationProp<ParamListBase>>();
  while (current) {
    const state = current.getState();
    const route = state?.routes[state.index] as
      | (Route<string> & {state?: NestedState})
      | undefined;
    if (route?.name === NAVIGATORS.RIGHT_MODAL_NAVIGATOR) {
      return {navigation: current, route};
    }
    current = current.getParent<NavigationProp<ParamListBase>>();
  }
  return undefined;
}

/**
 * Lets a sideways swipe switch the session screen's tabs.
 *
 * On iOS a right swipe anywhere on the modal's card goes back home, and it
 * arms after a few points, before anything inside the screen can claim the
 * drag. That is what the Add tab wants. On the Details tab a right swipe goes
 * back to Add instead, so the card's swipe is switched off while Details is
 * up, and back on, by the same rule the navigator uses, when Add returns.
 * While the screen is covered (a sub-screen pushed on it) the card swipe stays
 * off, as it would be with an inner card to pop.
 */
function SessionTabSwipeArea({
  activeTab,
  onTabChange,
  children,
}: SessionTabSwipeAreaProps) {
  const styles = useThemeStyles();
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const isAddTab = activeTab === CONST.SESSION.SCREEN_TABS.ADD;
  const swipeBackRef = useContext(RightModalSwipeBackContext);

  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'ios') {
        return;
      }
      const rightModal = findRightModal(navigation);
      if (!rightModal) {
        return;
      }
      rightModal.navigation.setOptions({
        gestureEnabled:
          isAddTab && !hasPoppableInnerStack(rightModal.route.state),
      });
      return () => rightModal.navigation.setOptions({gestureEnabled: false});
    }, [isAddTab, navigation]),
  );

  // Nothing follows the finger, so the gesture's callbacks run on the JS
  // thread and switch the tab directly.
  //
  // The card's pan has no direction of its own: the stack asks for a
  // rightward one, but the gesture handler drops those settings, so the card
  // claims any drag after a few points, left ones too, and would cancel this
  // one. The two run together instead. A left drag cannot move the card, so
  // it only switches the tab, and a right drag on Add moves the card and
  // nothing else.
  const swipe = useMemo(() => {
    const pan = Gesture.Pan()
      .runOnJS(true)
      .activeOffsetX([-SWIPE_START_DISTANCE, SWIPE_START_DISTANCE])
      .failOffsetY([-SCROLL_START_DISTANCE, SCROLL_START_DISTANCE])
      .onEnd((event, didSucceed) => {
        if (!didSucceed) {
          return;
        }
        const tab = getSwipedTab(
          activeTab,
          event.translationX,
          event.velocityX,
        );
        if (tab) {
          onTabChange(tab);
        }
      });
    if (swipeBackRef && typeof swipeBackRef === 'object') {
      return pan.simultaneousWithExternalGesture(
        swipeBackRef as React.RefObject<React.ComponentType | undefined>,
      );
    }
    return pan;
  }, [activeTab, onTabChange, swipeBackRef]);

  return (
    <GestureDetector gesture={swipe} touchAction="pan-y">
      <View style={styles.flex1} testID="session-tab-swipe-area">
        {children}
      </View>
    </GestureDetector>
  );
}

SessionTabSwipeArea.displayName = 'SessionTabSwipeArea';

export default SessionTabSwipeArea;
export {getSwipedTab};
export type {SessionTabSwipeAreaProps};
