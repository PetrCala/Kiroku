import React, {useEffect} from 'react';
import type {SharedValue} from 'react-native-reanimated';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import Text from '@components/Text';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import variables from '@styles/variables';
import type {DrinkKey} from '@src/types/onyx';
import RecapDrinkIcon from './RecapDrinkIcon';

const MOVE_MS = 320;
const FADE_MS = 200;
const CURRENT_MS = 240;
const DROP_MS = 420;

/** How big a mark is against its full size as it becomes a dot, and as it drops in */
const DOT_SCALE = 0.25;
const DROP_SCALE = 1.5;

const DROP_OPACITY = 0.2;

// Arrive and settle, and travel: the prototype's two curves.
const ARRIVE = [0.2, 0.7, 0.2, 1] as const;
const settle = Easing.bezierFn(...ARRIVE);
const travel = Easing.bezierFn(0.6, 0, 0.2, 1);

/** How a mark comes in, when it wasn't there before or takes in a new drink. */
type LineMarkArrival = {
  id: string;

  /** The point it drops from, in the line's own coordinates. Without one it fades in. */
  from?: {x: number; y: number};
};

/** What draws a logged mark during the opening, in place of its own transitions. */
type LineMarkOpening = {
  /** Milliseconds since the opening began */
  time: SharedValue<number>;

  /** When the clock gets to this mark, in ms */
  hit: number;

  /** How long the opening takes, in ms */
  duration: number;

  /** The first mark stays whole. The others shrink to their dots. */
  staysWhole: boolean;
};

type LineMarkProps = {
  /** Its middle on the line, in points */
  x: number;
  width: number;
  size: number;
  iconSize: number;
  isSmall: boolean;

  /** Added in the recap: a dashed ring instead of a disc */
  isAdded?: boolean;

  /** The drink whose icon it shows. Without one it shows `label`. */
  drinkKey?: DrinkKey;
  label?: string;

  isDot: boolean;
  isCurrent?: boolean;

  /** How long it waits before it turns whole or into a dot, in ms */
  delay?: number;

  arrival?: LineMarkArrival;

  /** Whether it's on its way into a pill, where it's gone */
  isLeaving?: boolean;

  isReducedMotion: boolean;
  opening?: LineMarkOpening;
  testID?: string;
};

/** How far `time` is from `start` to `end`, from 0 to 1. */
function getProgress(time: number, start: number, end: number): number {
  'worklet';

  return Math.max(0, Math.min(1, (time - start) / (end - start)));
}

function mix(from: number, to: number, progress: number): number {
  'worklet';

  return from + (to - from) * progress;
}

/** A mark in the opening: it lights up as the clock gets to it, then shrinks to its dot. */
function getOpeningFrame(
  time: number,
  hit: number,
  duration: number,
  staysWhole: boolean,
): {disc: number; scale: number; dot: number} {
  'worklet';

  const lit = getProgress(time, hit - 50, hit + 70);
  const grown = settle(getProgress(time, hit - 50, hit + 200));
  const shrunk = staysWhole
    ? 0
    : travel(
        getProgress(
          time,
          Math.min(hit + 240, duration - 180),
          Math.min(hit + 580, duration - 40),
        ),
      );
  const dot = getProgress(shrunk, 0.55, 1);
  return {
    disc: lit * (1 - dot),
    scale: mix(0.6 + 0.4 * grown, DOT_SCALE, shrunk),
    dot,
  };
}

// Fades run with reduced motion too: they're what's left of the motion then.
function fadeTo(opacity: number, duration: number, delay = 0): number {
  return withDelay(
    delay,
    withTiming(opacity, {duration, reduceMotion: ReduceMotion.Never}),
    ReduceMotion.Never,
  );
}

function moveTo(value: number, duration: number, delay = 0): number {
  return withDelay(
    delay,
    withTiming(value, {duration, easing: Easing.bezier(...ARRIVE)}),
  );
}

/**
 * A mark on the line of the evening: a disc with a drink's icon or a number,
 * or the dot it shrinks to while the night hasn't got to it.
 *
 * The disc's own values carry it through the walk. During the opening it's
 * drawn from the opening's time instead, and both agree on the last frame.
 */
