import React, {useMemo} from 'react';
import type {StyleProp, ViewStyle} from 'react-native';
import {View} from 'react-native';
import {
  Gesture,
  GestureDetector,
  PointerType,
} from 'react-native-gesture-handler';
import {runOnJS} from 'react-native-reanimated';
import useThemeStyles from '@hooks/useThemeStyles';
import getReleaseVelocity from '@libs/getReleaseVelocity';
import SwipeBackGestureContext from './SwipeBackGestureContext';

// A rightward swipe past this distance (px) — or faster than the velocity
// threshold — dismisses. Tuned alongside `activeOffsetX`/`failOffsetY` so the
// gesture coexists with a vertically-scrolling list underneath.
const SWIPE_DISTANCE_THRESHOLD = 80;
const SWIPE_VELOCITY_THRESHOLD = 500;

type SwipeBackGestureDetectorProps = {
  /** Invoked when the user completes a rightward swipe. When omitted the gesture
   *  stays inert, so the wrapped content behaves normally. */
  onSwipeBack?: () => void;

  /** Style for the gesture's host view. Defaults to filling the parent. */
  style?: StyleProp<ViewStyle>;

  children: React.ReactNode;
};

/**
 * Wraps content in a horizontal swipe-right-to-dismiss gesture.
 *
 * The Pan only activates on a clear horizontal drift and fails the moment a
 * vertical drift takes the lead, so a `FlashList`/`ScrollView` underneath keeps
 * every vertical pan. Shared by the fullscreen calendar, the day-overview
 * scroll and the list of your own sessions, so these transparent-modal screens
 * dismiss the same way. A sideways pager inside keeps the drags that start on
 * it, except where `SwipeBackThroughPager` lets this one through.
 */
function SwipeBackGestureDetector({
  onSwipeBack,
  style,
  children,
}: SwipeBackGestureDetectorProps) {
  const styles = useThemeStyles();
  const swipeBackGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(!!onSwipeBack)
        // Only a rightward drag is a candidate. One that went left first isn't,
        // however it ends: it may be a look at the next photo and back.
        .activeOffsetX(20)
        .failOffsetX(-20)
        .failOffsetY([-20, 20])
        .onEnd(e => {
          'worklet';

          // A browser clicks what a mouse drag started on, so a drag on a row
          // would go back and open the row.
          if (!onSwipeBack || e.pointerType === PointerType.MOUSE) {
            return;
          }
          if (
            e.translationX > SWIPE_DISTANCE_THRESHOLD ||
            getReleaseVelocity(e.velocityX) > SWIPE_VELOCITY_THRESHOLD
          ) {
            runOnJS(onSwipeBack)();
          }
        }),
    [onSwipeBack],
  );

  return (
    <GestureDetector gesture={swipeBackGesture}>
      <View style={style ?? styles.flex1}>
        <SwipeBackGestureContext.Provider value={swipeBackGesture}>
          {children}
        </SwipeBackGestureContext.Provider>
      </View>
    </GestureDetector>
  );
}

SwipeBackGestureDetector.displayName = 'SwipeBackGestureDetector';

export default SwipeBackGestureDetector;
