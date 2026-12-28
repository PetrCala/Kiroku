import React from 'react';
import {View} from 'react-native';
import GroupTile from '@components/Groups/GroupTile';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import type {PaletteTone} from '@components/PaletteTile';
import useThemeStyles from '@hooks/useThemeStyles';
import type {PlusAdId} from '@libs/Plus/plan';
import {PALETTES, PLUS_PALETTES} from '@libs/SessionColorPalettes';
import type IconAsset from '@src/types/utils/IconAsset';
import PaletteTiles from './PaletteTiles';
import PlusAdPhoto from './PlusAdPhoto';

/** Nine days for the card on Home. Green is a day without a drink. */
const NINE_DAYS: ReadonlyArray<readonly PaletteTone[]> = [
  ['green', 'yellow', 'orange'],
  ['yellow', 'red', 'green'],
  ['orange', 'green', 'yellow'],
];

/** Three weeks for the page over it. */
const THREE_WEEKS: ReadonlyArray<readonly PaletteTone[]> = [
  ['green', 'green', 'green', 'yellow', 'orange', 'green', 'green'],
  ['green', 'orange', 'green', 'green', 'yellow', 'red', 'green'],
  ['green', 'green', 'yellow', 'green', 'orange', 'orange', 'yellow'],
];

/** The palette that an ad's tiles are in. */
const AD_PALETTES = {
  ad_free: PALETTES.brand,
  palette: PLUS_PALETTES.happyHour,
  spritz: PLUS_PALETTES.spritz,
  coin: PLUS_PALETTES.merlot,
};

/** Keys of `CONST.GROUP.ICONS`. */
const CREW_ICONS = [
  ['fox', 'beer', 'owl', 'pizza'],
  ['bear', 'cat', 'burger', 'octopus'],
] as const;

type SamplePhoto = {drink: IconAsset; color: string};

const {happyHour, spritz, absinthe, aviation} = PLUS_PALETTES;
const PHOTOS: ReadonlyArray<readonly SamplePhoto[]> = [
  [
    {drink: KirokuIcons.Beer, color: spritz.yellow},
    {drink: KirokuIcons.Cocktail, color: happyHour.orange},
    {drink: KirokuIcons.Wine, color: aviation.orange},
    {drink: KirokuIcons.Beer, color: absinthe.orange},
  ],
  [
    {drink: KirokuIcons.Wine, color: absinthe.yellow},
    {drink: KirokuIcons.Beer, color: spritz.orange},
    {drink: KirokuIcons.Cocktail, color: aviation.yellow},
    {drink: KirokuIcons.Wine, color: happyHour.yellow},
  ],
];

type PlusAdPictureProps = {
  id: PlusAdId;

  /** The page over Home has room for three weeks and eight crews or photos */
  isLarge?: boolean;
};

/**
 * What an ad is about, drawn with the app's own things: the calendar's tiles in
 * a palette, crews, or photos. Screen readers skip it.
 */
function PlusAdPicture({id, isLarge = false}: PlusAdPictureProps) {
  const styles = useThemeStyles();
  const perRow = isLarge ? 4 : 2;
  const gap = isLarge ? 14 : 6;

  if (id === 'crews') {
    return (
      <View style={styles.plusAdTiles(gap, false)}>
        {CREW_ICONS.map(icons => (
          <View key={icons[0]} style={styles.plusAdTiles(gap, true)}>
            {icons.slice(0, perRow).map(icon => (
              <GroupTile
                key={icon}
                icon={icon}
                name={undefined}
                size={isLarge ? 72 : 52}
              />
            ))}
          </View>
        ))}
      </View>
    );
  }
  if (id === 'photos') {
    return (
      <View style={styles.plusAdTiles(gap, false)}>
        {PHOTOS.map(photos => (
          <View key={photos[0].color} style={styles.plusAdTiles(gap, true)}>
            {photos.slice(0, perRow).map(({drink, color}) => (
              <PlusAdPhoto
                key={color}
                drink={drink}
                color={color}
                size={isLarge ? 72 : 52}
              />
            ))}
          </View>
        ))}
      </View>
    );
  }
  return isLarge ? (
    <PaletteTiles
      palette={AD_PALETTES[id]}
      rows={THREE_WEEKS}
      size={42}
      gap={6}
      firstDay={7}
    />
  ) : (
    <PaletteTiles
      palette={AD_PALETTES[id]}
      rows={NINE_DAYS}
      size={34}
      gap={5}
    />
  );
}

PlusAdPicture.displayName = 'PlusAdPicture';

export default PlusAdPicture;
export {PHOTOS as SAMPLE_PHOTOS};
