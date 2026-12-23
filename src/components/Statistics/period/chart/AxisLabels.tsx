import React from 'react';
import Text from '@components/Text';
import useThemeStyles from '@hooks/useThemeStyles';
import {estimateTextWidth, getBarSlot} from './geometry';
import type {AxisLabel, LabelAnchor} from './geometry';
import {AXIS_FONT_SIZE} from './metrics';

const LABEL_TOP = 4;

type AxisLabelsProps = {
  labels: readonly AxisLabel[];
  count: number;
  plotWidth: number;

  /** Where the plot's baseline is. */
  top: number;

  /** Under the middle of the bar, or starting where the bar's slot does. */
  anchor: LabelAnchor;

  selectedIndex: number | null;
};

/** What the bars stand for, under the baseline. */
function AxisLabels({
  labels,
  count,
  plotWidth,
  top,
  anchor,
  selectedIndex,
}: AxisLabelsProps) {
  const styles = useThemeStyles();

  return labels.map(({index, text}) => {
    const slot = getBarSlot(index, count, plotWidth);
    // Wider than the text, so a label is never cut where the estimate is low.
    const width = Math.ceil(estimateTextWidth(text, AXIS_FONT_SIZE) * 1.3) + 4;
    const left =
      anchor === 'center' ? Math.max(-2, slot.center - width / 2) : slot.x;
    return (
      <Text
        key={index}
        numberOfLines={1}
        textAlign={anchor === 'center' ? 'center' : 'left'}
        style={[
          styles.statsAxisText,
          styles.statsAxisLabel(left, top + LABEL_TOP, width),
          index === selectedIndex && styles.statsAxisTextStrong,
        ]}>
        {text}
      </Text>
    );
  });
}

AxisLabels.displayName = 'AxisLabels';

export default AxisLabels;
