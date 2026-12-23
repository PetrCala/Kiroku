import React from 'react';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import ScreenWrapper from '@components/ScreenWrapper';
import useGroupsEnabled from '@hooks/useGroupsEnabled';
import useLocalize from '@hooks/useLocalize';
import Navigation from '@libs/Navigation/Navigation';
import NotFoundScreen from '@screens/ErrorScreen/NotFoundScreen';

/**
 * A group's settings (docs/groups.md, 4.7).
 * TODO: only the header is here. The body is the next piece of the feature.
 */
function GroupSettingsScreen() {
  const {translate} = useLocalize();
  const isEnabled = useGroupsEnabled();
  if (!isEnabled) {
    return <NotFoundScreen />;
  }
  return (
    <ScreenWrapper testID={GroupSettingsScreen.displayName}>
      <HeaderWithBackButton
        title={translate('groups.settings.title')}
        onBackButtonPress={() => Navigation.goBack()}
      />
    </ScreenWrapper>
  );
}

GroupSettingsScreen.displayName = 'GroupSettingsScreen';

export default GroupSettingsScreen;
