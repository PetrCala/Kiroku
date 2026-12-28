import React, {useEffect} from 'react';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import useThemeStyles from '@hooks/useThemeStyles';
import {
  HIGHLIGHT_FADE_CONFIG,
  HIGHLIGHT_HOLD,
  HIGHLIGHT_OPACITY,
} from './feedArrival';

/**
 * The highlight on a card that has just arrived in the feed: a wash of the
 * app's colour over the card, which stays for a moment and then fades away.
 * It goes after the card, inside whatever is around the card's row.
 */
function SessionFeedArrivalHighlight() {
  const styles = useThemeStyles();
  const opacity = useSharedValue(HIGHLIGHT_OPACITY);
  const animatedStyle = useAnimatedStyle(() => ({opacity: opacity.get()}));
  useEffect(() => {
    // With Reduce Motion on, a delay is skipped unless it says otherwise.
    opacity.set(
      withDelay(
        HIGHLIGHT_HOLD,
        withTiming(0, HIGHLIGHT_FADE_CONFIG),
        ReduceMotion.Never,
      ),
    );
  }, [opacity]);

  return (
    <Animated.View
      style={[
        styles.sessionFeedArrivalHighlight,
        styles.pointerEventsNone,
        animatedStyle,
      ]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      testID="session-feed-arrival-highlight"
    />
  );
}

SessionFeedArrivalHighlight.displayName = 'SessionFeedArrivalHighlight';

export default SessionFeedArrivalHighlight;
