import React, {useEffect, useMemo} from 'react';
import type {ReactNode} from 'react';
import type {StyleProp, ViewStyle} from 'react-native';
import {View} from 'react-native';
import {Gesture, GestureDetector} from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import CONST from '@src/CONST';

/** How far left a row has to be dragged for letting go to remove it. */
const REMOVE_DISTANCE = 110;
/** A drag counts as a swipe once it has moved this far sideways... */
const SWIPE_START_DISTANCE = 10;
/** ...unless it moved this far up or down first, which is a scroll. */
const SCROLL_START_DISTANCE = 14;
const SETTLE_MS = 180;
/** A row whose removal did nothing slides back after this long. */
const RESTORE_DELAY_MS = 400;
/** A press this soon after a swipe ends is its own release, not a tap. */
const PRESS_AFTER_SWIPE_GUARD_MS = 250;
const FLASH_OPACITY = 0.3;
const FLASH_MS = 1400;

type SwipeToRemoveRowProps = {
  /** Called when the row is tapped */
  onPress: () => void;

  /** Called once the row has been swiped away */
  onRemove: () => void;

  /** What the strip behind the row says while it is being dragged */
  removeLabel: string;

  /** The row's accessible name */
  accessibilityLabel: string;

  /** Whether to draw attention to the row as it appears (a drink just added) */
  shouldFlash?: boolean;

  /** Styles for the row itself */
  style?: StyleProp<ViewStyle>;

  /** Test id of the row */
  testID?: string;

  children: ReactNode;
};

/**
 * A list row that opens on a tap and is removed by swiping it left.
 *
 * The swipe acts at once, with no second tap on a revealed button: whoever
 * calls this offers the undo. The drag only starts on a clear sideways move
 * and gives way to an up or down one, so the list under it still scrolls.
 * A screen reader or keyboard user cannot swipe; the row's tap target has to
 * lead somewhere the same removal is a button.
 */
function SwipeToRemoveRow({
  onPress,
  onRemove,
  removeLabel,
  accessibilityLabel,
  shouldFlash = false,
  style,
  testID,
  children,
}: SwipeToRemoveRowProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const translateX = useSharedValue(0);
  const rowWidth = useSharedValue(0);
  const flashOpacity = useSharedValue(0);
  // Above zero during a swipe and for a moment after it, to tell the swipe's
  // own release from a tap.
  const swipeGuard = useSharedValue(0);

  useEffect(() => {
    if (!shouldFlash) {
      return;
    }
    flashOpacity.set(
      withSequence(
        withTiming(FLASH_OPACITY, {duration: 0}),
        withTiming(0, {duration: FLASH_MS}),
      ),
    );
  }, [flashOpacity, shouldFlash]);

  const swipe = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX(-SWIPE_START_DISTANCE)
        .failOffsetX(SWIPE_START_DISTANCE)
        .failOffsetY([-SCROLL_START_DISTANCE, SCROLL_START_DISTANCE])
        .onStart(() => {
          'worklet';

          swipeGuard.set(1);
        })
        .onUpdate(event => {
          'worklet';

          translateX.set(Math.min(0, event.translationX));
        })
        .onEnd((event, didSucceed) => {
          'worklet';

          swipeGuard.set(
            withDelay(PRESS_AFTER_SWIPE_GUARD_MS, withTiming(0, {duration: 0})),
          );
          if (!didSucceed || event.translationX > -REMOVE_DISTANCE) {
            translateX.set(withTiming(0, {duration: SETTLE_MS}));
            return;
          }
          translateX.set(
            withSequence(
              withTiming(-rowWidth.get(), {duration: SETTLE_MS}, isFinished => {
                'worklet';

                if (isFinished) {
                  runOnJS(onRemove)();
                }
              }),
              // The row is gone by now. If removing it did nothing, it comes
              // back rather than leaving a hole.
              withDelay(RESTORE_DELAY_MS, withTiming(0, {duration: SETTLE_MS})),
            ),
          );
        }),
    [onRemove, rowWidth, swipeGuard, translateX],
  );

  // Opaque only while it is dragged, to cover the strip behind it. At rest the
  // row shows what it lies on, which in a sheet can be glass.
  const rowStyle = useAnimatedStyle(() => ({
    transform: [{translateX: translateX.get()}],
    backgroundColor: translateX.get() < 0 ? theme.appBG : theme.transparent,
  }));
  // The strip sits behind the row at all times; hidden until the row moves, so
  // a row dimmed by a press or a hover does not let it show through.
  const stripStyle = useAnimatedStyle(() => ({
    opacity: translateX.get() < 0 ? 1 : 0,
  }));
  const flashStyle = useAnimatedStyle(() => ({opacity: flashOpacity.get()}));

  return (
    <View
      style={styles.overflowHidden}
      onLayout={event => rowWidth.set(event.nativeEvent.layout.width)}>
      {/* Shown to a finger mid-swipe only. A screen reader would otherwise
          read it out on every row, where it does nothing. */}
      <Animated.View
        aria-hidden
        style={[styles.swipeRowStrip, styles.pointerEventsNone, stripStyle]}>
        <Text style={styles.swipeRowStripText}>{removeLabel}</Text>
      </Animated.View>
      <GestureDetector gesture={swipe} touchAction="pan-y">
        <Animated.View style={rowStyle}>
          <PressableWithFeedback
            accessibilityLabel={accessibilityLabel}
            accessibilityRole={CONST.ROLE.BUTTON}
            onPress={() => {
              if (swipeGuard.get() > 0) {
                return;
              }
              onPress();
            }}
            style={style}
            testID={testID}>
            {children}
          </PressableWithFeedback>
          <Animated.View
            style={[styles.swipeRowFlash, styles.pointerEventsNone, flashStyle]}
          />
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

SwipeToRemoveRow.displayName = 'SwipeToRemoveRow';

export default SwipeToRemoveRow;
export type {SwipeToRemoveRowProps};
