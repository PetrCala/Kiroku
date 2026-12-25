import React from 'react';
import DaysCard from '@components/Statistics/period/DaysCard';
import useLocalize from '@hooks/useLocalize';
import {getToneOfStep, STEPS} from '../figures';
import type {DayTones, OpenSessions, SectionProps} from './types';

type DaysSectionProps = Omit<SectionProps, 'ledger' | 'period' | 'chartKey'> & {
  tones: DayTones;
  onOpenSessions: OpenSessions;
};

function DaysSection({
  summary,
  options,
  words,
  tones,
  onOpenSessions,
}: DaysSectionProps) {
  const {translate} = useLocalize();
  const {biggestDay, longestAlcoholFreeRun, daysByStep} = summary;

  return (
    <DaysCard
      title={translate('periodStatistics.daysCard.title')}
      sentence={translate('periodStatistics.daysCard.alcoholFree', {
        count: summary.alcoholFreeDays,
        text: words.figure(summary.alcoholFreeDays),
        total: summary.trackedDays,
        totalText: words.figure(summary.trackedDays),
      })}
      rows={STEPS.filter(
        step => step !== 'blackout' || daysByStep.blackout > 0,
      ).map(step => ({
        tone: getToneOfStep(step),
        name: words.stepName(step, options.limits),
        count: daysByStep[step],
        text: words.figure(daysByStep[step]),
      }))}
      tones={tones}
      biggestDay={
        biggestDay
          ? {
              name: translate('periodStatistics.daysCard.biggest'),
              value: words.units(biggestDay.units),
              detail: words.shortDay(biggestDay.day),
            }
          : undefined
      }
      onOpenBiggestDay={() => {
        if (!biggestDay) {
          return;
        }
        onOpenSessions(words.shortDay(biggestDay.day), {
          window: {start: biggestDay.day, end: biggestDay.day},
        });
      }}
      longestRun={
        longestAlcoholFreeRun
          ? {
              name: translate('periodStatistics.daysCard.longestRun'),
              value: words.days(longestAlcoholFreeRun.length),
              detail: words.dayRange(longestAlcoholFreeRun),
            }
          : undefined
      }
      footnote={translate('periodStatistics.daysCard.footnote')}
    />
  );
}

DaysSection.displayName = 'DaysSection';

export default DaysSection;
