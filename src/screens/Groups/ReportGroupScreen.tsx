import type {StackScreenProps} from '@react-navigation/stack';
import React from 'react';
import GroupReportForm from '@components/Groups/GroupReportForm';
import GroupScreenLayout from '@components/Groups/GroupScreenLayout';
import useLocalize from '@hooks/useLocalize';
import type {GroupNavigatorParamList} from '@libs/Navigation/types';
import type SCREENS from '@src/SCREENS';

type ReportGroupScreenProps = StackScreenProps<
  GroupNavigatorParamList,
  typeof SCREENS.GROUP.REPORT
>;

/** Reporting a group to our moderation (docs/groups.md, 4.7). */
function ReportGroupScreen({route}: ReportGroupScreenProps) {
  const {groupID} = route.params;
  const {translate} = useLocalize();
  return (
    <GroupScreenLayout
      testID={ReportGroupScreen.displayName}
      groupID={groupID}
      title={translate('groups.report.title')}>
      {() => <GroupReportForm groupID={groupID} />}
    </GroupScreenLayout>
  );
}

ReportGroupScreen.displayName = 'ReportGroupScreen';

export default ReportGroupScreen;
