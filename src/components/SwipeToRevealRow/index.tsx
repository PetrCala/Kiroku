import type {ReactNode} from 'react';
import React, {useCallback, useEffect, useMemo, useState} from 'react';
import type {
  AccessibilityActionEvent,
  StyleProp,
  ViewStyle,
} from 'react-native';
import {StyleSheet, View} from 'react-native';
import {Gesture, GestureDetector} from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {
  PressableWithFeedback,
  PressableWithoutFeedback,
} from '@components/Pressable';
import Text from '@components/Text';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useStyleUtils from '@hooks/useStyleUtils';
import getReleaseVelocity from '@libs/getReleaseVelocity';
import CONST from '@src/CONST';
import type IconAsset from '@src/types/utils/IconAsset';
import {
  closeOpenSwipeRow,
  forgetOpenSwipeRow,
  setOpenSwipeRow,
} from './openSwipeRow';

/** What one button takes up, with the gap before it. */
const ACTION_WIDTH = 72 + 8;
/** A drag counts as a swipe once it has moved this far sideways... */
const SWIPE_START_DISTANCE = 10;
/** ...unless it moved this far up or down first, which is a scroll. */
const SCROLL_START_DISTANCE = 14;
/** How much of its speed a swipe keeps when it's let go, in seconds. */
const FLING_SECONDS = 0.1;
const SETTLE_MS = 180;
/** A press this soon after a swipe ends is its own release, not a tap. */
const PRESS_AFTER_SWIPE_GUARD_MS = 250;
const ACTION_ICON_SIZE = 18;
const MENU_ICON_SIZE = 16;

type RevealedAction = {
  /** Tells the actions of one row apart */
  name: string;

  /** What the button says, and what a screen reader offers on the row */
  label: string;

  icon: IconAsset;

  backgroundColor: string;

  /** The colour of the icon and the label */
  color: string;

  onPress: () => void;

  testID?: string;
};

type SwipeToRevealRowProps = {
  /** What the row shows. A list that reuses the row for something else has to
   *  change it, so that the new content doesn't come up swiped aside. */
  rowID: string;

  /** Called when the row is tapped */
  onPress: () => void;

  /** Called when the row is held */
  onLongPress?: () => void;

  /** The buttons a swipe to the left uncovers. Without any there's no swipe. */
  actions: RevealedAction[];

  /** Opens the row's menu. Without it there's no "more" button. */
  onMenuPress?: () => void;

  /** The "more" button's accessible name */
  menuLabel?: string;

  /** The row's accessible name */
  accessibilityLabel: string;

  /** Styles for the row itself */
  style?: StyleProp<ViewStyle>;

  /** Styles for the place the row has in its list, such as its margins */
  containerStyle?: StyleProp<ViewStyle>;

  testID?: string;

  children: ReactNode;
};

/**
 * A list row that opens on a tap and uncovers its buttons when it's dragged
 * left. However far it's dragged, nothing happens until a button is tapped.
 *
 * A swipe is easy to miss, so everything behind it has to be reachable in plain
 * sight too: that's what the row's own menu is for. A screen reader gets the
 * buttons as actions of the row.
 *
 * The drag only starts on a clear move to the left. It gives way to an up or
 * down one, so the list scrolls, and to one to the right, which may be the
 * swipe that goes back. While the buttons are out, a drag to the right puts
 * them away instead.
 */
