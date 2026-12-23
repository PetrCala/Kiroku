import React from 'react';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import ScreenWrapper from '@components/ScreenWrapper';
import useGroupsEnabled from '@hooks/useGroupsEnabled';
import useLocalize from '@hooks/useLocalize';
import Navigation from '@libs/Navigation/Navigation';
import NotFoundScreen from '@screens/ErrorScreen/NotFoundScreen';

/**
 * The QR code and the link of a group (docs/groups.md, 4.4).
 * TODO: only the header is here. The body is the next piece of the feature.
 */
function GroupInviteScreen() {
  const {translate} = useLocalize();
  const isEnabled = useGroupsEnabled();
  if (!isEnabled) {
    return <NotFoundScreen />;
  }
  return (
    <ScreenWrapper testID={GroupInviteScreen.displayName}>
      <HeaderWithBackButton
        title={translate('groups.invite.title')}
        onBackButtonPress={() => Navigation.goBack()}
      />
    </ScreenWrapper>
  );
}

GroupInviteScreen.displayName = 'GroupInviteScreen';

export default GroupInviteScreen;
