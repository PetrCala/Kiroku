import React from 'react';
import {View} from 'react-native';
import Svg, {Line} from 'react-native-svg';
import Text from '@components/Text';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import CONST from '@src/CONST';
import BarChart from './chart/BarChart';
import type {AxisLabel, ChartBar, LabelAnchor} from './chart/geometry';
import {DAY_TONE} from './chart/tones';
import type {ChartTone} from './chart/tones';
import useBarSelection from './chart/useBarSelection';
import SessionsLink from './SessionsLink';
import StatCard from './StatCard';
import Swatch from './Swatch';
import useChartWidth from './useChartWidth';

const PLOT_HEIGHT = 168;
const DASH_WIDTH = 16;

/** The split of a total by the colour of the days it was drunk on. */
type ToneSplit = {
  /** What the figures are, begun here and finished by each name */
  caption: string;
  columns: ReadonlyArray<{tone: number; name: string; value: string}>;
};

/** A selected bar in words. */
type UnitsBarReading = {
  /** "Fri 12 Dec" */
  name: string;
  value: string;

  /** "units", in the form the value takes */
  unit: string;

  /** What kind of day it was, or how many days with drinks there were */
  caption: string;

  /** The colour that the caption names, for a bar that is one day */
  captionTone?: number;

  /** Left out where there are no sessions to open. */
  sessions?: string;
  split?: ToneSplit;

  /** All of it as one phrase, for a screen reader */
  valueText: string;
};

type UnitsCardProps = {
  title: string;
  total: string;
  unit: string;
  sentence: string;

  /** Since when there is anything to compare, when that's part of the story. */
  note?: string;

  /** Changes with the period, and with it the selection goes. */
  chartKey: string;
  bars: readonly ChartBar[];
  tones: readonly ChartTone[];
  labels: readonly AxisLabel[];
  labelAnchor: LabelAnchor;
  average?: {value: number; text: string};

  /** Left out where a bar is a day, which has one colour. */
  split?: ToneSplit;

  readBar: (index: number) => UnitsBarReading;
  onOpenBar: (index: number) => void;
  formatTick: (value: number) => string;
};

type SplitRowProps = {
  split: ToneSplit;
  tones: readonly ChartTone[];
};

/** The colours of the bars with their units: a legend that is also the table. */
function SplitRow({split, tones}: SplitRowProps) {
  const styles = useThemeStyles();

  return (
    <View style={styles.mt2} testID="statistics-units-split">
      <Text style={styles.statsAxisText}>{split.caption}</Text>
      <View style={[styles.flexRow, styles.mt1, styles.gap2]}>
        {split.columns.map(({tone, name, value}) => (
          <View key={tone} style={styles.flex1}>
            <View
              style={[styles.flexRow, styles.alignItemsCenter, styles.gap1]}>
              <Swatch tone={tones[tone]} />
              <Text style={[styles.statsAxisText, styles.flexShrink1]}>
                {name}
              </Text>
            </View>
            <Text style={styles.statsCardTitle}>{value}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

SplitRow.displayName = 'SplitRow';

/**
 * The period's units and how they were spread. The selected bar takes the place
 * of the headline. It's kept here and not on the screen, so that a finger moving
 * over the bars draws this card and no other.
 */
function UnitsCard({
  title,
  total,
  unit,
  sentence,
  note,
  chartKey,
  bars,
  tones,
  labels,
  labelAnchor,
  average,
  split,
  readBar,
  onOpenBar,
  formatTick,
}: UnitsCardProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const [width, onLayout] = useChartWidth();
  const [selectedIndex, onSelect] = useBarSelection(chartKey, bars.length);
  const reading = selectedIndex === null ? undefined : readBar(selectedIndex);

  return (
    <StatCard testID="statistics-units-card">
      <View>
        {/* Stays in the layout under a selected bar, so nothing below moves. */}
        <View
          style={!!reading && styles.opacity0}
          aria-hidden={!!reading}
          testID="statistics-units-headline">
          <Text style={styles.statsCardTitle} role={CONST.ROLE.HEADING}>
            {title}
          </Text>
          <Text style={styles.statsHeroNumber} testID="statistics-units-total">
            {total}
            <Text style={styles.statsHeroUnit}>{` ${unit}`}</Text>
          </Text>
          <Text style={styles.statsText} testID="statistics-units-sentence">
            {sentence}
          </Text>
          {!!note && <Text style={styles.statsNote}>{note}</Text>}
        </View>
        {!!reading && selectedIndex !== null && (
          <View style={styles.statsReading} testID="statistics-units-selected">
            <Text style={styles.statsCardTitle} numberOfLines={1}>
              {reading.name}
            </Text>
            <View style={[styles.flexRow, styles.alignItemsCenter]}>
              <Text
                style={[styles.statsHeroNumber, styles.flex1]}
                numberOfLines={1}>
                {reading.value}
                <Text style={styles.statsHeroUnit}>{` ${reading.unit}`}</Text>
              </Text>
              {!!reading.sessions && (
                <SessionsLink
                  text={reading.sessions}
                  onPress={() => onOpenBar(selectedIndex)}
                  testID="statistics-units-sessions-link"
                />
              )}
            </View>
            <View
              style={[styles.flexRow, styles.alignItemsCenter, styles.gap2]}>
              {reading.captionTone !== undefined && (
                <Swatch tone={tones[reading.captionTone]} />
              )}
              <Text style={styles.statsText} numberOfLines={1}>
                {reading.caption}
              </Text>
            </View>
          </View>
        )}
      </View>
      {average ? (
        <View
          style={[
            styles.flexRow,
            styles.alignItemsCenter,
            styles.gap1,
            styles.mt3,
            styles.mb1,
          ]}>
          <Svg width={DASH_WIDTH} height={2}>
            <Line
              x1={0}
              x2={DASH_WIDTH}
              y1={1}
              y2={1}
              stroke={theme.textSupporting}
              strokeWidth={1.5}
              strokeDasharray={[6, 4]}
            />
          </Svg>
          <Text style={styles.statsAxisText}>{average.text}</Text>
        </View>
      ) : (
        <View style={styles.mt3} />
      )}
      <View onLayout={onLayout}>
        <BarChart
          bars={bars}
          tones={tones}
          zeroTone={DAY_TONE.ALCOHOL_FREE}
          width={width}
          height={PLOT_HEIGHT}
          labels={labels}
          labelAnchor={labelAnchor}
          average={average?.value}
          formatTick={formatTick}
          selectedIndex={selectedIndex}
          onSelect={onSelect}
          accessibilityLabel={`${title}: ${total} ${unit}. ${sentence}`}
          valueText={reading?.valueText}
          testID="statistics-units-chart"
        />
      </View>
      {!!split && <SplitRow split={reading?.split ?? split} tones={tones} />}
    </StatCard>
  );
}

UnitsCard.displayName = 'UnitsCard';

export default UnitsCard;
export type {ToneSplit, UnitsBarReading, UnitsCardProps};
