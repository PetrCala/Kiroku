import React from 'react';
import {View} from 'react-native';
import Skeleton from '@components/Skeleton';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import FriendRowSkeleton from './FriendRowSkeleton';

type FriendListSkeletonProps = {
  /** How many friends to stand in for */
  rowCount: number;
};

/**
 * Stands in for the friend list. It opens with a heading, as the list does with
 * anyone in it (`FriendListSectionHeader`), so the first row stays in place.
 */
function FriendListSkeleton({rowCount}: FriendListSkeletonProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();

  return (
    <View accessibilityLabel={translate('common.loading')}>
      <View style={styles.friendListSectionHeader}>
        <Skeleton width={96} height={12} />
      </View>
      {Array.from({length: rowCount}, (_, index) => (
        // Static placeholder list: index keys are stable here.
        // eslint-disable-next-line react/no-array-index-key
        <FriendRowSkeleton key={`friend-row-skeleton-${index}`} />
      ))}
    </View>
  );
}

FriendListSkeleton.displayName = 'FriendListSkeleton';

export default FriendListSkeleton;
