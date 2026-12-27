import React, {memo} from 'react';
import {View} from 'react-native';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useThemeStyles from '@hooks/useThemeStyles';
import type {Period, PeriodTotals} from '@libs/Statistics/ledger';
import CONST from '@src/CONST';
import type {StatisticsWords} from '../words';

type PeriodRowProps = {
  totals: PeriodTotals;
  words: StatisticsWords;
  isSelected: boolean;

  /** Whether the totals can be trusted yet. */
  isLoaded: boolean;
  onSelect: (period: Period) => void;
};

/** One period in the list of all of them. */
function PeriodRow({
  totals: {period, units, drinkingDays},
  words,
  isSelected,
  isLoaded,
  onSelect,
}: PeriodRowProps) {
  const styles = useThemeStyles();
  const name = words.periodName(period);
  const unitsText = isLoaded ? words.units(units) : '';
  const daysText = isLoaded ? words.daysWithDrinks(drinkingDays) : '';

  return (
    <PressableWithFeedback
      onPress={() => onSelect(period)}
      role={CONST.ROLE.BUTTON}
      accessibilityLabel={[name, unitsText, daysText]
        .filter(Boolean)
        .join(', ')}
      aria-selected={isSelected}
      style={[styles.statsPeriodRow, isSelected && styles.statsPeriodSelected]}
      testID={`statistics-period-row-${-period.offset}`}>
      <Text style={[styles.statsCardTitle, styles.flex1]} numberOfLines={2}>
        {name}
      </Text>
      <View style={styles.alignItemsEnd}>
        <Text style={styles.statsCardTitle}>{unitsText}</Text>
        <Text style={styles.statsNote}>{daysText}</Text>
      </View>
    </PressableWithFeedback>
  );
}

PeriodRow.displayName = 'PeriodRow';

// By hand, because on the web the list renders every row it holds again with
// each few that it adds, and the compiler doesn't reach into `renderItem`.
export default memo(PeriodRow);
