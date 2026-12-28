import React, {useEffect} from 'react';
import type {ReactNode} from 'react';
import {View} from 'react-native';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import useThemeStyles from '@hooks/useThemeStyles';
import FADE_CONFIG from './fadeConfig';
import type {SkeletonHandoverState} from './useSkeletonHandover';

type HandoverSkeletonProps = SkeletonHandoverState & {
  children: ReactNode;

  testID?: string;
};

/**
 * The skeleton of a hand-over. While loading it takes its place like any other
 * view. Then it lies over the content, at the top of the view around it, and
 * fades out. That view has to start where the content does.
 */
function HandoverSkeleton({
  children,
  phase,
  onFaded,
  testID,
}: HandoverSkeletonProps) {
  const styles = useThemeStyles();
  const isFading = phase === 'fading';
  const opacity = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({opacity: opacity.get()}));
  useEffect(() => {
    if (!isFading) {
      opacity.set(1);
      return;
    }
    opacity.set(
      withTiming(0, FADE_CONFIG, finished => {
        'worklet';

        if (finished) {
          runOnJS(onFaded)();
        }
      }),
    );
  }, [isFading, opacity, onFaded]);

  if (phase === 'done') {
    return null;
  }

  return (
    <View
      style={
        isFading
          ? [styles.skeletonHandoverFading, styles.pointerEventsNone]
          : undefined
      }
      accessibilityElementsHidden={isFading}
      importantForAccessibility={isFading ? 'no-hide-descendants' : 'auto'}
      aria-hidden={isFading}
      testID={testID}>
      <Animated.View style={animatedStyle}>{children}</Animated.View>
    </View>
  );
}

HandoverSkeleton.displayName = 'HandoverSkeleton';

export default HandoverSkeleton;
