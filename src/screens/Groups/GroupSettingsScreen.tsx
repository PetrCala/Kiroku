import type {StackScreenProps} from '@react-navigation/stack';
import React, {useState} from 'react';
import GroupScreenLayout from '@components/Groups/GroupScreenLayout';
import GroupSettingsList from '@components/Groups/GroupSettingsList';
import useLocalize from '@hooks/useLocalize';
import type {GroupNavigatorParamList} from '@libs/Navigation/types';
import type SCREENS from '@src/SCREENS';

type GroupSettingsScreenProps = StackScreenProps<
  GroupNavigatorParamList,
  typeof SCREENS.GROUP.SETTINGS
>;

/** A group's settings (docs/groups.md, 4.7). */
function GroupSettingsScreen({route}: GroupSettingsScreenProps) {
  const {groupID} = route.params;
  const {translate} = useLocalize();
  const [isEnding, setIsEnding] = useState(false);
  return (
    <GroupScreenLayout
      testID={GroupSettingsScreen.displayName}
      groupID={groupID}
      title={translate('groups.settings.title')}
      isEnding={isEnding}>
      {state => (
        <GroupSettingsList
          groupID={groupID}
          state={state}
          onEndingChange={setIsEnding}
        />
      )}
    </GroupScreenLayout>
  );
}

GroupSettingsScreen.displayName = 'GroupSettingsScreen';

export default GroupSettingsScreen;
