import React from 'react';
import type {ChartBar} from '@components/Statistics/period/chart/geometry';
import UnitsCard from '@components/Statistics/period/UnitsCard';
import type {
  ToneSplit,
  UnitsBarReading,
} from '@components/Statistics/period/UnitsCard';
import useLocalize from '@hooks/useLocalize';
import {averageFinishedBucket, bucketWindow} from '@libs/Statistics/ledger';
import type {Bucket, DayStep} from '@libs/Statistics/ledger';
import {
  countSessions,
  getAxis,
  getStepOfDay,
  getToneOfStep,
  getUnitsBars,
} from '../figures';
import {roundParts} from '../rounding';
import type {ComparedSectionProps, DayTones, OpenSessions} from './types';

type UnitsSectionProps = ComparedSectionProps & {
  tones: DayTones;

  /** The figures of the comparison are still on their way. */
  isComparisonPending: boolean;
  onOpenSessions: OpenSessions;
};

/** The kinds of days that units can come from: the scale, and a blackout. */
const SPLIT_STEPS = [1, 2, 3, 'blackout'] as const satisfies readonly DayStep[];

/** Holds the sentence's line while there's nothing true to put on it. */
const EMPTY_LINE = ' ';

function UnitsSection({
  ledger,
  period,
  summary,
  options,
  words,
  compared,
  tones,
  isComparisonPending,
  chartKey,
  onOpenSessions,
}: UnitsSectionProps) {
  const {translate} = useLocalize();
  const {grain} = period;

  const buckets = bucketWindow(ledger, period.window, grain, options);
  const bars: ChartBar[] = getUnitsBars(buckets);
  const axis = getAxis(period, buckets, words.axis);
  const average = grain === 'day' ? undefined : averageFinishedBucket(buckets);

  const hasBlackouts = buckets.some(
    ({unitsByStep}) => unitsByStep.blackout > 0,
  );
  const getSplit = (
    split: readonly Bucket[],
    total: number,
  ): ToneSplit | undefined => {
    const {limits} = options;
    // A day is one bar, and without limits there's nothing to sort days by.
    if (grain === 'day' || !limits) {
      return undefined;
    }
    const steps = SPLIT_STEPS.filter(
      step => step !== 'blackout' || hasBlackouts,
    );
    const figures = roundParts(
      steps.map(step =>
        split.reduce((sum, bucket) => sum + bucket.unitsByStep[step], 0),
      ),
      total,
    );
    return {
      caption: translate('periodStatistics.split.caption'),
      columns: steps.map((step, index) => ({
        tone: getToneOfStep(step),
        name: words.splitName(step, limits),
        value: words.figure(figures[index]),
      })),
    };
  };
  const when = compared
    ? words.whenReference(period.kind, compared.reference)
    : undefined;
  const sentence = words.unitsSentence(
    summary,
    compared && when !== undefined
      ? {before: compared.before, units: compared.comparison.units, when}
      : undefined,
  );
  const coveredFrom = compared?.reference.coveredFrom;

  const readBar = (index: number): UnitsBarReading => {
    const bucket = buckets[index];
    const sessionCount = countSessions(ledger, {window: bucket});
    const step =
      grain === 'day' ? getStepOfDay(ledger, bucket, options) : undefined;
    const caption =
      step === undefined
        ? words.daysWithDrinks(bucket.drinkingDays)
        : words.stepName(step, options.limits);
    const name = words.barName(bucket, grain, ledger.firstDay);
    return {
      name,
      value: words.figure(bucket.units),
      unit: words.unitsLabel(bucket.units),
      caption,
      captionTone: step === undefined ? undefined : getToneOfStep(step),
      sessions: sessionCount > 0 ? words.sessions(sessionCount) : undefined,
      split: getSplit([bucket], bucket.units),
      valueText: `${name}, ${words.units(bucket.units)}, ${caption}`,
    };
  };

  return (
    <UnitsCard
      title={translate('periodStatistics.unitsCard.title')}
      total={words.figure(summary.units)}
      unit={words.unitsLabel(summary.units)}
      sentence={isComparisonPending ? EMPTY_LINE : sentence}
      note={
        coveredFrom === undefined
          ? undefined
          : words.startedLogging(coveredFrom)
      }
      chartKey={chartKey}
      bars={bars}
      tones={tones}
      labels={axis.labels}
      labelAnchor={axis.labelAnchor}
      average={
        average !== undefined && average > 0 && grain !== 'day'
          ? {value: average, text: words.average(average, grain)}
          : undefined
      }
      split={getSplit(buckets, summary.units)}
      readBar={readBar}
      onOpenBar={index =>
        onOpenSessions(words.barName(buckets[index], grain, ledger.firstDay), {
          window: buckets[index],
        })
      }
      formatTick={words.figure}
    />
  );
}

UnitsSection.displayName = 'UnitsSection';

export default UnitsSection;
