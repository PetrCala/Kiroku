import React from 'react';
import Text from '@components/Text';
import useThemeStyles from '@hooks/useThemeStyles';
import {estimateTextWidth} from './geometry';
import {AXIS_FONT_SIZE} from './metrics';

/** Between the end of the grid lines and their labels. */
const GUTTER_GAP = 5;

type GridLabelsProps = {
  ticks: ReadonlyArray<{value: number; text: string}>;
  width: number;
  gutter: number;

  /** Where in the plot a value lies, from its top. */
  getY: (value: number) => number;
};

/** The room to the right of the plot that the longest grid label needs. */
function getGridGutter(texts: readonly string[]): number {
  if (texts.length === 0) {
    return 0;
  }
  const widest = Math.max(
    ...texts.map(text => estimateTextWidth(text, AXIS_FONT_SIZE)),
  );
  return Math.ceil(widest) + GUTTER_GAP;
}

/** The numbers at the right end of the grid lines. */
function GridLabels({ticks, width, gutter, getY}: GridLabelsProps) {
  const styles = useThemeStyles();

  return ticks.map(({value, text}) => (
    <Text
      key={value}
      numberOfLines={1}
      style={[
        styles.statsAxisText,
        // The plot starts half a line below the top, so a label centred on its
        // line starts at the line's own height.
        styles.statsAxisLabel(width - gutter + GUTTER_GAP, getY(value)),
      ]}>
      {text}
    </Text>
  ));
}

GridLabels.displayName = 'GridLabels';

export default GridLabels;
export {getGridGutter};