function SwipeToRevealRow({
  rowID,
  onPress,
  onLongPress,
  actions,
  onMenuPress,
  menuLabel = '',
  accessibilityLabel,
  style,
  containerStyle,
  testID,
  children,
}: SwipeToRevealRowProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const actionsWidth = actions.length * ACTION_WIDTH;
  const translateX = useSharedValue(0);
  const dragStartX = useSharedValue(0);
  // Above zero during a swipe and for a moment after it, to tell the swipe's
  // own release from a tap. Only a browser reports both.
  const swipeGuard = useSharedValue(0);
  const [isOpen, setIsOpen] = useState(false);
  // The buttons are there only while they can be seen. Most rows are never
  // swiped, and a screen reader must not find them beside the row.
  const [areActionsMounted, setAreActionsMounted] = useState(false);

  const settle = useCallback(
    (shouldOpen: boolean) => {
      setIsOpen(shouldOpen);
      translateX.set(
        withTiming(
          shouldOpen ? -actionsWidth : 0,
          {duration: SETTLE_MS},
          isFinished => {
            'worklet';

            if (isFinished && !shouldOpen) {
              runOnJS(setAreActionsMounted)(false);
            }
          },
        ),
      );
    },
    [actionsWidth, translateX],
  );
  const close = useCallback(() => settle(false), [settle]);

  /** Put the row back without showing it, when it's about to go away. */
  const reset = useCallback(() => {
    translateX.set(0);
    setIsOpen(false);
    setAreActionsMounted(false);
  }, [translateX]);

  const startSwipe = useCallback(() => {
    setAreActionsMounted(true);
    setOpenSwipeRow(close);
  }, [close]);

  useEffect(
    () => () => {
      forgetOpenSwipeRow(close);
      reset();
    },
    [rowID, close, reset],
  );

  const swipe = useMemo(() => {
    const pan = Gesture.Pan()
      .enabled(actionsWidth > 0)
      .failOffsetY([-SCROLL_START_DISTANCE, SCROLL_START_DISTANCE]);
    if (isOpen) {
      pan.activeOffsetX([-SWIPE_START_DISTANCE, SWIPE_START_DISTANCE]);
    } else {
      pan
        .activeOffsetX(-SWIPE_START_DISTANCE)
        .failOffsetX(SWIPE_START_DISTANCE);
    }
    return pan
      .onStart(() => {
        'worklet';

        swipeGuard.set(1);
        dragStartX.set(translateX.get());
        runOnJS(startSwipe)();
      })
      .onUpdate(event => {
        'worklet';

        translateX.set(
          Math.min(
            0,
            Math.max(-actionsWidth, dragStartX.get() + event.translationX),
          ),
        );
      })
      .onEnd((event, didSucceed) => {
        'worklet';

        swipeGuard.set(
          withDelay(PRESS_AFTER_SWIPE_GUARD_MS, withTiming(0, {duration: 0})),
        );
        const restingX =
          translateX.get() +
          getReleaseVelocity(event.velocityX) * FLING_SECONDS;
        runOnJS(settle)(didSucceed ? restingX < -actionsWidth / 2 : isOpen);
      });
  }, [
    actionsWidth,
    dragStartX,
    isOpen,
    settle,
    startSwipe,
    swipeGuard,
    translateX,
  ]);

  const rowStyle = useAnimatedStyle(() => ({
    transform: [{translateX: translateX.get()}],
  }));
  const actionsStyle = useAnimatedStyle(() => ({
    transform: [{translateX: actionsWidth + translateX.get()}],
  }));

  const unlessSwiped = (handler: () => void) => () => {
    if (swipeGuard.get() > 0) {
      return;
    }
    handler();
  };
  const onAccessibilityAction = ({nativeEvent}: AccessibilityActionEvent) =>
    actions.find(({name}) => name === nativeEvent.actionName)?.onPress();

  return (
    <View style={containerStyle}>
      {areActionsMounted ? (
        <Animated.View style={[styles.swipeRevealActions, actionsStyle]}>
          {actions.map(action => (
            <PressableWithFeedback
              key={action.name}
              accessibilityLabel={action.label}
              accessibilityRole={CONST.ROLE.BUTTON}
              onPress={() => {
                reset();
                action.onPress();
              }}
              style={[
                styles.swipeRevealAction,
                StyleUtils.getBackgroundColorStyle(action.backgroundColor),
              ]}
              testID={action.testID}>
              <Icon
                src={action.icon}
                fill={action.color}
                width={ACTION_ICON_SIZE}
                height={ACTION_ICON_SIZE}
              />
              <Text
                style={[
                  styles.swipeRevealActionText,
                  StyleUtils.getTextColorStyle(action.color),
                ]}
                numberOfLines={1}>
                {action.label}
              </Text>
            </PressableWithFeedback>
          ))}
        </Animated.View>
      ) : null}
      <GestureDetector gesture={swipe} touchAction="pan-y">
        <Animated.View style={rowStyle}>
          <PressableWithFeedback
            accessibilityLabel={accessibilityLabel}
            accessibilityRole={CONST.ROLE.BUTTON}
            accessibilityActions={actions.map(({name, label}) => ({
              name,
              label,
            }))}
            onAccessibilityAction={onAccessibilityAction}
            onPress={unlessSwiped(onPress)}
            onLongPress={onLongPress ? unlessSwiped(onLongPress) : undefined}
            style={style}
            testID={testID}>
            {children}
          </PressableWithFeedback>
          {/* Over the row, not inside it: a button within a button is lost on
              a screen reader. */}
          {!!onMenuPress && (
            <PressableWithoutFeedback
              accessibilityLabel={menuLabel}
              accessibilityRole={CONST.ROLE.BUTTON}
              onPress={unlessSwiped(onMenuPress)}
              style={styles.sessionRowMenuButton}
              testID={testID ? `${testID}-menu` : undefined}>
              <Icon
                src={KirokuIcons.ThreeDots}
                fill={theme.icon}
                width={MENU_ICON_SIZE}
                height={MENU_ICON_SIZE}
              />
            </PressableWithoutFeedback>
          )}
          {/* While the buttons are out, a tap on the rest of the row only puts
              them away. */}
          {isOpen ? (
            <PressableWithoutFeedback
              accessible={false}
              aria-hidden
              tabIndex={-1}
              onPress={unlessSwiped(closeOpenSwipeRow)}
              style={StyleSheet.absoluteFill}
              testID={testID ? `${testID}-close` : undefined}
            />
          ) : null}
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

SwipeToRevealRow.displayName = 'SwipeToRevealRow';

export default SwipeToRevealRow;
export type {RevealedAction, SwipeToRevealRowProps};
