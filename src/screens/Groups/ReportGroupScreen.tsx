import type {StackScreenProps} from '@react-navigation/stack';
import React from 'react';
import GroupReportForm from '@components/Groups/GroupReportForm';
import GroupScreenLayout from '@components/Groups/GroupScreenLayout';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import ScreenWrapper from '@components/ScreenWrapper';
import useGroupList from '@hooks/useGroupList';
import useLocalize from '@hooks/useLocalize';
import Navigation from '@libs/Navigation/Navigation';
import type {GroupNavigatorParamList} from '@libs/Navigation/types';
import ROUTES from '@src/ROUTES';
import type SCREENS from '@src/SCREENS';

type ReportGroupScreenProps = StackScreenProps<
  GroupNavigatorParamList,
  typeof SCREENS.GROUP.REPORT
>;

/**
 * Reporting a group to our moderation (docs/groups.md, 4.5 and 4.7). Somebody
 * who's only invited can do it too. For them there's no group to wait for: the
 * server doesn't show them one.
 */
function ReportGroupScreen({route}: ReportGroupScreenProps) {
  const {groupID} = route.params;
  const {translate} = useLocalize();
  const {invites} = useGroupList();
  const title = translate('groups.report.title');

  if (invites.some(invite => invite.groupID === groupID)) {
    // The invite is a screen of its own under this modal, so closing the modal
    // leads back to it.
    const close = () => Navigation.dismissModal();
    return (
      <ScreenWrapper testID={ReportGroupScreen.displayName}>
        <HeaderWithBackButton title={title} onBackButtonPress={close} />
        <GroupReportForm groupID={groupID} onDone={close} />
      </ScreenWrapper>
    );
  }
  return (
    <GroupScreenLayout
      testID={ReportGroupScreen.displayName}
      groupID={groupID}
      title={title}>
      {() => (
        <GroupReportForm
          groupID={groupID}
          onDone={() =>
            Navigation.goBack(ROUTES.GROUP_SETTINGS.getRoute(groupID))
          }
        />
      )}
    </GroupScreenLayout>
  );
}

ReportGroupScreen.displayName = 'ReportGroupScreen';

export default ReportGroupScreen;
