import React from 'react';
import {View} from 'react-native';
import useStyleUtils from '@hooks/useStyleUtils';
import variables from '@styles/variables';
import type {SessionColorPalette} from '@src/types/onyx';
import Text from './Text';

/** How a day went, from none to the most: the names are a palette's fields. */
type PaletteTone = keyof SessionColorPalette;

type PaletteTileProps = {
  palette: SessionColorPalette;

  /** `green` is a day without a drink, and drawn as one. */
  tone: PaletteTone;

  /** The day in its corner. */
  day?: number;

  /**
   * The number in the middle. Only for a preview of somebody's own calendar:
   * no ad and nothing about Plus shows how much somebody drank.
   */
  units?: number;

  /** How wide and high it is. Defaults to the calendar's own size. */
  size?: number;
};

/**
 * A day of the calendar as a picture, in any palette and size. It's drawn by the
 * styles of the calendar itself, so it always looks like it.
 */
function PaletteTile({
  palette,
  tone,
  day,
  units,
  size = variables.sessionsCalendarDaySize,
}: PaletteTileProps) {
  const StyleUtils = useStyleUtils();
  const marking = {color: palette[tone], isAlcoholFree: tone === 'green'};

  return (
    <View
      style={StyleUtils.getSessionsCalendarDayCellStyle(marking, false, size)}>
      {day !== undefined && (
        <Text
          style={StyleUtils.getSessionsCalendarDayLabelStyle(marking, false)}>
          {day}
        </Text>
      )}
      {units !== undefined && (
        <Text style={StyleUtils.getSessionsCalendarDayUnitsTextStyle(marking)}>
          {units}
        </Text>
      )}
    </View>
  );
}

PaletteTile.displayName = 'PaletteTile';

export default PaletteTile;
export type {PaletteTileProps, PaletteTone};
