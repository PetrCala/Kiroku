import React from 'react';
import {View} from 'react-native';
import PaletteTile from '@components/PaletteTile';
import type {PaletteTone} from '@components/PaletteTile';
import useThemeStyles from '@hooks/useThemeStyles';
import type {SessionColorPalette} from '@src/types/onyx';

type PaletteTilesProps = {
  palette: SessionColorPalette;

  /** The days, row by row */
  rows: ReadonlyArray<readonly PaletteTone[]>;

  /** The side of a tile, and the gap between two */
  size: number;
  gap: number;

  /** The number on the first tile. Without it there are none */
  firstDay?: number;
};

/** A piece of the calendar in a palette, as a picture for an ad. */
function PaletteTiles({palette, rows, size, gap, firstDay}: PaletteTilesProps) {
  const styles = useThemeStyles();

  return (
    <View style={styles.plusAdTiles(gap, false)}>
      {rows.map((tones, row) => {
        const daysAbove = rows.slice(0, row).flat().length;
        return (
          // The days never change places.
          // eslint-disable-next-line react/no-array-index-key
          <View key={row} style={styles.plusAdTiles(gap, true)}>
            {tones.map((tone, column) => (
              <PaletteTile
                // eslint-disable-next-line react/no-array-index-key -- as above
                key={column}
                palette={palette}
                tone={tone}
                size={size}
                day={
                  firstDay === undefined
                    ? undefined
                    : firstDay + daysAbove + column
                }
              />
            ))}
          </View>
        );
      })}
    </View>
  );
}

PaletteTiles.displayName = 'PaletteTiles';

export default PaletteTiles;
