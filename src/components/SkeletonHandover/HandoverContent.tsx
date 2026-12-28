import React, {useEffect, useState} from 'react';
import type {ReactNode} from 'react';
import type {StyleProp, ViewStyle} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import FADE_CONFIG from './fadeConfig';
import type {HandoverPhase} from './useSkeletonHandover';

type HandoverContentProps = {
  children: ReactNode;

  /** From `useSkeletonHandover` */
  phase: HandoverPhase;

  /** For the view that fades in, which is around the content only if it does */
  style?: StyleProp<ViewStyle>;

  /**
   * Fade in whatever the phase, after this many milliseconds: for a row that
   * comes to a list which is already showing, once the others make room.
   */
  arrivalDelay?: number;
};

function FadingIn({
  children,
  style,
  delay,
}: Pick<HandoverContentProps, 'children' | 'style'> & {delay: number}) {
  const opacity = useSharedValue(0);
  const animatedStyle = useAnimatedStyle(() => ({opacity: opacity.get()}));
  useEffect(() => {
    const fade = withTiming(1, FADE_CONFIG);
    opacity.set(delay > 0 ? withDelay(delay, fade) : fade);
  }, [opacity, delay]);

  return (
    <Animated.View style={[style, animatedStyle]}>{children}</Animated.View>
  );
}

/**
 * The content of a hand-over, or one row of it in a list. Mount it once there
 * is something to show: it fades in if that's while the skeleton fades out or
 * the row is said to arrive, and is plain otherwise, such as for a row that
 * comes with a later page.
 */
function HandoverContent({
  children,
  phase,
  style,
  arrivalDelay,
}: HandoverContentProps) {
  // Kept as they were at first. Changing them would mount the content again,
  // or start the fade over.
  const [isFadedIn] = useState(
    phase === 'fading' || arrivalDelay !== undefined,
  );
  const [delay] = useState(arrivalDelay ?? 0);

  return isFadedIn ? (
    <FadingIn style={style} delay={delay}>
      {children}
    </FadingIn>
  ) : (
    children
  );
}

HandoverContent.displayName = 'HandoverContent';

export default HandoverContent;
