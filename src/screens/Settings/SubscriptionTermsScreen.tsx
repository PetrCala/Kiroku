import {Linking, View} from 'react-native';
import {WebView} from 'react-native-webview';
import Navigation from '@libs/Navigation/Navigation';
import SupporterUtils from '@libs/SupporterUtils';
import ScreenWrapper from '@components/ScreenWrapper';
import LegalUrlUtils from '@libs/LegalUrlUtils';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import {useEffect, useState} from 'react';
import useThemeStyles from '@hooks/useThemeStyles';
import FullScreenLoadingIndicator from '@components/FullscreenLoadingIndicator';
import {useUserConnection} from '@context/global/UserConnectionContext';
import FlexibleLoadingIndicator from '@components/FlexibleLoadingIndicator';
import useLocalize from '@hooks/useLocalize';
import type WebViewRequest from '@libs/WebView/types';

function SubscriptionTermsScreen() {
  const styles = useThemeStyles();
  const {isOnline} = useUserConnection();
  const {translate, preferredLocale} = useLocalize();
  const loadingText = translate(
    'settingsScreen.subscriptionTermsScreen.loading',
  );
  const [isLoading, setIsLoading] = useState(false);
  const isSupporterTierVisible = SupporterUtils.isSupporterTierVisible();

  // The Supporter tier is hidden in production, so this page has no in-app entry
  // point there. Bounce back if it is somehow reached (e.g. via deep link) to
  // keep parity with the gated About menu item.
  useEffect(() => {
    if (isSupporterTierVisible) {
      return;
    }
    Navigation.goBack();
  }, [isSupporterTierVisible]);

  const handleStartLoadWithRequest = (request: WebViewRequest) => {
    if (request.url.startsWith('mailto:')) {
      Linking.openURL(request.url);
      return false;
    }
    return true;
  };

  if (!isSupporterTierVisible) {
    return null;
  }

  return (
    <ScreenWrapper testID={SubscriptionTermsScreen.displayName}>
      <HeaderWithBackButton onBackButtonPress={Navigation.goBack} />
      {isLoading ? (
        <FullScreenLoadingIndicator loadingText={loadingText} />
      ) : (
        <View style={[styles.flex1, styles.appContent]}>
          {!isOnline ? (
            <FlexibleLoadingIndicator text={loadingText} />
          ) : (
            <WebView
              originWhitelist={['*']}
              source={{
                uri: LegalUrlUtils.getLegalPageUrl(
                  preferredLocale,
                  'subscription-terms',
                ),
              }}
              onShouldStartLoadWithRequest={handleStartLoadWithRequest}
              style={styles.flex1}
              onLoadEnd={() => setIsLoading(false)}
              javaScriptEnabled
            />
          )}
        </View>
      )}
    </ScreenWrapper>
  );
}

SubscriptionTermsScreen.displayName = 'Subscription Terms Screen';
export default SubscriptionTermsScreen;
