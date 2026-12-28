import React, {useEffect, useState} from 'react';
import type {ReactNode} from 'react';
import type {StyleProp, ViewStyle} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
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
};

function FadingIn({
  children,
  style,
}: Pick<HandoverContentProps, 'children' | 'style'>) {
  const opacity = useSharedValue(0);
  const animatedStyle = useAnimatedStyle(() => ({opacity: opacity.get()}));
  useEffect(() => {
    opacity.set(withTiming(1, FADE_CONFIG));
  }, [opacity]);

  return (
    <Animated.View style={[style, animatedStyle]}>{children}</Animated.View>
  );
}

/**
 * The content of a hand-over, or one row of it in a list. Mount it once there
 * is something to show: it fades in if that's while the skeleton fades out, and
 * is plain otherwise, such as for a row that comes later.
 */
function HandoverContent({children, phase, style}: HandoverContentProps) {
  // Kept as it was at first. Changing it would mount the content again.
  const [isFadedIn] = useState(phase === 'fading');

  return isFadedIn ? <FadingIn style={style}>{children}</FadingIn> : children;
}

HandoverContent.displayName = 'HandoverContent';

export default HandoverContent;
