import React from 'react';
import type {StyleProp, ViewStyle} from 'react-native';
import {View} from 'react-native';
import useThemeStyles from '@hooks/useThemeStyles';
import Text from './Text';

/** Counts above this render as "99+" so the pill stays small. */
const MAX_DISPLAYED_COUNT = 99;

type CountBadgeProps = {
  /** The number to show. Callers render the badge only when it's above zero. */
  count: number;

  /** Positioning overrides (e.g. absolute placement over an icon) */
  style?: StyleProp<ViewStyle>;
};

/** Small pill with a count, used for pending friend requests and new notifications. */
function CountBadge({count, style}: CountBadgeProps) {
  const styles = useThemeStyles();
  return (
    <View style={[styles.countBadge, style]} accessible={false}>
      <Text style={styles.countBadgeText}>
        {count > MAX_DISPLAYED_COUNT ? `${MAX_DISPLAYED_COUNT}+` : count}
      </Text>
    </View>
  );
}

CountBadge.displayName = 'CountBadge';

export default CountBadge;
