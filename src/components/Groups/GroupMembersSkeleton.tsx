import React from 'react';
import {View} from 'react-native';
import Skeleton from '@components/Skeleton';
import useThemeStyles from '@hooks/useThemeStyles';
import variables from '@styles/variables';

/** Widths of the names, so the placeholders don't look like a table. */
const NAME_WIDTHS = [132, 96, 152, 112, 88];

/** The list of a group's members while it loads: rows of the same height. */
function GroupMembersSkeleton() {
  const styles = useThemeStyles();
  return (
    <View style={[styles.pageWrapper, styles.cardSectionContainer]}>
      <Skeleton width={64} height={16} />
      <View style={[styles.w100, styles.pt2]}>
        {NAME_WIDTHS.map(width => (
          <View
            key={width}
            style={[styles.groupMemberRow, styles.groupMemberRowContent]}>
            <Skeleton circle height={variables.avatarSizeNormal} />
            <Skeleton width={width} height={16} />
          </View>
        ))}
      </View>
    </View>
  );
}

GroupMembersSkeleton.displayName = 'GroupMembersSkeleton';

export default GroupMembersSkeleton;
