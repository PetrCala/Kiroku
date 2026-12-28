import React from 'react';
import {View} from 'react-native';
import Skeleton from '@components/Skeleton';
import useThemeStyles from '@hooks/useThemeStyles';
import variables from '@styles/variables';

/** Placeholder for the home-screen header (profile avatar + display name). */
function HomeHeaderSkeleton() {
  const styles = useThemeStyles();
  const avatarSize = variables.avatarSizeMedium;
  return (
    <View style={[styles.headerBar, styles.borderBottom, styles.ph2]}>
      {/* The profile button has the same padding. */}
      <View style={[styles.flexRow, styles.alignItemsCenter, styles.ph3]}>
        <Skeleton circle height={avatarSize} />
        <Skeleton width={140} height={16} style={styles.ml3} />
      </View>
    </View>
  );
}

export default HomeHeaderSkeleton;
