import type {StackScreenProps} from '@react-navigation/stack';
import React from 'react';
import GroupFriendsToInvite from '@components/Groups/GroupFriendsToInvite';
import GroupScreenLayout from '@components/Groups/GroupScreenLayout';
import useLocalize from '@hooks/useLocalize';
import type {GroupNavigatorParamList} from '@libs/Navigation/types';
import type SCREENS from '@src/SCREENS';

type GroupInviteFriendsScreenProps = StackScreenProps<
  GroupNavigatorParamList,
  typeof SCREENS.GROUP.INVITE_FRIENDS
>;

/** Picking friends to invite to a group (docs/groups.md, 4.4). */
function GroupInviteFriendsScreen({route}: GroupInviteFriendsScreenProps) {
  const {groupID} = route.params;
  const {translate} = useLocalize();
  return (
    <GroupScreenLayout
      testID={GroupInviteFriendsScreen.displayName}
      groupID={groupID}
      title={translate('groups.inviteFriends.title')}
      isAllowed={permissions => permissions.canInvite}
      deniedText="groups.invite.onlyAdmins">
      {({group}) => <GroupFriendsToInvite groupID={groupID} group={group} />}
    </GroupScreenLayout>
  );
}

GroupInviteFriendsScreen.displayName = 'GroupInviteFriendsScreen';

export default GroupInviteFriendsScreen;
