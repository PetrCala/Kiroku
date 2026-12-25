import type {StackScreenProps} from '@react-navigation/stack';
import React from 'react';
import GroupScreenLayout from '@components/Groups/GroupScreenLayout';
import SharingChoices from '@components/Groups/statistics/SharingChoices';
import useGroupStatisticsEnabled from '@hooks/useGroupStatisticsEnabled';
import useLocalize from '@hooks/useLocalize';
import useStoredGroup from '@hooks/useStoredGroup';
import type {GroupNavigatorParamList} from '@libs/Navigation/types';
import NotFoundScreen from '@screens/ErrorScreen/NotFoundScreen';
import type SCREENS from '@src/SCREENS';

type GroupSharingScreenProps = StackScreenProps<
  GroupNavigatorParamList,
  typeof SCREENS.GROUP.SHARING
>;

/** What the user shares in a group (docs/group-statistics.md, 6.2). */
function GroupSharingScreen({route}: GroupSharingScreenProps) {
  const {groupID} = route.params;
  const {translate} = useLocalize();
  const isEnabled = useGroupStatisticsEnabled();
  const {group, listItem} = useStoredGroup(groupID);
  if (!isEnabled) {
    return <NotFoundScreen />;
  }

  return (
    <GroupScreenLayout
      testID={GroupSharingScreen.displayName}
      groupID={groupID}
      title={translate('groups.sharing.title')}
      subtitle={
        group?.name ?? listItem?.name ?? translate('groups.screenTitle')
      }>
      {state => (
        <SharingChoices key={groupID} groupID={groupID} state={state} />
      )}
    </GroupScreenLayout>
  );
}

GroupSharingScreen.displayName = 'GroupSharingScreen';

export default GroupSharingScreen;
