import React from 'react';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import ScreenWrapper from '@components/ScreenWrapper';
import useGroupSessionsEnabled from '@hooks/useGroupSessionsEnabled';
import useLocalize from '@hooks/useLocalize';
import Navigation from '@libs/Navigation/Navigation';
import NotFoundScreen from '@screens/ErrorScreen/NotFoundScreen';

/**
 * Who's coming: starting a session with a group (docs/groups.md, 4.8). Needs shared sessions too.
 * TODO: only the header is here. The body is the next piece of the feature.
 */
function GroupStartSessionScreen() {
  const {translate} = useLocalize();
  const isEnabled = useGroupSessionsEnabled();
  if (!isEnabled) {
    return <NotFoundScreen />;
  }
  return (
    <ScreenWrapper testID={GroupStartSessionScreen.displayName}>
      <HeaderWithBackButton
        title={translate('groups.start.title')}
        onBackButtonPress={() => Navigation.goBack()}
      />
    </ScreenWrapper>
  );
}

GroupStartSessionScreen.displayName = 'GroupStartSessionScreen';

export default GroupStartSessionScreen;
