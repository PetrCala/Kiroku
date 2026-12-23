import React from 'react';
import {View} from 'react-native';
import Skeleton from '@components/Skeleton';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import variables from '@styles/variables';

type GroupPageSkeletonProps = {
  /** Whether the list of groups says that a session is on in this one */
  hasSession: boolean;
};

/**
 * Under the top of a group's page while the group loads: a card if a session is
 * known to be on, and the buttons. What comes after them depends on the group,
 * so it isn't guessed at.
 */
function GroupPageSkeleton({hasSession}: GroupPageSkeletonProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={translate('groups.loading')}
      style={[styles.ph4, styles.gap3]}
      testID="group-loading">
      {hasSession ? (
        <Skeleton
          height={variables.groupSessionSkeletonHeight}
          radius={variables.groupCardRadius}
        />
      ) : null}
      <Skeleton
        height={variables.componentSizeMedium}
        radius={variables.componentSizeMedium / 2}
      />
    </View>
  );
}

GroupPageSkeleton.displayName = 'GroupPageSkeleton';

export default GroupPageSkeleton;
