import React from 'react';
import {View} from 'react-native';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import {hoursOfDay} from '@libs/Statistics/ledger';
import {getPatternsToCome, hasHourPattern, hasWeekdayPattern} from './figures';
import AddsUpSection from './sections/AddsUpSection';
import DaysSection from './sections/DaysSection';
import DrinksSection from './sections/DrinksSection';
import HoursSection from './sections/HoursSection';
import RunningTotalSection from './sections/RunningTotalSection';
import type {PeriodCardsProps} from './sections/types';
import WeekdaysSection from './sections/WeekdaysSection';

type LowerCardsProps = PeriodCardsProps & {
  /** Leaves out what is below the edge of a phone when the screen opens. */
  isFirstFrame: boolean;
};

/** Every card but the first. `PeriodCards` draws them a moment after that one. */
function LowerCards({
  ledger,
  wholeHistory,
  period,
  summary,
  options,
  compared,
  tones,
  words,
  chartKey,
  onOpenSessions,
  onOpenDrink,
  isFirstFrame,
}: LowerCardsProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();

  const daysCard = (
    <DaysSection
      summary={summary}
      options={options}
      words={words}
      tones={tones}
      onOpenSessions={onOpenSessions}
    />
  );

  if (summary.sessions === 0) {
    return summary.trackedDays > 0 ? daysCard : null;
  }

  const addsUpCard = (
    <AddsUpSection
      period={period}
      summary={summary}
      words={words}
      compared={compared}
    />
  );
  if (isFirstFrame) {
    return addsUpCard;
  }

  const hours = hoursOfDay(ledger, period.window);
  const canShowWeekdays = hasWeekdayPattern(period, summary);
  const canShowHours = hasHourPattern(hours);
  // Only a period that is still running can get there, and a week never has the
  // weekdays. Not looked at when both cards are here, which is nearly always.
  const patternsToCome =
    wholeHistory && period.isCurrent && !(canShowWeekdays && canShowHours)
      ? getPatternsToCome(wholeHistory, options)
      : undefined;
  const toCome = [
    !!patternsToCome?.weekdays && period.kind !== 'week'
      ? translate('periodStatistics.toCome.weekdays')
      : '',
    patternsToCome?.hours ? translate('periodStatistics.toCome.hours') : '',
  ].filter(Boolean);
  const hasRunningTotal =
    compared !== undefined && period.kind !== 'week' && period.kind !== 'all';

  return (
    <>
      {addsUpCard}
      {!!hasRunningTotal && (
        <RunningTotalSection
          ledger={ledger}
          period={period}
          words={words}
          chartKey={chartKey}
          compared={compared}
        />
      )}
      {daysCard}
      {!!canShowWeekdays && (
        <WeekdaysSection
          ledger={ledger}
          period={period}
          summary={summary}
          words={words}
          chartKey={chartKey}
          onOpenSessions={onOpenSessions}
        />
      )}
      {summary.byDrink.length > 0 && (
        <DrinksSection
          summary={summary}
          words={words}
          onOpenDrink={onOpenDrink}
        />
      )}
      {!!canShowHours && (
        <HoursSection
          ledger={ledger}
          period={period}
          words={words}
          chartKey={chartKey}
          hoursOfDay={hours}
          onOpenSessions={onOpenSessions}
        />
      )}
      {toCome.length > 0 && (
        <View style={styles.statsAfterword} testID="statistics-to-come">
          {toCome.map(text => (
            <Text key={text} style={styles.statsNote}>
              {text}
            </Text>
          ))}
        </View>
      )}
    </>
  );
}

LowerCards.displayName = 'LowerCards';

export default LowerCards;
