import React from 'react';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import ScreenWrapper from '@components/ScreenWrapper';
import useGroupsEnabled from '@hooks/useGroupsEnabled';
import useLocalize from '@hooks/useLocalize';
import Navigation from '@libs/Navigation/Navigation';
import NotFoundScreen from '@screens/ErrorScreen/NotFoundScreen';

/**
 * A group's month, this one and the last (docs/groups.md, 6 and 9.4).
 * TODO: only the header is here. The body is the next piece of the feature.
 */
function GroupMonthScreen() {
  const {translate} = useLocalize();
  const isEnabled = useGroupsEnabled();
  if (!isEnabled) {
    return <NotFoundScreen />;
  }
  return (
    <ScreenWrapper testID={GroupMonthScreen.displayName}>
      <HeaderWithBackButton
        title={translate('groups.month.title')}
        onBackButtonPress={() => Navigation.goBack()}
      />
    </ScreenWrapper>
  );
}

GroupMonthScreen.displayName = 'GroupMonthScreen';

export default GroupMonthScreen;
