import type {StackScreenProps} from '@react-navigation/stack';
import React, {useState} from 'react';
import GroupHandOverView from '@components/Groups/GroupHandOverView';
import GroupScreenLayout from '@components/Groups/GroupScreenLayout';
import useLocalize from '@hooks/useLocalize';
import type {GroupNavigatorParamList} from '@libs/Navigation/types';
import type SCREENS from '@src/SCREENS';

type GroupHandOverScreenProps = StackScreenProps<
  GroupNavigatorParamList,
  typeof SCREENS.GROUP.HAND_OVER
>;

/** Picking who gets a group, on its own or before leaving (docs/groups.md, 4.7). */
function GroupHandOverScreen({route}: GroupHandOverScreenProps) {
  const {groupID, leave} = route.params;
  const {translate} = useLocalize();
  const [isEnding, setIsEnding] = useState(false);
  return (
    <GroupScreenLayout
      testID={GroupHandOverScreen.displayName}
      groupID={groupID}
      title={translate('groups.handOver.title')}
      isAllowed={permissions => permissions.canHandOver}
      isEnding={isEnding}>
      {state => (
        <GroupHandOverView
          groupID={groupID}
          state={state}
          isLeaving={leave === 'true'}
          onEndingChange={setIsEnding}
        />
      )}
    </GroupScreenLayout>
  );
}

GroupHandOverScreen.displayName = 'GroupHandOverScreen';

export default GroupHandOverScreen;
