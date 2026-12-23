import React from 'react';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import ScreenWrapper from '@components/ScreenWrapper';
import useGroupsEnabled from '@hooks/useGroupsEnabled';
import useLocalize from '@hooks/useLocalize';
import Navigation from '@libs/Navigation/Navigation';
import NotFoundScreen from '@screens/ErrorScreen/NotFoundScreen';

/**
 * The people in a group and the pending invites (docs/groups.md, 4.6).
 * TODO: only the header is here. The body is the next piece of the feature.
 */
function GroupMembersScreen() {
  const {translate} = useLocalize();
  const isEnabled = useGroupsEnabled();
  if (!isEnabled) {
    return <NotFoundScreen />;
  }
  return (
    <ScreenWrapper testID={GroupMembersScreen.displayName}>
      <HeaderWithBackButton
        title={translate('groups.members.title')}
        onBackButtonPress={() => Navigation.goBack()}
      />
    </ScreenWrapper>
  );
}

GroupMembersScreen.displayName = 'GroupMembersScreen';

export default GroupMembersScreen;
