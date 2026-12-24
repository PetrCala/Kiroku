import isEqual from 'lodash/isEqual';
import React, {useRef, useState} from 'react';
import {View} from 'react-native';
import showAlert from '@components/Alert';
import BottomActionBar from '@components/BottomActionBar';
import Button from '@components/Button';
import FullScreenLoadingIndicator from '@components/FullscreenLoadingIndicator';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import ScreenWrapper from '@components/ScreenWrapper';
import Text from '@components/Text';
import UsualDrinksPicker from '@components/UsualDrinksPicker';
import useCurrentUserDrinkingSessions from '@hooks/useCurrentUserDrinkingSessions';
import useCurrentUserPreferences from '@hooks/useCurrentUserPreferences';
import useDiscardChangesGuard from '@hooks/useDiscardChangesGuard';
import useFeatureFlag from '@hooks/useFeatureFlag';
import useLocalize from '@hooks/useLocalize';
import useNetwork from '@hooks/useNetwork';
import useThemeStyles from '@hooks/useThemeStyles';
import useUsualDrinks from '@hooks/useUsualDrinks';
import {getDeviceCountryCode} from '@libs/DeviceLocale';
import {getMostLoggedDrinkKeys} from '@libs/DrinkRanking';
import Navigation from '@libs/Navigation/Navigation';
import {getSettingsPick, getUsualDrinksFromSettings} from '@libs/UsualDrinks';
import type {UsualDrinksPick} from '@libs/UsualDrinks';
import NotFoundScreen from '@screens/ErrorScreen/NotFoundScreen';
import * as Preferences from '@userActions/Preferences';

/** The picker and its Save button, once what they start from has loaded. */
function UsualDrinksForm() {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const usualDrinks = useUsualDrinks();
  const sessions = useCurrentUserDrinkingSessions();
  // The picker shows servings by the same flag.
  const hasServings = useFeatureFlag('SESSIONS_V2_SCHEMA');
  // What the screen opened with. A change is measured from here, also when a
  // session is logged or the pick is saved on another device meanwhile.
  const [startingPick] = useState(() =>
    getSettingsPick({
      usualDrinks,
      mostLoggedDrinkKeys: getMostLoggedDrinkKeys(sessions),
      countryCode: getDeviceCountryCode(),
    }),
  );
  const [pick, setPick] = useState(startingPick);
  const isSaved = useRef(false);

  const toUsualDrinks = (value: UsualDrinksPick, now: number) =>
    getUsualDrinksFromSettings(value, {
      usualDrinks,
      startingPick,
      hasServings,
      now,
    });

  const hasUnsavedChanges = () => {
    const now = Date.now();
    return (
      !isSaved.current &&
      !isEqual(toUsualDrinks(pick, now), toUsualDrinks(startingPick, now))
    );
  };

  const discardChangesModal = useDiscardChangesGuard(hasUnsavedChanges);

  const onSave = () => {
    // A second tap would go back twice.
    if (isSaved.current) {
      return;
    }
    isSaved.current = true;
    Preferences.saveUsualDrinks(toUsualDrinks(pick, Date.now()))
      .then(() => Navigation.goBack())
      .catch((error: unknown) => {
        isSaved.current = false;
        showAlert(
          translate('preferencesScreen.error.save'),
          error instanceof Error ? error.message : '',
        );
      });
  };

  return (
    <>
      <UsualDrinksPicker
        pick={pick}
        onChange={setPick}
        contentContainerStyle={[styles.ph5, styles.pt3, styles.pb5]}>
        <View style={styles.mb4}>
          <Text style={[styles.textNormal, styles.colorMuted]}>
            {translate('usualDrinks.description')}
          </Text>
        </View>
      </UsualDrinksPicker>
      <BottomActionBar containerStyle={styles.p5}>
        <Button
          large
          success
          text={translate('common.save')}
          onPress={onSave}
          style={styles.bottomTabButton}
          testID="usual-drinks-save"
        />
      </BottomActionBar>
      {discardChangesModal}
    </>
  );
}

/**
 * Settings > Preferences > Your usual drinks (docs/onboarding.md): the picker
 * from onboarding, for changing the answer or giving one later.
 */
function UsualDrinksScreen() {
  const {translate} = useLocalize();
  const {isOffline} = useNetwork();
  const isEnabled = useFeatureFlag('FIRST_RUN_SETUP');
  const preferences = useCurrentUserPreferences();
  const sessions = useCurrentUserDrinkingSessions();
  // Without the sessions, somebody who never picked would start from nothing
  // instead of from what they log. Offline they may never come.
  const canStart =
    preferences !== undefined && (sessions !== undefined || isOffline);
  // Once open, the form stays: a connection that comes back before the sessions
  // do would otherwise take it away, and unsaved changes with it.
  const [isStarted, setIsStarted] = useState(false);
  if (canStart && !isStarted) {
    setIsStarted(true);
  }

  if (!isEnabled) {
    return <NotFoundScreen />;
  }

  return (
    <ScreenWrapper
      shouldShowOfflineIndicator={false}
      testID={UsualDrinksScreen.displayName}>
      <HeaderWithBackButton
        title={translate('usualDrinks.title')}
        shouldShowBackButton
        onBackButtonPress={() => Navigation.goBack()}
        onCloseButtonPress={() => Navigation.dismissModal()}
      />
      {isStarted ? <UsualDrinksForm /> : <FullScreenLoadingIndicator />}
    </ScreenWrapper>
  );
}

UsualDrinksScreen.displayName = 'UsualDrinksScreen';

export default UsualDrinksScreen;
