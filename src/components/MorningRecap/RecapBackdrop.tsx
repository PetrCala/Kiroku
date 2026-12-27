import React from 'react';
import {StyleSheet, View} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import type {SharedValue} from 'react-native-reanimated';
import Animated, {useAnimatedStyle} from 'react-native-reanimated';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';

/** Where the night has faded into the app's background, from the top */
const NIGHT_LOCATIONS = [0, 0.48];

/** How strong the morning is on its way down */
const DAWN_STOPS = [
  {location: 0, opacity: 1},
  {location: 0.3, opacity: 0.42},
  {location: 0.66, opacity: 0},
];

type RecapBackdropProps = {
  /**
   * How much of the morning sky shows over the night, from 0 to 1. A shared
   * value, so the opening can fade it without a render.
   */
  dawn?: number | SharedValue<number>;
};

/** The sky behind the recap: the night, and the morning it opens in over it. */
function RecapBackdrop({dawn = 0}: RecapBackdropProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const dawnStyle = useAnimatedStyle(() => ({
    opacity: typeof dawn === 'number' ? dawn : dawn.get(),
  }));

  // Both gradients stay empty. On iOS, one with padding or children draws
  // them in the wrong place.
  return (
    <View style={[StyleSheet.absoluteFill, styles.pointerEventsNone]}>
      <LinearGradient
        colors={[theme.recapNight, theme.appBG]}
        locations={NIGHT_LOCATIONS}
        style={StyleSheet.absoluteFill}
      />
      <Animated.View style={[StyleSheet.absoluteFill, dawnStyle]}>
        <LinearGradient
          colors={DAWN_STOPS.map(({opacity}) =>
            StyleUtils.getColorWithOpacity(theme.recapDawn, opacity),
          )}
          locations={DAWN_STOPS.map(({location}) => location)}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
    </View>
  );
}

RecapBackdrop.displayName = 'RecapBackdrop';

export type {RecapBackdropProps};
export default RecapBackdrop;
