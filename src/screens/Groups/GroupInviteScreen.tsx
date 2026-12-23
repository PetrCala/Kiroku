import type {StackScreenProps} from '@react-navigation/stack';
import React from 'react';
import GroupInviteView from '@components/Groups/GroupInviteView';
import GroupScreenLayout from '@components/Groups/GroupScreenLayout';
import useLocalize from '@hooks/useLocalize';
import type {GroupNavigatorParamList} from '@libs/Navigation/types';
import type SCREENS from '@src/SCREENS';

type GroupInviteScreenProps = StackScreenProps<
  GroupNavigatorParamList,
  typeof SCREENS.GROUP.INVITE
>;

/** The QR code and the link of a group (docs/groups.md, 4.4). */
function GroupInviteScreen({route}: GroupInviteScreenProps) {
  const {groupID} = route.params;
  const {translate} = useLocalize();
  return (
    <GroupScreenLayout
      testID={GroupInviteScreen.displayName}
      groupID={groupID}
      title={translate('groups.invite.title')}
      isAllowed={permissions => permissions.canInvite}
      deniedText="groups.invite.onlyAdmins"
      hasOwnOfflineLine>
      {({group}) => <GroupInviteView groupID={groupID} group={group} />}
    </GroupScreenLayout>
  );
}

GroupInviteScreen.displayName = 'GroupInviteScreen';

export default GroupInviteScreen;
