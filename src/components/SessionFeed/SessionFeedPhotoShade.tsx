import React from 'react';
import type {ReactNode} from 'react';
import {StyleSheet, View} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';

/** The shade from its top to its bottom, where what's on the photo lies. */
const SHADE_STOPS = [
  {location: 0, opacity: 0},
  {location: 0.45, opacity: 0.62},
  {location: 1, opacity: 0.86},
];

type SessionFeedPhotoShadeProps = {
  /** What lies at the bottom of the photo */
  children: ReactNode;

  testID?: string;
};

/**
 * The shade up from a photo's bottom edge, with what lies on it. It lets touches
 * through, so the whole photo can be swiped and tapped.
 */
function SessionFeedPhotoShade({children, testID}: SessionFeedPhotoShadeProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();

  return (
    <View
      style={[styles.sessionFeedPhotoShade, styles.pointerEventsNone]}
      testID={testID}>
      {/* Behind the number, not around it: on iOS a gradient's own padding
          moves its children down twice, which put the number below the
          photo's edge. */}
      <LinearGradient
        colors={SHADE_STOPS.map(({opacity}) =>
          StyleUtils.getColorWithOpacity(theme.photoScrim, opacity),
        )}
        locations={SHADE_STOPS.map(({location}) => location)}
        style={StyleSheet.absoluteFill}
      />
      {children}
    </View>
  );
}

SessionFeedPhotoShade.displayName = 'SessionFeedPhotoShade';

export default SessionFeedPhotoShade;
