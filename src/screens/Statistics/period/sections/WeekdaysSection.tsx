import React from 'react';
import {getInkTones} from '@components/Statistics/period/chart/tones';
import PatternCard from '@components/Statistics/period/PatternCard';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import {countSessions} from '../figures';
import type {OpenSessions, SectionProps} from './types';

type WeekdaysSectionProps = Omit<SectionProps, 'options'> & {
  onOpenSessions: OpenSessions;
};

/** A Sunday, for the names under the bars. */
const SUNDAY = 3;

function WeekdaysSection({
  ledger,
  period,
  summary,
  words,
  chartKey,
  onOpenSessions,
}: WeekdaysSectionProps) {
  const {translate} = useLocalize();
  const theme = useTheme();
  const weekdays = summary.unitsByWeekday;

  return (
    <PatternCard
      title={translate('periodStatistics.weekdays.title')}
      sentence={words.weekdaySentence(weekdays)}
      footnote={translate('periodStatistics.weekdays.footnote')}
      chartKey={chartKey}
      bars={weekdays.map(({weekday, average, days}) => ({
        key: String(weekday),
        parts: [{tone: 0, value: average}],
        state: days > 0 ? 'counted' : 'untracked',
      }))}
      tones={getInkTones(theme)}
      labels={weekdays.map(({weekday}, index) => ({
        index,
        text: words.axis.weekday(SUNDAY + weekday),
      }))}
      readBar={index => {
        const {weekday, average} = weekdays[index];
        const count = countSessions(ledger, {window: period.window, weekday});
        return {
          name: words.weekdayName(weekday),
          value: `${words.units(average)} ${translate('periodStatistics.weekdays.onAverage')}`,
          sessions: count > 0 ? words.sessions(count) : undefined,
        };
      }}
      onOpenBar={index => {
        const {weekday} = weekdays[index];
        onOpenSessions(words.weekdayName(weekday), {
          window: period.window,
          weekday,
        });
      }}
      formatTick={words.figure}
      testID="statistics-weekdays"
    />
  );
}

WeekdaysSection.displayName = 'WeekdaysSection';

export default WeekdaysSection;
