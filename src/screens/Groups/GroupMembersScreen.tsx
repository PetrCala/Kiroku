import type {StackScreenProps} from '@react-navigation/stack';
import React from 'react';
import GroupMemberList from '@components/Groups/GroupMemberList';
import GroupMembersSkeleton from '@components/Groups/GroupMembersSkeleton';
import GroupScreenLayout from '@components/Groups/GroupScreenLayout';
import useLocalize from '@hooks/useLocalize';
import type {GroupNavigatorParamList} from '@libs/Navigation/types';
import type SCREENS from '@src/SCREENS';

type GroupMembersScreenProps = StackScreenProps<
  GroupNavigatorParamList,
  typeof SCREENS.GROUP.MEMBERS
>;

/** The people in a group and the pending invites (docs/groups.md, 4.6). */
function GroupMembersScreen({route}: GroupMembersScreenProps) {
  const {groupID} = route.params;
  const {translate} = useLocalize();
  return (
    <GroupScreenLayout
      testID={GroupMembersScreen.displayName}
      groupID={groupID}
      title={translate('groups.members.title')}
      loading={<GroupMembersSkeleton />}>
      {({group, userID}) => (
        <GroupMemberList groupID={groupID} group={group} myID={userID} />
      )}
    </GroupScreenLayout>
  );
}

GroupMembersScreen.displayName = 'GroupMembersScreen';

export default GroupMembersScreen;
