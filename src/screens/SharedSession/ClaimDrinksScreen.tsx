import React from 'react';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import ScreenWrapper from '@components/ScreenWrapper';
import useLocalize from '@hooks/useLocalize';
import useSharedSessionsEnabled from '@hooks/useSharedSessionsEnabled';
import Navigation from '@libs/Navigation/Navigation';
import NotFoundScreen from '@screens/ErrorScreen/NotFoundScreen';

/**
 * The drinks of a shared session nobody has claimed yet, for the user to take
 * theirs (RFC §7.4). Only the frame so far: the list comes with the claims
 * piece (W6b A2), which reads the route's `sessionId`, shows
 * `getClaimableEntries` and sends `claimEntries`.
 */
function ClaimDrinksScreen() {
  const {translate} = useLocalize();
  const isEnabled = useSharedSessionsEnabled();

  if (!isEnabled) {
    return <NotFoundScreen />;
  }

  return (
    <ScreenWrapper
      testID={ClaimDrinksScreen.displayName}
      shouldShowOfflineIndicator={false}>
      <HeaderWithBackButton
        title={translate('sharedSessionOps.claimTitle')}
        onBackButtonPress={() => Navigation.goBack()}
      />
    </ScreenWrapper>
  );
}

ClaimDrinksScreen.displayName = 'ClaimDrinksScreen';

export default ClaimDrinksScreen;
