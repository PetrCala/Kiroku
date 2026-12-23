import React, {useRef, useState} from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import OnboardingScreenLayout from '@components/OnboardingScreenLayout';
import SafeAreaConsumer from '@components/SafeAreaConsumer';
import Text from '@components/Text';
import UsualDrinksPicker from '@components/UsualDrinksPicker';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import {getDeviceCountryCode} from '@libs/DeviceLocale';
import Log from '@libs/Log';
import type {OnboardingModalNavigatorParamList} from '@libs/Navigation/types';
import {
  getOnboardingPick,
  getUsualDrinksFromOnboarding,
} from '@libs/UsualDrinks';
import type {UsualDrinksPick} from '@libs/UsualDrinks';
import * as Onboarding from '@userActions/Onboarding';
import * as Preferences from '@userActions/Preferences';
import SCREENS from '@src/SCREENS';
import type {StackScreenProps} from '@react-navigation/stack';

type UsualDrinksScreenProps = StackScreenProps<
  OnboardingModalNavigatorParamList,
  typeof SCREENS.ONBOARDING.USUAL_DRINKS
>;

/**
 * Saves the answer, an empty one included, and ends onboarding. Everything here
 * is applied on the device and queued for the server, so it works offline.
 */
async function finishOnboarding(pick: UsualDrinksPick): Promise<void> {
  await Preferences.saveUsualDrinks(getUsualDrinksFromOnboarding(pick));
  await Onboarding.completeOnboarding();
  Onboarding.navigateAfterOnboarding();
}

/**
 * The last step of onboarding (docs/onboarding.md): what the user usually
 * drinks, answered in a few taps or skipped.
 */
function UsualDrinksScreen({navigation}: UsualDrinksScreenProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const [pick, setPick] = useState(() =>
    getOnboardingPick(getDeviceCountryCode()),
  );
  const isFinishing = useRef(false);
  const hasPick = pick.order.length > 0;

  const onFinish = () => {
    if (isFinishing.current) {
      return;
    }
    isFinishing.current = true;
    finishOnboarding(pick).catch((error: unknown) => {
      isFinishing.current = false;
      Log.warn('[UsualDrinksScreen] could not finish onboarding', {error});
    });
  };

  return (
    <OnboardingScreenLayout
      testID={UsualDrinksScreen.displayName}
      screen={SCREENS.ONBOARDING.USUAL_DRINKS}
      // The app can open on this step, with the username screen not below it.
      onBack={() => navigation.popTo(SCREENS.ONBOARDING.DISPLAY_NAME)}>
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
