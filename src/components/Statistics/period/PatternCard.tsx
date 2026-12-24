import React from 'react';
import {View} from 'react-native';
import Text from '@components/Text';
import useThemeStyles from '@hooks/useThemeStyles';
import BarChart from './chart/BarChart';
import type {AxisLabel, ChartBar, LabelAnchor} from './chart/geometry';
import type {ChartTone} from './chart/tones';
import useBarSelection from './chart/useBarSelection';
import SessionsLink from './SessionsLink';
import StatCard from './StatCard';
import useChartWidth from './useChartWidth';

const PLOT_HEIGHT = 96;

type PatternReading = {
  name: string;

  /** "4.2 units on average" */
  value: string;
  sessions?: string;
};

type PatternCardProps = {
  title: string;
  sentence: string;
  footnote: string;
  chartKey: string;
  bars: readonly ChartBar[];
  tones: readonly ChartTone[];
  labels: readonly AxisLabel[];
  labelAnchor?: LabelAnchor;
  readBar: (index: number) => PatternReading;
  onOpenBar: (index: number) => void;
  formatTick: (value: number) => string;
  testID: string;
};

/** A habit in one colour: which weekdays, or which hours, hold the units. */
function PatternCard({
  title,
  sentence,
  footnote,
  chartKey,
  bars,
  tones,
  labels,
  labelAnchor,
  readBar,
  onOpenBar,
  formatTick,
  testID,
}: PatternCardProps) {
  const styles = useThemeStyles();
  const [width, onLayout] = useChartWidth();
  const [selectedIndex, onSelect] = useBarSelection(chartKey, bars.length);
  const reading = selectedIndex === null ? undefined : readBar(selectedIndex);

  return (
    <StatCard title={title} footnote={footnote} testID={testID}>
      <View style={styles.statsPatternHeadline}>
        <Text
          style={[styles.statsText, !!reading && styles.opacity0]}
          aria-hidden={!!reading}>
          {sentence}
        </Text>
        {!!reading && selectedIndex !== null && (
          <View
            style={[
              styles.statsReading,
              styles.flexRow,
              styles.alignItemsCenter,
              styles.gap2,
            ]}>
            <View style={styles.flex1}>
              <Text style={styles.statsCardTitle} numberOfLines={1}>
                {reading.name}
              </Text>
              <Text style={styles.statsNote} numberOfLines={1}>
                {reading.value}
              </Text>
            </View>
            {!!reading.sessions && (
              <SessionsLink
                text={reading.sessions}
                onPress={() => onOpenBar(selectedIndex)}
                testID={`${testID}-sessions-link`}
              />
            )}
          </View>
        )}
      </View>
      <View onLayout={onLayout}>
        <BarChart
          bars={bars}
          tones={tones}
          width={width}
          height={PLOT_HEIGHT}
          labels={labels}
          labelAnchor={labelAnchor}
          formatTick={formatTick}
          selectedIndex={selectedIndex}
          onSelect={onSelect}
          accessibilityLabel={`${title}. ${sentence}`}
          valueText={reading ? `${reading.name}, ${reading.value}` : undefined}
          testID={`${testID}-chart`}
        />
      </View>
    </StatCard>
  );
}

PatternCard.displayName = 'PatternCard';

export default PatternCard;
export type {PatternCardProps, PatternReading};
