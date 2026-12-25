import React from 'react';
import {View} from 'react-native';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import MenuItem from '@components/MenuItem';
import useThemeStyles from '@hooks/useThemeStyles';
import Navigation from '@libs/Navigation/Navigation';
import {isLabAvailable} from '@libs/Plus/lab';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';

/**
 * The way to the Plus lab, last in Settings. Not there in production. In English
 * only, like the lab itself: it's for whoever tests the app.
 */
function PlusLabRow() {
  const styles = useThemeStyles();

  if (!isLabAvailable()) {
    return null;
  }
  return (
    <View style={[styles.mh3, styles.pb4]}>
      <MenuItem
        wrapperStyle={styles.sectionMenuItem}
        title="Plus lab"
        icon={KirokuIcons.SupporterCoin}
        iconType={CONST.ICON_TYPE_ICON}
        displayInDefaultIconColor
        hoverAndPressStyle={styles.hoveredComponentBG}
        isPaneMenu
        onPress={() => Navigation.navigate(ROUTES.SETTINGS_PLUS_LAB)}
      />
    </View>
  );
}

PlusLabRow.displayName = 'PlusLabRow';

export default PlusLabRow;
