import React, {useEffect} from 'react';
import {View} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import Button from '@components/Button';
import useCurrentUserPreferences from '@hooks/useCurrentUserPreferences';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import {getDeviceLocale} from '@libs/DeviceLocale';
import * as Localize from '@libs/Localize';
import * as App from '@userActions/App';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';

/**
 * Takes the device's language when nobody has chosen one, neither the account
 * nor somebody on this device before it. Setting it is a choice too, so this
 * happens once.
 */
function useDeviceLocaleByDefault(): void {
  const [isUserDataHydrated] = useOnyx(ONYXKEYS.USER_DATA_HYDRATED);
  const preferences = useCurrentUserPreferences();
  const [storedLocale] = useOnyx(ONYXKEYS.NVP_PREFERRED_LOCALE);
  // An account's own language comes with the server's answer. Before that a
  // missing one says nothing.
  const isLocaleOpen =
    isUserDataHydrated === true &&
    preferences !== undefined &&
    !preferences.locale &&
    !storedLocale;

  useEffect(() => {
    const deviceLocale = isLocaleOpen ? getDeviceLocale() : undefined;
    if (!deviceLocale || deviceLocale === CONST.LOCALES.DEFAULT) {
      return;
    }
    // Waits for the device's storage. The status `useOnyx` gives can't tell: it
    // stays `loading` for a key that was emptied since the app started.
    App.setLocaleByDefault(deviceLocale);
  }, [isLocaleOpen]);
}

/**
 * The language of onboarding, on its first step: the device's language to
 * begin with, and a button that switches to the other one. The button names
 * that language in the language itself, for somebody who can't read this one.
 */
function LanguageSwitch() {
  const styles = useThemeStyles();
  const {preferredLocale} = useLocalize();
  useDeviceLocaleByDefault();

  const otherLocale =
    preferredLocale === CONST.LOCALES.CS_CZ
      ? CONST.LOCALES.EN
      : CONST.LOCALES.CS_CZ;

  return (
    <View style={[styles.flexRow, styles.ph5, styles.pt2, styles.pb1]}>
      <Button
        small
        text={Localize.translate(
          otherLocale,
          `languageScreen.languages.${otherLocale}.label`,
        )}
        onPress={() => App.setLocale(otherLocale)}
        testID="onboarding-language-switch"
      />
    </View>
  );
}

LanguageSwitch.displayName = 'LanguageSwitch';

export default LanguageSwitch;
