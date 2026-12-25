import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {PLUS_PALETTES} from '@libs/SessionColorPalettes';
import variables from '@styles/variables';
import type IconAsset from '@src/types/utils/IconAsset';
import PlusCoin from './PlusCoin';

/** What a perk of Kiroku Plus has a picture of. */
type PlusPerkPicture =
  'noAds' | 'palettes' | 'ownPalette' | 'coin' | 'crews' | 'people' | 'photos';

const ICONS: Record<
  Exclude<PlusPerkPicture, 'palettes' | 'coin'>,
  IconAsset
> = {
  noAds: KirokuIcons.NoAds,
  ownPalette: KirokuIcons.Drop,
  crews: KirokuIcons.Users,
  people: KirokuIcons.AddUser,
  photos: KirokuIcons.Camera,
};

/** Four of the brightest colors that come with Plus. */
const {green, yellow, orange, red} = PLUS_PALETTES.happyHour;
const SWATCHES = [green, yellow, orange, red];

type PlusPerkIconProps = {picture: PlusPerkPicture};

/** The little picture before a perk, in the list and on the member's links. */
function PlusPerkIcon({picture}: PlusPerkIconProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();

  if (picture === 'coin') {
    return <PlusCoin size={variables.iconSizeNormal} />;
  }
  if (picture === 'palettes') {
    return (
      <View style={styles.plusPerkSwatches}>
        {SWATCHES.map(color => (
          <View
            key={color}
            style={[
              styles.plusPerkSwatch,
              StyleUtils.getBackgroundColorStyle(color),
            ]}
          />
        ))}
      </View>
    );
  }
  return (
    <Icon
      src={ICONS[picture]}
      fill={theme.brandInk}
      width={variables.iconSizeNormal}
      height={variables.iconSizeNormal}
    />
  );
}

PlusPerkIcon.displayName = 'PlusPerkIcon';

export default PlusPerkIcon;
export type {PlusPerkPicture};
