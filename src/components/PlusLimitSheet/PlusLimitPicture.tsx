import React from 'react';
import type {ReactNode} from 'react';
import {View} from 'react-native';
import GroupTile from '@components/Groups/GroupTile';
import PaletteTile from '@components/PaletteTile';
import type {PaletteTone} from '@components/PaletteTile';
import PlusAdPhoto from '@components/PlusAds/PlusAdPhoto';
import {SAMPLE_PHOTOS} from '@components/PlusAds/PlusAdPicture';
import ProfileImage from '@components/ProfileImage';
import useThemeStyles from '@hooks/useThemeStyles';
import {PLUS_PALETTES} from '@libs/SessionColorPalettes';
import type {PlusSheetFeature} from './getPlusLimitTexts';

const TILE_SIZE = 60;

/** The radius of each kind of tile, which its rim follows. */
const CREW_RADIUS = 18;
const PHOTO_RADIUS = 10;

/** Keys of `CONST.GROUP.ICONS`. */
const CREWS = ['fox', 'beer', 'bear'] as const;

/** A day without a drink, and then more and more. */
const TONES: readonly PaletteTone[] = ['green', 'yellow', 'orange', 'red'];

type RowProps = {
  /** The tiles. The last one is the one that doesn't fit any more */
  tiles: Array<{key: string; content: ReactNode}>;

  radius: number;
};

/** What there is, one tile over the other, and in dashes the one too many. */
function Row({tiles, radius}: RowProps) {
  const styles = useThemeStyles();

  return tiles.map(({key, content}, index) => {
    const isExtra = index === tiles.length - 1;
    return (
      <View
        key={key}
        style={[
          styles.plusLimitSheetTile,
          styles.plusLimitSheetTileRadius(radius),
          index > 0 && styles.plusLimitSheetTileNext,
          isExtra && styles.plusLimitSheetTileExtra,
        ]}>
        <View
          style={isExtra ? styles.plusLimitSheetTileExtraContent : undefined}>
          {content}
        </View>
      </View>
    );
  });
}

Row.displayName = 'Row';

type PlusLimitPictureProps = {feature: PlusSheetFeature};

/** A picture of what ran out, on top of the sheet. Screen readers skip it. */
function PlusLimitPicture({feature}: PlusLimitPictureProps) {
  const styles = useThemeStyles();

  const renderPicture = () => {
    switch (feature) {
      case 'OWN_CREWS':
        return (
          <Row
            radius={CREW_RADIUS}
            tiles={CREWS.map(icon => ({
              key: icon,
              content: (
                <GroupTile icon={icon} name={undefined} size={TILE_SIZE} />
              ),
            }))}
          />
        );
      case 'SESSION_PHOTOS':
        return (
          <Row
            radius={PHOTO_RADIUS}
            tiles={SAMPLE_PHOTOS[0].slice(0, 3).map(({drink, color}) => ({
              key: color,
              content: (
                <PlusAdPhoto drink={drink} color={color} size={TILE_SIZE} />
              ),
            }))}
          />
        );
      case 'SHARED_SESSION_PEOPLE':
        return (
          <Row
            radius={TILE_SIZE / 2}
            tiles={['first', 'second', 'third'].map(key => ({
              key,
              content: (
                <ProfileImage
                  photoUrl={undefined}
                  style={styles.plusLimitSheetFace}
                />
              ),
            }))}
          />
        );
      case 'CUSTOM_PALETTE':
        return (
          <View style={styles.plusAdTiles(8, true)}>
            {TONES.map(tone => (
              <PaletteTile
                key={tone}
                palette={PLUS_PALETTES.happyHour}
                tone={tone}
              />
            ))}
          </View>
        );
      default:
        return feature satisfies never;
    }
  };

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      style={styles.plusLimitSheetPicture}>
      {renderPicture()}
    </View>
  );
}

PlusLimitPicture.displayName = 'PlusLimitPicture';

export default PlusLimitPicture;
