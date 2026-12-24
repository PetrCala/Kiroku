import React, {useRef, useState} from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import OnboardingScreenLayout from '@components/OnboardingScreenLayout';
import SafeAreaConsumer from '@components/SafeAreaConsumer';
import Text from '@components/Text';
import UsualDrinksPicker from '@components/UsualDrinksPicker';
import useFeatureFlag from '@hooks/useFeatureFlag';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import useUsualDrinks from '@hooks/useUsualDrinks';
import {getDeviceCountryCode} from '@libs/DeviceLocale';
import Log from '@libs/Log';
import {
  getOnboardingPick,
  getUsualDrinksFromOnboarding,
} from '@libs/UsualDrinks';
import * as Onboarding from '@userActions/Onboarding';
import * as Preferences from '@userActions/Preferences';
import SCREENS from '@src/SCREENS';
import type {UsualDrinks} from '@src/types/onyx';

/**
 * Saves the answer, an empty one included, and ends onboarding. Everything here
 * is applied on the device and queued for the server, so it works offline.
 */
async function finishOnboarding(usualDrinks: UsualDrinks): Promise<void> {
  await Preferences.saveUsualDrinks(usualDrinks);
  await Onboarding.completeOnboarding();
  Onboarding.navigateAfterOnboarding();
}

/**
 * The last step of onboarding (docs/onboarding.md): what the user usually
 * drinks, answered in a few taps or skipped.
 */
function UsualDrinksScreen() {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const [pick, setPick] = useState(() =>
    getOnboardingPick(getDeviceCountryCode()),
  );
  const usualDrinks = useUsualDrinks();
  // The picker shows servings by the same flag.
  const hasServings = useFeatureFlag('SESSIONS_V2_SCHEMA');
  const isFinishing = useRef(false);
  const hasPick = pick.order.length > 0;

  const onFinish = () => {
    if (isFinishing.current) {
      return;
    }
    isFinishing.current = true;
    const answer = getUsualDrinksFromOnboarding(pick, {
      usualDrinks,
      hasServings,
    });
    finishOnboarding(answer).catch((error: unknown) => {
      isFinishing.current = false;
      Log.warn('[UsualDrinksScreen] could not finish onboarding', {error});
    });
  };

  return (
    <OnboardingScreenLayout
      testID={UsualDrinksScreen.displayName}
      screen={SCREENS.ONBOARDING.USUAL_DRINKS}>
      <UsualDrinksPicker
        pick={pick}
        onChange={setPick}
        contentContainerStyle={[styles.ph5, styles.pt3, styles.pb3]}>
        <View style={styles.mb4}>
          <Text style={styles.textHeadlineH1}>
            {translate('onboarding.usualDrinks.heading')}
          </Text>
          <Text style={[styles.textNormal, styles.mt2]}>
            {translate('usualDrinks.description')}
          </Text>
        </View>
      </UsualDrinksPicker>
      <SafeAreaConsumer>
        {({safeAreaPaddingBottomStyle}) => (
          <View
            style={[
              styles.drinkCardColumn,
              styles.ph5,
              styles.pt3,
              safeAreaPaddingBottomStyle.paddingBottom
                ? safeAreaPaddingBottomStyle
                : styles.pb5,
            ]}>
            <Button
              large
              success={hasPick}
              text={translate(hasPick ? 'common.continue' : 'common.skip')}
              onPress={onFinish}
              testID="usual-drinks-finish"
            />
            <Text
              style={[
                styles.textLabelSupporting,
                styles.textAlignCenter,
                styles.mt3,
              ]}>
              {translate('onboarding.usualDrinks.changeLater')}
            </Text>
          </View>
        )}
      </SafeAreaConsumer>
    </OnboardingScreenLayout>
  );
}

UsualDrinksScreen.displayName = 'OnboardingUsualDrinksScreen';

export default UsualDrinksScreen;
