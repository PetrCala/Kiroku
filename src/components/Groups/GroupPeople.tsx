import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import Skeleton from '@components/Skeleton';
import StackedAvatars from '@components/StackedAvatars';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {getSortedGroupMembers} from '@libs/GroupUtils';
import Navigation from '@libs/Navigation/Navigation';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import type {Group, GroupID} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import GroupTile from './GroupTile';

/** How many people the stack shows. The line under it has the number. */
const MAX_PHOTOS = 5;
const PHOTO_OVERLAP = 8;

type GroupPeopleProps = {
  groupID: GroupID;

  /** The group, or nothing while it's on its way */
  group: Group | undefined;

  /** Its name and picture, which are known sooner than the group is */
  name: string | undefined;
  icon: string | undefined;

  /** The signed-in user, who comes first */
  userID: UserID | undefined;
};

/**
 * The top of a group's page: its picture and who's in it (docs/groups.md, 4.3
 * and 9.3). All of it opens the list of members. While the group loads, the
 * people are placeholders of the same size, so nothing moves when they come.
 */
function GroupPeople({groupID, group, name, icon, userID}: GroupPeopleProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const rowStyle = [
    styles.flexRow,
    styles.alignItemsCenter,
    styles.gap4,
    styles.ph4,
    styles.pt1,
    styles.pb3,
  ];
  const tile = <GroupTile icon={icon} name={name} size={72} />;

  if (!group) {
    return (
      <View style={rowStyle} testID="group-people-loading">
        {tile}
        <View style={styles.gap2}>
          <Skeleton
            width={128}
            height={variables.avatarSizeSmall}
            radius={14}
          />
          <Skeleton width={72} height={variables.fontSizeLabel} />
        </View>
      </View>
    );
  }

  const members = getSortedGroupMembers(group, userID);
  return (
    <PressableWithFeedback
      accessibilityLabel={translate('groups.page.membersA11y', {
        count: members.length,
      })}
      accessibilityRole={CONST.ROLE.BUTTON}
      onPress={() =>
        Navigation.navigate(ROUTES.GROUP_MEMBERS.getRoute(groupID))
      }
      style={rowStyle}
      testID="group-people">
      {tile}
      <View style={[styles.flex1, styles.gap1]}>
        <StackedAvatars
          avatars={members.slice(0, MAX_PHOTOS).map(member => ({
            id: member.userID,
            photoUrl: member.profile?.photo_url,
          }))}
          size={variables.avatarSizeSmall}
          overlap={PHOTO_OVERLAP}
          ringColor={theme.appBG}
        />
        <Text
          style={styles.mutedTextLabel}
          numberOfLines={1}
          testID="group-people-count">
          {translate('groups.peopleCount', {count: members.length})}
        </Text>
      </View>
      <Icon
        src={KirokuIcons.ArrowRight}
        width={variables.iconSizeSmall}
        height={variables.iconSizeSmall}
        fill={theme.icon}
      />
    </PressableWithFeedback>
  );
}

GroupPeople.displayName = 'GroupPeople';

export default GroupPeople;
