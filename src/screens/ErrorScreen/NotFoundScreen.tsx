import React from 'react';
import {View} from 'react-native';
import useThemeStyles from '@hooks/useThemeStyles';
import Navigation from '@libs/Navigation/Navigation';
import ScreenWrapper from '@components/ScreenWrapper';
import ROUTES from '@src/ROUTES';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import useLocalize from '@hooks/useLocalize';

// eslint-disable-next-line rulesdir/no-negated-variables
function NotFoundScreen() {
  const styles = useThemeStyles();
  const {translate} = useLocalize();

  return (
    <ScreenWrapper
      testID={NotFoundScreen.displayName}
      style={styles.appContent}>
      <HeaderWithBackButton
        title={translate('notFoundScreen.title')}
        onBackButtonPress={() => Navigation.goBack(ROUTES.HOME)}
      />
      <View style={styles.appBG} />
      {/* TODO: only the header is shown. The body needs a design and copy. */}
    </ScreenWrapper>
  );
}

NotFoundScreen.displayName = 'NotFoundScreen';
export default NotFoundScreen;
