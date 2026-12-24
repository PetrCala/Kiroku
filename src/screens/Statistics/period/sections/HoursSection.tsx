import React from 'react';
import {getInkTones} from '@components/Statistics/period/chart/tones';
import PatternCard from '@components/Statistics/period/PatternCard';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import type {HoursOfDay} from '@libs/Statistics/ledger';
import {countSessions} from '../figures';
import type {OpenSessions, SectionProps} from './types';

type HoursSectionProps = Pick<
  SectionProps,
  'ledger' | 'period' | 'words' | 'chartKey'
> & {
  hoursOfDay: HoursOfDay;
  onOpenSessions: OpenSessions;
};

/** Every sixth hour carries its name: 12, 18, 0 and 6. */
const LABELLED_HOURS_STEP = 6;

function HoursSection({
  ledger,
  period,
  words,
  chartKey,
  hoursOfDay,
  onOpenSessions,
}: HoursSectionProps) {
  const {translate} = useLocalize();
  const theme = useTheme();
  const {hours, sessions} = hoursOfDay;

  return (
    <PatternCard
      title={translate('periodStatistics.hours.title')}
      sentence={words.hourSentence(hoursOfDay) ?? ''}
      footnote={translate('periodStatistics.hours.footnote', {
        sessions: words.sessions(sessions),
        count: sessions,
      })}
      chartKey={chartKey}
      bars={hours.map(({hour, units}) => ({
        key: String(hour),
        parts: [{tone: 0, value: units}],
        state: 'counted',
      }))}
      tones={getInkTones(theme)}
      labels={hours.flatMap(({hour}, index) =>
        index % LABELLED_HOURS_STEP === 0
          ? [{index, text: words.hourName(hour)}]
          : [],
      )}
      labelAnchor="start"
      readBar={index => {
        const {hour, units} = hours[index];
        const count = countSessions(ledger, {window: period.window, hour});
        return {
          name: words.hourRange(hour),
          value: words.units(units),
          sessions: count > 0 ? words.sessions(count) : undefined,
        };
      }}
      onOpenBar={index => {
        const {hour} = hours[index];
        onOpenSessions(words.hourRange(hour), {window: period.window, hour});
      }}
      formatTick={words.figure}
      testID="statistics-hours"
    />
  );
}

HoursSection.displayName = 'HoursSection';

export default HoursSection;