function LineMark({
  x,
  width,
  size,
  iconSize,
  isSmall,
  isAdded = false,
  drinkKey,
  label,
  isDot,
  isCurrent = false,
  delay = 0,
  arrival,
  isLeaving = false,
  isReducedMotion,
  opening,
  testID,
}: LineMarkProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();

  const position = useSharedValue(x);
  const wholeOpacity = useSharedValue(isDot ? 0 : 1);
  const wholeScale = useSharedValue(isDot ? 0 : 1);
  const currentOpacity = useSharedValue(isCurrent ? 1 : 0);
  const presence = useSharedValue(1);
  const arrived = useSharedValue(arrival ? 0 : 1);
  const arrivalPoint = useSharedValue(arrival?.from);

  useEffect(() => {
    position.set(isReducedMotion ? x : moveTo(x, MOVE_MS));
  }, [isReducedMotion, position, x]);

  useEffect(() => {
    const target = isDot ? 0 : 1;
    const wait = isReducedMotion ? 0 : delay;
    wholeOpacity.set(fadeTo(target, FADE_MS, wait));
    wholeScale.set(isReducedMotion ? target : moveTo(target, MOVE_MS, wait));
  }, [delay, isDot, isReducedMotion, wholeOpacity, wholeScale]);

  useEffect(() => {
    currentOpacity.set(fadeTo(isCurrent ? 1 : 0, CURRENT_MS));
  }, [currentOpacity, isCurrent]);

  useEffect(() => {
    presence.set(fadeTo(isLeaving ? 0 : 1, CURRENT_MS));
  }, [isLeaving, presence]);

  useEffect(() => {
    if (!arrival) {
      return;
    }
    arrivalPoint.set(arrival.from);
    arrived.set(0);
    arrived.set(arrival.from ? moveTo(1, DROP_MS) : fadeTo(1, FADE_MS));
  }, [arrival, arrivalPoint, arrived]);

  const markStyle = useAnimatedStyle(() => {
    const progress = arrived.get();
    const from = arrivalPoint.get();
    const currentX = position.get();
    const away = from ? 1 - progress : 0;
    return {
      opacity:
        presence.get() * (from ? mix(DROP_OPACITY, 1, progress) : progress),
      transform: [
        {
          translateX:
            currentX - width / 2 + (from ? (from.x - currentX) * away : 0),
        },
        {translateY: from ? (from.y - variables.recapLineCenter) * away : 0},
        {scale: mix(1, DROP_SCALE, away)},
      ],
    };
  });

  const time = opening?.time;
  const hit = opening?.hit ?? 0;
  const duration = opening?.duration ?? 0;
  const staysWhole = !!opening?.staysWhole;
  // An added mark is only ever faded, and so is every mark with reduced motion.
  const isScaled = !isAdded && !isReducedMotion;

  const discStyle = useAnimatedStyle(() => {
    if (time) {
      const frame = getOpeningFrame(time.get(), hit, duration, staysWhole);
      return {opacity: frame.disc, transform: [{scale: frame.scale}]};
    }
    return {
      opacity: wholeOpacity.get(),
      transform: [{scale: isScaled ? mix(DOT_SCALE, 1, wholeScale.get()) : 1}],
    };
  });
  const currentStyle = useAnimatedStyle(() => ({
    opacity: time ? 1 : currentOpacity.get(),
  }));
  const dotStyle = useAnimatedStyle(() => ({
    opacity: time
      ? getOpeningFrame(time.get(), hit, duration, staysWhole).dot
      : 1 - wholeOpacity.get(),
  }));

  const renderContent = (color: string) =>
    drinkKey ? (
      <RecapDrinkIcon drinkKey={drinkKey} size={iconSize} fill={color} />
    ) : (
      <Text
        style={[
          styles.recapMarkText,
          isSmall && styles.recapMarkTextSmall,
          StyleUtils.getColorStyle(color),
        ]}
        numberOfLines={1}>
        {label}
      </Text>
    );

  return (
    <Animated.View
      testID={testID}
      style={[styles.recapMark(width, size), markStyle]}>
      <Animated.View
        style={[
          styles.recapMarkDisc,
          isAdded && styles.recapMarkDiscAdded,
          isAdded && isSmall && styles.recapMarkDiscAddedSmall,
          discStyle,
        ]}>
        {renderContent(isAdded ? theme.recapAccent : theme.text)}
        {!isAdded && (
          <Animated.View
            style={[
              styles.recapMarkDisc,
              styles.recapMarkDiscCurrent,
              currentStyle,
            ]}>
            {renderContent(theme.textOnBrand)}
          </Animated.View>
        )}
      </Animated.View>
      <Animated.View
        style={[
          styles.recapMarkDot,
          isAdded && styles.recapMarkDotAdded,
          dotStyle,
        ]}
      />
    </Animated.View>
  );
}

LineMark.displayName = 'LineMark';

export type {LineMarkArrival, LineMarkOpening, LineMarkProps};
export {getProgress, moveTo, fadeTo, CURRENT_MS, MOVE_MS};
export default LineMark;
