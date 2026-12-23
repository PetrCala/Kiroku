import React from 'react';
import {View} from 'react-native';
import FriendListSectionHeader from '@components/Social/FriendListSectionHeader';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';

type GroupMonthHeadingProps = {
  /** The section's name. Left out where a tab already says which month it is */
  title?: string;

  /** Whether numbers follow, so it has to say what they are */
  hasCounts: boolean;
};

/**
 * Over the rows of a month: which one it is, and on the right, above the
 * numbers, what they count.
 */
function GroupMonthHeading({title, hasCounts}: GroupMonthHeadingProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  return (
    <View style={styles.groupMonthHeading}>
      {!!title && (
        <View style={styles.flexShrink1}>
          <FriendListSectionHeader title={title} />
        </View>
      )}
      {hasCounts ? (
        <View style={styles.groupMonthHeadingLabel}>
          <Text
            style={[styles.textLabel, styles.groupQuietText]}
            numberOfLines={1}
            testID="group-month-free-days">
            {translate('groups.month.freeDays')}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

GroupMonthHeading.displayName = 'GroupMonthHeading';

export default GroupMonthHeading;
