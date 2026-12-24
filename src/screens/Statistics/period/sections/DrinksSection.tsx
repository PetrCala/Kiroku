import React from 'react';
import DrinksCard from '@components/Statistics/period/DrinksCard';
import useLocalize from '@hooks/useLocalize';
import type {DrinkKey} from '@src/types/onyx/Drinks';
import type {SectionProps} from './types';

type DrinksSectionProps = Pick<SectionProps, 'summary' | 'words'> & {
  onOpenDrink: (drinkKey: DrinkKey) => void;
};

function DrinksSection({summary, words, onOpenDrink}: DrinksSectionProps) {
  const {translate} = useLocalize();
  const {byDrink} = summary;
  const first = byDrink.at(0);

  return (
    <DrinksCard
      title={translate('periodStatistics.drinksCard.title')}
      sentence={
        first && first.units > 0
          ? words.drinkSentence(first.key, first.share)
          : undefined
      }
      rows={byDrink.map(({key, drinks, units}) => ({
        drinkKey: key,
        name: words.drinkName(key),
        drinks: words.drinks(drinks),
        units: words.units(units),
        part: first && first.units > 0 ? units / first.units : 0,
        accessibilityLabel: translate('periodStatistics.drinksCard.open', {
          name: words.drinkName(key),
          drinks: words.drinks(drinks),
          units: words.units(units),
        }),
      }))}
      onOpenDrink={onOpenDrink}
    />
  );
}

DrinksSection.displayName = 'DrinksSection';

export default DrinksSection;
