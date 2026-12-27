import React from 'react';
import Icon from '@components/Icon';
import useStyleUtils from '@hooks/useStyleUtils';
import useThemeStyles from '@hooks/useThemeStyles';
import DrinkData from '@libs/DrinkData';
import CONST from '@src/CONST';
import type {DrinkKey} from '@src/types/onyx';

type RecapDrinkIconProps = {
  drinkKey: DrinkKey;

  /** The width and height of the box the icon stands in, in points */
  size: number;

  /** The icon's colour */
  fill: string;
};

/**
 * A drink's icon. A small beer has the same icon as a beer, so it's drawn
 * smaller here, standing on the same floor as the others.
 */
function RecapDrinkIcon({drinkKey, size, fill}: RecapDrinkIconProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const icon = DrinkData.find(drink => drink.key === drinkKey)?.icon;

  if (!icon) {
    return null;
  }

  return (
    <Icon
      src={icon}
      width={size}
      height={size}
      fill={fill}
      additionalStyles={[
        StyleUtils.getWidthAndHeightStyle(size, size),
        drinkKey === CONST.DRINKS.KEYS.SMALL_BEER && styles.recapSmallBeerIcon,
      ]}
    />
  );
}

RecapDrinkIcon.displayName = 'RecapDrinkIcon';

export type {RecapDrinkIconProps};
export default RecapDrinkIcon;
