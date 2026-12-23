import React from 'react';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import ScreenWrapper from '@components/ScreenWrapper';
import useGroupsEnabled from '@hooks/useGroupsEnabled';
import useLocalize from '@hooks/useLocalize';
import Navigation from '@libs/Navigation/Navigation';
import NotFoundScreen from '@screens/ErrorScreen/NotFoundScreen';

/**
 * Picking who gets a group, on its own or before leaving (docs/groups.md, 4.7).
 * TODO: only the header is here. The body is the next piece of the feature.
 */
function GroupHandOverScreen() {
  const {translate} = useLocalize();
  const isEnabled = useGroupsEnabled();
  if (!isEnabled) {
    return <NotFoundScreen />;
  }
  return (
    <ScreenWrapper testID={GroupHandOverScreen.displayName}>
      <HeaderWithBackButton
        title={translate('groups.handOver.title')}
        onBackButtonPress={() => Navigation.goBack()}
      />
    </ScreenWrapper>
  );
}

GroupHandOverScreen.displayName = 'GroupHandOverScreen';

export default GroupHandOverScreen;
