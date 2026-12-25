import React from 'react';
import {View} from 'react-native';
import Skeleton from '@components/Skeleton';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import variables from '@styles/variables';

type SessionFeedSkeletonProps = {
  /** How many cards to stand in for */
  count: number;

  testID?: string;
};

/** Stands in for feed cards that are on their way. */
function SessionFeedSkeleton({count, testID}: SessionFeedSkeletonProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={translate('common.loading')}
      style={[styles.ph4, styles.gap3]}
      testID={testID}>
      {Array.from({length: count}, (_, index) => (
        <Skeleton
          key={index}
          height={variables.sessionFeedSkeletonHeight}
          radius={styles.sessionFeedCard.borderRadius}
        />
      ))}
    </View>
  );
}

SessionFeedSkeleton.displayName = 'SessionFeedSkeleton';

export default SessionFeedSkeleton;
