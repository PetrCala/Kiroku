import React from 'react';
import {View} from 'react-native';
import Text from '@components/Text';
import useThemeStyles from '@hooks/useThemeStyles';
import StatCard from './StatCard';

type AddsUpHalf = {
  value: string;
  label: string;

  /** Against the comparison: "2 fewer". Left out when nothing compares. */
  change?: string;
};

type AddsUpCardProps = {
  title: string;
  daysWithDrinks: AddsUpHalf;
  unitsADay: AddsUpHalf;

  /** The sign between the halves, for a screen reader. */
  timesLabel: string;

  /** What the change came from. */
  sentence?: string;
};

function Half({value, label, change}: AddsUpHalf) {
  const styles = useThemeStyles();

  return (
    <View style={styles.flexShrink1}>
      <Text style={styles.statsFigure}>{value}</Text>
      <Text style={styles.statsNote}>{label}</Text>
      {!!change && (
        <Text style={[styles.statsNote, styles.textStrong]}>{change}</Text>
      )}
    </View>
  );
}

Half.displayName = 'Half';

/** The two halves of the total: how many days, and how much on one of them. */
function AddsUpCard({
  title,
  daysWithDrinks,
  unitsADay,
  timesLabel,
  sentence,
}: AddsUpCardProps) {
  const styles = useThemeStyles();

  return (
    <StatCard title={title} testID="statistics-adds-up-card">
      <View style={[styles.flexRow, styles.gap4]}>
        <Half
          value={daysWithDrinks.value}
          label={daysWithDrinks.label}
          change={daysWithDrinks.change}
        />
        <Text style={styles.statsTimes} accessibilityLabel={timesLabel}>
          ×
        </Text>
        <Half
          value={unitsADay.value}
          label={unitsADay.label}
          change={unitsADay.change}
        />
      </View>
      {!!sentence && (
        <Text
          style={[styles.statsText, styles.mt2]}
          testID="statistics-adds-up-sentence">
          {sentence}
        </Text>
      )}
    </StatCard>
  );
}

AddsUpCard.displayName = 'AddsUpCard';

export default AddsUpCard;
export type {AddsUpCardProps};
