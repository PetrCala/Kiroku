import React from 'react';
import {View} from 'react-native';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import MenuItemWithTopDescription from '@components/MenuItemWithTopDescription';
import ScreenWrapper from '@components/ScreenWrapper';
import Switch from '@components/Switch';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import Navigation from '@libs/Navigation/Navigation';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import type {Timezone} from '@src/types/onyx/UserData';
import {getCanonicalTimezone, getDeviceTimezone} from '@libs/TimezoneUtils';
import type {StackScreenProps} from '@react-navigation/stack';
import type {SettingsNavigatorParamList} from '@libs/Navigation/types';
import type SCREENS from '@src/SCREENS';
import useCurrentUserData from '@hooks/useCurrentUserData';
import * as UserData from '@userActions/UserData';

type TimezoneInitialScreenProps = StackScreenProps<
  SettingsNavigatorParamList,
  typeof SCREENS.SETTINGS.ACCOUNT.TIMEZONE
>;

// eslint-disable-next-line @typescript-eslint/no-unused-vars
function TimezoneInitialScreen({route}: TimezoneInitialScreenProps) {
  const styles = useThemeStyles();
  const userData = useCurrentUserData();
  const timezone: Timezone = userData?.timezone ?? CONST.DEFAULT_TIME_ZONE;
  const selectedTimezone = getCanonicalTimezone(
    timezone.selected ?? CONST.DEFAULT_TIME_ZONE.selected,
  );

  const {translate} = useLocalize();

  /**
   * Switching to automatic moves the account to the device's timezone at once.
   * Switching it off keeps the timezone there was.
   */
  const updateAutomaticTimezone = (isAutomatic: boolean) => {
    UserData.updateAutomaticTimezone(
      {
        automatic: isAutomatic,
        selected: isAutomatic ? getDeviceTimezone() : selectedTimezone,
      },
      {isUserChange: true},
    );
  };

  return (
    <ScreenWrapper testID={TimezoneInitialScreen.displayName}>
      <HeaderWithBackButton
        title={translate('timezoneScreen.timezone')}
        onBackButtonPress={Navigation.goBack}
      />
      <View style={styles.flex1}>
        <View style={[styles.ph5]}>
          <Text style={[styles.mb5]}>
            {translate('timezoneScreen.isShownOnProfile')}
          </Text>
          <View
            style={[
              styles.flexRow,
              styles.mb5,
              styles.mr2,
              styles.alignItemsCenter,
              styles.justifyContentBetween,
            ]}>
            <Text style={[styles.flexShrink1, styles.mr2]}>
              {translate('timezoneScreen.getLocationAutomatically')}
            </Text>
            <Switch
              accessibilityLabel={translate(
                'timezoneScreen.getLocationAutomatically',
              )}
              isOn={!!timezone.automatic}
              onToggle={updateAutomaticTimezone}
            />
          </View>
        </View>
        <MenuItemWithTopDescription
          title={selectedTimezone}
          description={translate('timezoneScreen.timezone')}
          shouldShowRightIcon
          disabled={timezone.automatic}
          onPress={() => Navigation.navigate(ROUTES.SETTINGS_TIMEZONE_SELECT)}
        />
      </View>
    </ScreenWrapper>
  );
}

TimezoneInitialScreen.displayName = 'TimezoneInitialScreen';

export default TimezoneInitialScreen;
