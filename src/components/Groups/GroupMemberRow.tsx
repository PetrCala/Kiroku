import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import SessionMemberAvatar from '@components/SharedSession/SessionMemberAvatar';
import FriendOfflineFeedback from '@components/Social/FriendOfflineFeedback';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import type {GroupMemberEntry} from '@libs/GroupUtils';
import Navigation from '@libs/Navigation/Navigation';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import GroupMemberFriendButton from './GroupMemberFriendButton';

const {ROLE} = CONST.GROUP;

type GroupMemberRowProps = {
  entry: GroupMemberEntry;

  /** Whether they are the user's friend, so there's a profile to open */
  isFriend: boolean;

  /** A change to them is on its way: they're dimmed, and their menu waits */
  isBusy: boolean;

  /** Why the last change to them didn't go through, if it didn't */
  errorText: string | undefined;

  onOpenMenu: (userID: UserID, name: string) => void;
};

/**
 * One person in a group (docs/groups.md, 4.6): their photo, the owner's with the
 * crown, their name, and what they are there. A friend's row opens their
 * profile. Somebody else's opens nothing, and has a button to befriend them.
 * Everybody but the user has a menu.
 */
function GroupMemberRow({
  entry,
  isFriend,
  isBusy,
  errorText,
  onOpenMenu,
}: GroupMemberRowProps) {
  const {userID, member, profile, isMe} = entry;
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const name = profile?.display_name ?? translate('groups.someone');

  const getRoleText = (): string | undefined => {
    if (member.role === ROLE.OWNER) {
      return translate('groups.roles.owner');
    }
    return member.role === ROLE.ADMIN
      ? translate('groups.roles.admin')
      : undefined;
  };
  const line = [isMe ? translate('groups.you') : undefined, getRoleText()]
    .filter(part => !!part)
    .join(' · ');

  const avatar = (
    <SessionMemberAvatar
      photoUrl={profile?.photo_url}
      isHost={member.role === ROLE.OWNER}
      place="list"
      crownLabel={translate('groups.roles.owner')}
    />
  );
  const text = (
    <View style={styles.groupMemberText}>
      <Text style={styles.headerText} numberOfLines={1}>
        {name}
      </Text>
      {line !== '' && (
        <Text
          style={styles.mutedTextLabel}
          numberOfLines={1}
          testID={`group-member-role-${userID}`}>
          {line}
        </Text>
      )}
    </View>
  );

  return (
    <View testID={`group-member-${userID}`}>
      <FriendOfflineFeedback userID={userID}>
        <View
          style={[
            styles.groupMemberRow,
            isBusy && styles.opacitySemiTransparent,
          ]}>
          {isFriend && !isMe ? (
            <PressableWithFeedback
              accessibilityLabel={line === '' ? name : `${name}, ${line}`}
              accessibilityRole={CONST.ROLE.BUTTON}
              onPress={() =>
                Navigation.navigate(ROUTES.PROFILE.getRoute(userID))
              }
              wrapperStyle={styles.flex1}
              style={styles.groupMemberRowContent}
              testID={`group-member-open-${userID}`}>
              {avatar}
              {text}
            </PressableWithFeedback>
          ) : (
            <View style={[styles.flex1, styles.groupMemberRowContent]}>
              {avatar}
              {/* The button goes under a name it doesn't fit next to. */}
              <View style={styles.groupMemberTextAndButton}>
                {text}
                {!isMe && (
                  <GroupMemberFriendButton userID={userID} name={name} />
                )}
              </View>
            </View>
          )}
          {!isMe && (
            <PressableWithFeedback
              accessibilityLabel={translate('groups.members.optionsA11y', {
                displayName: name,
              })}
              accessibilityRole={CONST.ROLE.BUTTON}
              disabled={isBusy}
              onPress={() => onOpenMenu(userID, name)}
              style={[styles.iconTouchTarget, styles.groupMemberMenuButton]}
              testID={`group-member-menu-${userID}`}>
              <Icon
                src={KirokuIcons.ThreeDots}
                fill={theme.icon}
                width={variables.iconSizeSmall}
                height={variables.iconSizeSmall}
              />
            </PressableWithFeedback>
          )}
        </View>
      </FriendOfflineFeedback>
      {!!errorText && (
        <Text
          accessibilityRole="alert"
          style={[styles.textLabelError, styles.pb2]}
          testID={`group-member-error-${userID}`}>
          {errorText}
        </Text>
      )}
    </View>
  );
}

GroupMemberRow.displayName = 'GroupMemberRow';

export default GroupMemberRow;
