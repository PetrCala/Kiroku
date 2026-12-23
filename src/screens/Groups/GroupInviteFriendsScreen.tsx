import React from 'react';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import ScreenWrapper from '@components/ScreenWrapper';
import useGroupsEnabled from '@hooks/useGroupsEnabled';
import useLocalize from '@hooks/useLocalize';
import Navigation from '@libs/Navigation/Navigation';
import NotFoundScreen from '@screens/ErrorScreen/NotFoundScreen';

/**
 * Picking friends to invite to a group (docs/groups.md, 4.4).
 * TODO: only the header is here. The body is the next piece of the feature.
 */
function GroupInviteFriendsScreen() {
  const {translate} = useLocalize();
  const isEnabled = useGroupsEnabled();
  if (!isEnabled) {
    return <NotFoundScreen />;
  }
  return (
    <ScreenWrapper testID={GroupInviteFriendsScreen.displayName}>
      <HeaderWithBackButton
        title={translate('groups.inviteFriends.title')}
        onBackButtonPress={() => Navigation.goBack()}
      />
    </ScreenWrapper>
  );
}

GroupInviteFriendsScreen.displayName = 'GroupInviteFriendsScreen';

export default GroupInviteFriendsScreen;
