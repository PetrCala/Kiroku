import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import CONST from '@src/CONST';
import type {ChartTone} from './chart/tones';
import StatCard from './StatCard';
import Swatch from './Swatch';

type DaysRow = {tone: number; name: string; count: number; text: string};

type DaysFact = {name: string; value: string; detail?: string};

type DaysCardProps = {
  title: string;
  sentence: string;

  /** One for each colour, in the calendar's order. */
  rows: readonly DaysRow[];
  tones: readonly ChartTone[];
  biggestDay?: DaysFact;
  onOpenBiggestDay: () => void;
  longestRun?: DaysFact;
  footnote: string;
};

type FactRowProps = DaysFact & {hasArrow: boolean};

function FactRow({name, value, detail, hasArrow}: FactRowProps) {
  const styles = useThemeStyles();
  const theme = useTheme();

  return (
    <View style={styles.statsRow}>
      <View style={styles.flex1}>
        <Text style={styles.statsText}>{name}</Text>
        {!!detail && <Text style={styles.statsNote}>{detail}</Text>}
      </View>
      <Text style={styles.statsCardTitle}>{value}</Text>
      {!!hasArrow && (
        <Icon
          src={KirokuIcons.ArrowRight}
          fill={theme.icon}
          width={14}
          height={14}
        />
      )}
    </View>
  );
}

FactRow.displayName = 'FactRow';

/** How many days there were of each colour, and the two that stand out. */
function DaysCard({
  title,
  sentence,
  rows,
  tones,
  biggestDay,
  onOpenBiggestDay,
  longestRun,
  footnote,
}: DaysCardProps) {
  const styles = useThemeStyles();
  const filledRows = rows.filter(({count}) => count > 0);

  return (
    <StatCard title={title} footnote={footnote} testID="statistics-days-card">
      <Text style={styles.statsText}>{sentence}</Text>
      <View style={styles.statsDaysBar} aria-hidden>
        {filledRows.map(({tone, count}, index) => (
          <View
            key={tone}
            style={[
              styles.statsDaysBarPart(
                count,
                tones[tone].fill,
                tones[tone].edge,
              ),
              index === 0 && styles.statsDaysBarStart,
              index === filledRows.length - 1 && styles.statsDaysBarEnd,
            ]}
          />
        ))}
      </View>
      {rows.map(({tone, name, text}) => (
        <View
          key={tone}
          style={[
            styles.flexRow,
            styles.alignItemsCenter,
            styles.gap2,
            styles.pv1,
          ]}
          accessible
          accessibilityLabel={`${name}: ${text}`}>
          <Swatch tone={tones[tone]} />
          <Text style={[styles.statsText, styles.flex1]}>{name}</Text>
          <Text style={styles.statsCardTitle}>{text}</Text>
        </View>
      ))}
      {(!!biggestDay || !!longestRun) && (
        <View style={[styles.mt2, styles.pt2, styles.gap1, styles.borderTop]}>
          {!!biggestDay && (
            <PressableWithFeedback
              onPress={onOpenBiggestDay}
              role={CONST.ROLE.BUTTON}
              accessibilityLabel={`${biggestDay.name}: ${biggestDay.value}, ${biggestDay.detail}`}
              testID="statistics-biggest-day">
              <FactRow
                name={biggestDay.name}
                value={biggestDay.value}
                detail={biggestDay.detail}
                hasArrow
              />
            </PressableWithFeedback>
          )}
          {!!longestRun && (
            <FactRow
              name={longestRun.name}
              value={longestRun.value}
              detail={longestRun.detail}
              hasArrow={false}
            />
          )}
        </View>
      )}
    </StatCard>
  );
}

DaysCard.displayName = 'DaysCard';

export default DaysCard;
export type {DaysCardProps, DaysFact, DaysRow};
