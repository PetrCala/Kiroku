import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import FriendListSectionHeader from '@components/Social/FriendListSectionHeader';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {getGroupDrinks} from '@libs/GroupUtils';
import type {GroupMonthRow} from '@libs/GroupUtils';
import variables from '@styles/variables';
import type {GroupUsualDrink} from '@src/types/onyx';
import {USUAL_ICONS} from './GroupMonthPerson';

type DrinkTextPath = `groups.month.drink.${GroupUsualDrink}`;
type DrinkLabelPath = `groups.month.drinkA11y.${GroupUsualDrink}`;

const DRINK_TEXT_PATHS: Record<GroupUsualDrink, DrinkTextPath> = {
  beer: 'groups.month.drink.beer',
  wine: 'groups.month.drink.wine',
  cocktail: 'groups.month.drink.cocktail',
  shot: 'groups.month.drink.shot',
};

const DRINK_LABEL_PATHS: Record<GroupUsualDrink, DrinkLabelPath> = {
  beer: 'groups.month.drinkA11y.beer',
  wine: 'groups.month.drinkA11y.wine',
  cocktail: 'groups.month.drinkA11y.cocktail',
  shot: 'groups.month.drinkA11y.shot',
};

type GroupDrinksProps = {
  /** Everybody in the comparison */
  rows: GroupMonthRow[];
};

/**
 * "What the crew drinks" (docs/groups.md, 6.2): how many people have each kind
 * as their usual. It counts people and never drinks. Alone there's no crew to
 * speak of, and the user's own usual is on their row.
 */
function GroupDrinks({rows}: GroupDrinksProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const drinks = getGroupDrinks(rows);
  if (rows.length < 2 || drinks.length === 0) {
    return null;
  }
  return (
    <View testID="group-drinks">
      <FriendListSectionHeader title={translate('groups.month.drinks')} />
      <View style={styles.groupDrinks}>
        {drinks.map(({usual, count}) => (
          <View
            key={usual}
            accessible
            accessibilityLabel={translate(DRINK_LABEL_PATHS[usual], {count})}
            style={styles.groupDrink}
            testID={`group-drink-${usual}`}>
            <Icon
              src={USUAL_ICONS[usual]}
              width={variables.groupUsualIconSize}
              height={variables.groupUsualIconSize}
              fill={theme.icon}
            />
            <Text style={styles.textLabel}>
              {translate(DRINK_TEXT_PATHS[usual], {count})}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

GroupDrinks.displayName = 'GroupDrinks';

export default GroupDrinks;
