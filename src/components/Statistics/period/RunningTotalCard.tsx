import React from 'react';
import {View} from 'react-native';
import Svg, {Line} from 'react-native-svg';
import Text from '@components/Text';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import type {AxisLabel, LabelAnchor} from './chart/geometry';
import LineChart from './chart/LineChart';
import {
  COMPARISON_DASH,
  COMPARISON_LINE_WIDTH,
  LINE_WIDTH,
} from './chart/metrics';
import useBarSelection from './chart/useBarSelection';
import StatCard from './StatCard';
import useChartWidth from './useChartWidth';

const PLOT_HEIGHT = 112;

type RunningTotalReading = {
  /** "By 23 December" */
  until: string;
  current: string;
  before: string;
  valueText: string;
};

type RunningTotalCardProps = {
  title: string;
  chartKey: string;

  /** One value for each day so far. */
  current: readonly number[];
  currentName: string;

  /** One value for each day of the whole period before. */
  before: readonly number[];
  beforeName: string;

  labels: readonly AxisLabel[];
  labelAnchor: LabelAnchor;

  /** The two totals with no day selected. */
  overall: RunningTotalReading;

  /** The two totals after so many days, from 0. */
  readDay: (index: number) => RunningTotalReading;
  stepSize: number;
  formatValue: (value: number) => string;
  accessibilityLabel: string;
};

type LegendItemProps = {
  name: string;
  value: string;

  /** The period before, whose line is dashed. */
  isComparison?: boolean;
};

/** Two dashes and the gap between them. */
const LEGEND_LINE_LENGTH = 13;

function LegendItem({name, value, isComparison = false}: LegendItemProps) {
  const styles = useThemeStyles();
  const theme = useTheme();

  return (
    <View
      style={[
        styles.flexRow,
        styles.alignItemsCenter,
        styles.gap1,
        styles.flexShrink1,
      ]}>
      <Svg width={LEGEND_LINE_LENGTH} height={LINE_WIDTH}>
        <Line
          x1={0}
          x2={LEGEND_LINE_LENGTH}
          y1={LINE_WIDTH / 2}
          y2={LINE_WIDTH / 2}
          stroke={isComparison ? theme.chartComparison : theme.chartInk}
          strokeWidth={isComparison ? COMPARISON_LINE_WIDTH : LINE_WIDTH}
          strokeDasharray={isComparison ? COMPARISON_DASH : undefined}
        />
      </Svg>
      {/* Two years in one name are wider than a small phone with large text. */}
      <Text style={[styles.statsNote, styles.flexShrink1]}>{name}</Text>
      <Text style={styles.statsCardTitle}>{value}</Text>
    </View>
  );
}

LegendItem.displayName = 'LegendItem';

/** This period day by day against the one before, both from their first day. */
function RunningTotalCard({
  title,
  chartKey,
  current,
  currentName,
  before,
  beforeName,
  labels,
  labelAnchor,
  overall,
  readDay,
  stepSize,
  formatValue,
  accessibilityLabel,
}: RunningTotalCardProps) {
  const styles = useThemeStyles();
  const [width, onLayout] = useChartWidth();
  const [selectedIndex, onSelect] = useBarSelection(chartKey, current.length);
  const reading = selectedIndex === null ? overall : readDay(selectedIndex);

  return (
    <StatCard title={title} testID="statistics-running-card">
      <View style={styles.statsLegend}>
        <LegendItem name={currentName} value={reading.current} />
        <LegendItem name={beforeName} value={reading.before} isComparison />
      </View>
      <Text style={[styles.statsNote, styles.mb2]}>{reading.until}</Text>
      <View onLayout={onLayout}>
        <LineChart
          current={current}
          before={before}
          width={width}
          height={PLOT_HEIGHT}
          labels={labels}
          labelAnchor={labelAnchor}
          formatValue={formatValue}
          stepSize={stepSize}
          selectedIndex={selectedIndex}
          onSelect={onSelect}
          accessibilityLabel={accessibilityLabel}
          valueText={selectedIndex === null ? undefined : reading.valueText}
          testID="statistics-running-chart"
        />
      </View>
    </StatCard>
  );
}

RunningTotalCard.displayName = 'RunningTotalCard';

export default RunningTotalCard;
export type {RunningTotalCardProps, RunningTotalReading};
