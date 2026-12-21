import React from 'react';
import {StyleSheet, View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import variables from '@styles/variables';
import CONST from '@src/CONST';

const localStyles = StyleSheet.create({
  header: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 6,
  },
});

type FriendListSectionHeaderProps = {
  /** The section's name with its count, for example "Friends · 9" */
  title: string;

  /** Shows a magnifier at the end of the header that calls this when pressed */
  onSearchPress?: () => void;
};

/**
 * A quiet heading over one section of the friend list ("Drinking now · 3",
 * "Friends · 9"). The "Friends" one carries the way into search once the list
 * is long enough to need it.
 */
function FriendListSectionHeader({
  title,
  onSearchPress,
}: FriendListSectionHeaderProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  return (
    <View style={localStyles.header}>
      <Text
        accessibilityRole="header"
        style={[
          styles.textLabelSupporting,
          styles.textStrong,
          {color: theme.icon},
        ]}
        numberOfLines={1}>
        {title}
      </Text>
      {!!onSearchPress && (
        <PressableWithFeedback
          accessibilityLabel={translate(
            'friendListScreen.searchYourFriendList',
          )}
          accessibilityRole={CONST.ROLE.BUTTON}
          onPress={onSearchPress}
          // The magnifier is smaller than a finger; pad its touch area to 44.
          shouldUseAutoHitSlop
          testID="friends-open-search">
          <Icon
            src={KirokuIcons.Search}
            width={variables.iconSizeMedium}
            height={variables.iconSizeMedium}
            fill={theme.icon}
          />
        </PressableWithFeedback>
      )}
    </View>
  );
}

FriendListSectionHeader.displayName = 'FriendListSectionHeader';

export default FriendListSectionHeader;
