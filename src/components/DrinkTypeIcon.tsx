import React from 'react';
import {View} from 'react-native';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import DrinkData from '@libs/DrinkData';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import type {DrinkKey} from '@src/types/onyx';
import Icon from './Icon';

type DrinkTypeIconProps = {
  drinkKey: DrinkKey;
};

/** A drink type's icon in a box of one width, so names beside it line up. */
function DrinkTypeIcon({drinkKey}: DrinkTypeIconProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const icon = DrinkData.find(drink => drink.key === drinkKey)?.icon;
  const iconSize =
    drinkKey === CONST.DRINKS.KEYS.SMALL_BEER
      ? variables.drinkTypeIconSizeSmall
      : variables.drinkTypeIconSize;

  return (
    <View style={styles.drinkTypeIcon}>
      {!!icon && (
        <Icon src={icon} width={iconSize} height={iconSize} fill={theme.text} />
      )}
    </View>
  );
}

DrinkTypeIcon.displayName = 'DrinkTypeIcon';

export default DrinkTypeIcon;
