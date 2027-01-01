import React, {useEffect, useRef} from 'react';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Text from '@components/Text';
import useThemeStyles from '@hooks/useThemeStyles';

const POP_FROM = 0.4;
const POP_MS = 280;

type DrinkButtonCountProps = {
  /** How many drinks of the type the session has */
  count: number;

  /** The larger pill of the tiles */
  isLarge?: boolean;

  testID?: string;
};

/**
 * How many of a drink there are, in a yellow pill beside the plus that adds one.
 * It isn't there at zero, and pops when the number changes.
 */
function DrinkButtonCount({
  count,
  isLarge = false,
  testID,
}: DrinkButtonCountProps) {
  const styles = useThemeStyles();
  const isReducedMotion = useReducedMotion();
  const scale = useSharedValue(1);
  const poppedFor = useRef(count);

  useEffect(() => {
    if (poppedFor.current === count) {
      return;
    }
    poppedFor.current = count;
    if (isReducedMotion) {
      return;
    }
    scale.set(
      withSequence(
        withTiming(POP_FROM, {duration: 0}),
        withTiming(1, {
          duration: POP_MS,
          easing: Easing.bezier(0.2, 1.6, 0.4, 1),
        }),
      ),
    );
  }, [count, isReducedMotion, scale]);

  const popStyle = useAnimatedStyle(() => ({
    transform: [{scale: scale.get()}],
  }));

  if (count === 0) {
    return null;
  }

  return (
    <Animated.View
      style={[
        styles.drinkButtonCount,
        isLarge && styles.drinkButtonCountLarge,
        popStyle,
      ]}>
      <Text
        style={[
          styles.drinkButtonCountText,
          isLarge && styles.drinkButtonCountTextLarge,
        ]}
        testID={testID}>
        {count}
      </Text>
    </Animated.View>
  );
}

DrinkButtonCount.displayName = 'DrinkButtonCount';

export default DrinkButtonCount;
export type {DrinkButtonCountProps};
