import React from 'react';
import {View} from 'react-native';
import BarChart from '@components/Statistics/period/chart/BarChart';
import {getInkTones} from '@components/Statistics/period/chart/tones';
import useBarSelection from '@components/Statistics/period/chart/useBarSelection';
import useChartWidth from '@components/Statistics/period/useChartWidth';
import Text from '@components/Text';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {bucketWindow} from '@libs/Statistics/ledger';
import type {
  Bucket,
  Ledger,
  Period,
  WindowOptions,
} from '@libs/Statistics/ledger';
import type {DrinkKey} from '@src/types/onyx/Drinks';
import {getAxis, getPlainBars, getSessions} from '../figures';
import type {StatisticsWords} from '../words';
import SessionList from './SessionList';

const PLOT_HEIGHT = 110;
const SHEET_CHROME_WIDTH = 32;

type DrinkDetailsProps = {
  drinkKey: DrinkKey;
  ledger: Ledger;
  period: Period;
  options: WindowOptions;
  words: StatisticsWords;

  /** What the selected bar is let go with, besides another drink. */
  chartKey: string;
};

function sum(buckets: readonly Bucket[], figure: 'drinks' | 'units'): number {
  return buckets.reduce((total, bucket) => total + bucket[figure], 0);
}

/** One drink over the period on screen, and the sessions it was in. */
function DrinkDetails({
  drinkKey,
  ledger,
  period,
  options,
  words,
  chartKey,
}: DrinkDetailsProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const [width, onLayout] = useChartWidth(SHEET_CHROME_WIDTH);

  const buckets = bucketWindow(ledger, period.window, period.grain, {
    ...options,
    drinkKey,
  });
  const axis = getAxis(period, buckets, words.axis);
  const [selectedIndex, onSelect] = useBarSelection(
    `${drinkKey}:${chartKey}`,
    buckets.length,
  );
  const selected = selectedIndex === null ? undefined : buckets[selectedIndex];
  const reading =
    selected &&
    `${words.barName(selected, period.grain, ledger.firstDay)}: ${words.drinks(selected.drinks)}, ${words.units(selected.units)}`;

  return (
    <SessionList
      records={getSessions(ledger, {
        window: selected ?? period.window,
        drinkKey,
      })}
      words={words}
      header={
        <View style={[styles.ph4, styles.pb2]}>
          <View style={styles.statsTwoLines}>
            <Text style={styles.statsText} numberOfLines={2}>
              {reading ??
                `${words.periodName(period)}: ${words.drinks(sum(buckets, 'drinks'))}, ${words.units(sum(buckets, 'units'))}`}
            </Text>
          </View>
          <View onLayout={onLayout}>
            <BarChart
              bars={getPlainBars(buckets)}
              tones={getInkTones(theme)}
              width={width}
              height={PLOT_HEIGHT}
              labels={axis.labels}
              labelAnchor={axis.labelAnchor}
              formatTick={words.figure}
              selectedIndex={selectedIndex}
              onSelect={onSelect}
              accessibilityLabel={`${words.drinkName(drinkKey)}, ${words.periodName(period)}`}
              valueText={reading}
              testID="statistics-drink-chart"
            />
          </View>
        </View>
      }
    />
  );
}

DrinkDetails.displayName = 'DrinkDetails';

export default DrinkDetails;
