import React from 'react';
import {View} from 'react-native';
import Skeleton from '@components/Skeleton';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import variables from '@styles/variables';

type GroupMonthSkeletonProps = {
  /** How many people are likely to come */
  rowCount: number;
};

/** The rows of a month while it loads, as tall as the real ones. */
function GroupMonthSkeleton({rowCount}: GroupMonthSkeletonProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={translate('common.loading')}
      testID="group-month-loading">
      {Array.from({length: rowCount}, (_, index) => (
        <View key={index} style={styles.groupMonthRow}>
          <Skeleton height={variables.groupMonthPhotoSize} circle />
          <View style={[styles.flex1, styles.gap2]}>
            <Skeleton width={112} height={variables.fontSizeLabel} />
            <Skeleton width={144} height={variables.fontSizeSmall} />
          </View>
          <Skeleton width={48} height={variables.fontSizeSmall} />
        </View>
      ))}
    </View>
  );
}

GroupMonthSkeleton.displayName = 'GroupMonthSkeleton';

export default GroupMonthSkeleton;
