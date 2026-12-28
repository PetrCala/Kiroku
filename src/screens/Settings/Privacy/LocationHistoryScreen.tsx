import React, {useState} from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import CheckboxWithLabel from '@components/CheckboxWithLabel';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import ScreenWrapper from '@components/ScreenWrapper';
import ScrollView from '@components/ScrollView';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useNetwork from '@hooks/useNetwork';
import useStyledSafeAreaInsets from '@hooks/useStyledSafeAreaInsets';
import useThemeStyles from '@hooks/useThemeStyles';
import Navigation from '@libs/Navigation/Navigation';
import * as SessionLocations from '@userActions/SessionLocations';
import ROUTES from '@src/ROUTES';

/**
 * The confirmation behind "Clear location history". What happens to the request
 * (queued, done, refused) is said on the Privacy screen, on the row that led here.
 */
function LocationHistoryScreen() {
  const {translate} = useLocalize();
  const styles = useThemeStyles();
  const {isOffline} = useNetwork();
  const {safeAreaPaddingBottomStyle} = useStyledSafeAreaInsets();
  const [isAcknowledged, setIsAcknowledged] = useState(false);

  // Offline, ScreenWrapper pads the bottom inset itself, under its offline bar.
  const footerPaddingStyle =
    !isOffline && safeAreaPaddingBottomStyle.paddingBottom
      ? safeAreaPaddingBottomStyle
      : styles.pb5;

  const goBack = () => Navigation.goBack(ROUTES.SETTINGS_PRIVACY);

  const onClear = () => {
    SessionLocations.purgeAll();
    goBack();
  };

  return (
    <ScreenWrapper
      includeSafeAreaPaddingBottom={false}
      testID={LocationHistoryScreen.displayName}>
      <HeaderWithBackButton
        title={translate('privacyScreen.clearLocationHistory.label')}
        onBackButtonPress={goBack}
      />
      <ScrollView
        style={[styles.flex1]}
        contentContainerStyle={[
          styles.flexGrow1,
          styles.ph5,
          footerPaddingStyle,
        ]}>
        <View style={styles.flexGrow1}>
          <Text>
            {translate('privacyScreen.clearLocationHistory.confirmPrompt')}
          </Text>
          <CheckboxWithLabel
            label={translate('privacyScreen.clearLocationHistory.acknowledge')}
            accessibilityLabel={translate(
              'privacyScreen.clearLocationHistory.acknowledge',
            )}
            isChecked={isAcknowledged}
            onInputChange={value => setIsAcknowledged(value ?? false)}
            style={[styles.mt5]}
          />
        </View>
        <Button
          danger
          large
          style={styles.mt5}
          text={translate('privacyScreen.clearLocationHistory.label')}
          isDisabled={!isAcknowledged}
          onPress={onClear}
        />
      </ScrollView>
    </ScreenWrapper>
  );
}

LocationHistoryScreen.displayName = 'LocationHistoryScreen';

export default LocationHistoryScreen;
