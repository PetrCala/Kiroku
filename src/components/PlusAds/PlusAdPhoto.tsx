import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {isLightHex} from '@libs/SessionColorPalettes';
import type IconAsset from '@src/types/utils/IconAsset';

/** How much of the photo the drink on it takes. */
const DRINK_SHARE = 0.5;

type PlusAdPhotoProps = {
  /** What's on it */
  drink: IconAsset;

  /** The colour behind that */
  color: string;

  /** The side of the photo */
  size: number;
};

/**
 * A photo from a night out, for a picture in an ad: a drink on a plain ground.
 * Nobody's real photo is ever in one.
 */
function PlusAdPhoto({drink, color, size}: PlusAdPhotoProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const StyleUtils = useStyleUtils();

  return (
    <View
      style={[
        styles.plusAdPhoto,
        StyleUtils.getWidthAndHeightStyle(size),
        StyleUtils.getBackgroundColorStyle(color),
      ]}>
      <Icon
        src={drink}
        width={size * DRINK_SHARE}
        height={size * DRINK_SHARE}
        fill={isLightHex(color) ? theme.textDark : theme.textLight}
      />
    </View>
  );
}

PlusAdPhoto.displayName = 'PlusAdPhoto';

export default PlusAdPhoto;
