import React from 'react';
import type {ReactNode} from 'react';
import {View} from 'react-native';
import type {StyleProp, ViewStyle} from 'react-native';
import useThemeStyles from '@hooks/useThemeStyles';

type SessionBarPlaceProps = {
  /** Where it floats */
  style: StyleProp<ViewStyle>;

  /** The bar (`SessionBar`), or nothing */
  children: ReactNode;
};

/**
 * Where a bar about a session comes up. Always there, also without a bar,
 * because a screen reader only speaks up about a change inside a region it
 * already knows.
 */
function SessionBarPlace({style, children}: SessionBarPlaceProps) {
  const styles = useThemeStyles();
  return (
    <View
      accessibilityLiveRegion="polite"
      style={[
        styles.deletedSessionBarPlace,
        styles.pointerEventsBoxNone,
        style,
      ]}>
      {children}
    </View>
  );
}

SessionBarPlace.displayName = 'SessionBarPlace';

export default SessionBarPlace;
