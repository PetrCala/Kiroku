import React from 'react';
import type {
  AxisLabel,
  LabelAnchor,
} from '@components/Statistics/period/chart/geometry';
import RunningTotalCard from '@components/Statistics/period/RunningTotalCard';
import type {RunningTotalReading} from '@components/Statistics/period/RunningTotalCard';
import Str from '@libs/common/str';
import useLocalize from '@hooks/useLocalize';
import {runningTotal} from '@libs/Statistics/ledger';
import type {DayWindow, Period} from '@libs/Statistics/ledger';
import type {ComparisonFigures} from '../figures';
import type {StatisticsWords} from '../words';
import type {SectionProps} from './types';

/** How many days a step of the keyboard or a screen reader takes. */
const DAYS_PER_WEEK = 7;

/**
 * Labels for days that both lines share: day numbers in a month, month names
 * in a longer period. Those are the months of the period on screen.
 */
function getDayLabels(
  period: Period,
  dayCount: number,
  words: StatisticsWords,
): AxisLabel[] {
  const labels: AxisLabel[] = [];
  for (let index = 0; index < dayCount; index += 1) {
    const day = period.window.start + index;
    const dayOfMonth = words.axis.dayOfMonth(day);
    if (period.kind === 'month') {
      if (index % DAYS_PER_WEEK === 0) {
        labels.push({index, text: String(index + 1)});
      }
    } else if (dayOfMonth === 1 && day <= period.window.end) {
      labels.push({
        index,
        text:
          period.kind === 'year'
            ? words.axis.monthInitial(day)
            : words.axis.shortMonth(day),
      });
    }
  }
  return labels;
}

function getDayCount({start, end}: DayWindow): number {
  return end - start + 1;
}

type RunningTotalSectionProps = Pick<
  SectionProps,
  'ledger' | 'period' | 'words' | 'chartKey'
> & {compared: ComparisonFigures};

function RunningTotalSection({
  ledger,
  period,
  words,
  chartKey,
  compared,
}: RunningTotalSectionProps) {
  const {translate} = useLocalize();
  const {reference} = compared;

  const current = runningTotal(ledger, period.elapsed).map(({units}) => units);
  const before = runningTotal(ledger, reference.window).map(({units}) => units);
  const currentName = Str.UCFirst(words.windowName(period.kind, period.window));
  const beforeName = Str.UCFirst(
    words.windowName(period.kind, reference.window),
  );
  const labelAnchor: LabelAnchor = period.kind === 'month' ? 'center' : 'start';

  const lastIndex = current.length - 1;
  const getReading = (
    until: string,
    currentUnits: number,
    beforeUnits: number,
  ): RunningTotalReading => ({
    until,
    current: words.figure(currentUnits),
    before: words.figure(beforeUnits),
    valueText: `${until}, ${currentName}: ${words.units(currentUnits)}, ${beforeName}: ${words.units(beforeUnits)}`,
  });
  // The period before can be a day or two shorter, and stays at its total then.
  const beforeTotal = before.at(-1) ?? 0;
  const readDay = (index: number) =>
    getReading(
      translate('periodStatistics.running.until', {
        date: words.longDay(period.window.start + index),
      }),
      current[index] ?? 0,
      before[index] ?? beforeTotal,
    );
  // The same two figures as under the total: the days so far, or all of both
  // periods, which can differ in length, once this one is over.
  const overall = period.isCurrent
    ? readDay(lastIndex)
    : getReading(
        translate('periodStatistics.running.wholePeriod'),
        current[lastIndex] ?? 0,
        beforeTotal,
      );

  return (
    <RunningTotalCard
      title={translate('periodStatistics.running.title')}
      chartKey={chartKey}
      current={current}
      currentName={currentName}
      before={before}
      beforeName={beforeName}
      labels={getDayLabels(
        period,
        Math.max(getDayCount(period.window), before.length),
        words,
      )}
      labelAnchor={labelAnchor}
      overall={overall}
      readDay={readDay}
      stepSize={period.kind === 'month' ? 1 : DAYS_PER_WEEK}
      formatValue={words.figure}
      accessibilityLabel={`${translate('periodStatistics.running.title')}. ${overall.valueText}`}
    />
  );
}

RunningTotalSection.displayName = 'RunningTotalSection';

export default RunningTotalSection;
