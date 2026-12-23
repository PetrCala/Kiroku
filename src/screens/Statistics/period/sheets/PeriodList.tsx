import React from 'react';
import {FlatList} from 'react-native';
import useStyledSafeAreaInsets from '@hooks/useStyledSafeAreaInsets';
import useThemeStyles from '@hooks/useThemeStyles';
import {listPeriods} from '@libs/Statistics/ledger';
import type {Ledger, Period, PeriodOptions} from '@libs/Statistics/ledger';
import variables from '@styles/variables';
import type {StatisticsWords} from '../words';
import PeriodRow from './PeriodRow';

/** Shows that there are newer ones above the period on screen. */
const ROWS_ABOVE_SELECTED = 2;
const ROWS_TO_FILL_SHEET = 12;

/** In heights of the sheet: what's in it, and one above and below for a scroll. */
const WINDOW_SIZE = 3;

function getRowLayout(_: unknown, index: number) {
  const length = variables.statsPeriodRowHeight;
  return {length, offset: length * index, index};
}

type PeriodListProps = {
  ledger: Ledger;
  period: Period;
  options: Omit<PeriodOptions, 'firstDay'>;
  words: StatisticsWords;
  onSelect: (period: Period) => void;

  /** Whether the totals of a period can be trusted yet. */
  isLoaded: (period: Period) => boolean;
};

/** Every period of the chosen length with its figures. Pressing one goes there. */
function PeriodList({
  ledger,
  period: current,
  options,
  words,
  onSelect,
  isLoaded,
}: PeriodListProps) {
  const styles = useThemeStyles();
  const {paddingBottom} = useStyledSafeAreaInsets();
  const periods = listPeriods(ledger, current.kind, options);
  const selectedIndex = periods.findIndex(
    ({period}) => period.offset === current.offset,
  );

  return (
    <FlatList
      data={periods}
      keyExtractor={({period}) => String(period.offset)}
      renderItem={({item}) => (
        <PeriodRow
          totals={item}
          words={words}
          isSelected={item.period.offset === current.offset}
          isLoaded={isLoaded(item.period)}
          onSelect={onSelect}
        />
      )}
      contentContainerStyle={styles.statsSheetList(paddingBottom)}
      // Opens at the period on screen, however far back that is.
      initialScrollIndex={Math.max(0, selectedIndex - ROWS_ABOVE_SELECTED)}
      getItemLayout={getRowLayout}
      initialNumToRender={ROWS_TO_FILL_SHEET}
      maxToRenderPerBatch={ROWS_TO_FILL_SHEET}
      windowSize={WINDOW_SIZE}
      testID="statistics-period-list"
    />
  );
}

PeriodList.displayName = 'PeriodList';

export default PeriodList;
