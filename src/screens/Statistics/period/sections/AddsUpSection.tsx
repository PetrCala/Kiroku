import React from 'react';
import AddsUpCard from '@components/Statistics/period/AddsUpCard';
import useLocalize from '@hooks/useLocalize';
import {roundFigure} from '../rounding';
import type {ComparedSectionProps} from './types';

function AddsUpSection({
  period,
  summary,
  words,
  compared,
}: Omit<ComparedSectionProps, 'ledger' | 'options' | 'chartKey'>) {
  const {translate} = useLocalize();
  const {drinkingDays, unitsPerDrinkingDay} = summary;

  return (
    <AddsUpCard
      title={translate('periodStatistics.addsUp.title')}
      daysWithDrinks={{
        value: words.figure(drinkingDays),
        label: translate('periodStatistics.addsUp.daysWithDrinks', {
          count: drinkingDays,
        }),
        change:
          compared &&
          words.changeText(
            drinkingDays,
            compared.before.drinkingDays,
            compared.comparison.drinkingDays,
          ),
      }}
      unitsADay={{
        value: words.figure(unitsPerDrinkingDay),
        label: translate('periodStatistics.addsUp.unitsADay', {
          count: roundFigure(unitsPerDrinkingDay),
        }),
        // A day's units against no day at all aren't a change.
        change:
          compared && compared.before.drinkingDays > 0
            ? words.changeText(
                unitsPerDrinkingDay,
                compared.before.unitsPerDrinkingDay,
                compared.comparison.unitsPerDrinkingDay,
              )
            : undefined,
      }}
      timesLabel={translate('periodStatistics.addsUp.times')}
      sentence={
        compared
          ? words.driverSentence(
              compared.comparison,
              words.whenReference(period.kind, compared.reference),
              summary.units > 0 && compared.before.units > 0,
            )
          : undefined
      }
    />
  );
}

AddsUpSection.displayName = 'AddsUpSection';

export default AddsUpSection;
