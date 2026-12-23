import React from 'react';
import {View} from 'react-native';
import Skeleton from '@components/Skeleton';
import useThemeStyles from '@hooks/useThemeStyles';
import variables from '@styles/variables';

/**
 * Placeholder friend row for the list's cold load. It has the geometry of
 * `UserOverview` (the same row, a photo circle, a name bar and a status bar
 * under it), so the swap to real rows causes no layout shift.
 */
function FriendRowSkeleton() {
  const styles = useThemeStyles();
  return (
    <View style={styles.userOverviewRow}>
      <Skeleton height={variables.avatarSizeMedium} circle />
      <View style={styles.userOverviewText}>
        <Skeleton width={140} height={15} />
        <Skeleton width={96} height={12} />
      </View>
    </View>
  );
}

FriendRowSkeleton.displayName = 'FriendRowSkeleton';

export default FriendRowSkeleton;
