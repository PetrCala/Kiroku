import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import DrinkData from '@libs/DrinkData';
import CONST from '@src/CONST';
import type {DrinkKey} from '@src/types/onyx/Drinks';
import StatCard from './StatCard';

const ICON_SIZE = 24;
/** A small beer wears the beer's glass, drawn smaller. */
const SMALL_ICON_SIZE = 18;

type DrinksRow = {
  drinkKey: DrinkKey;
  name: string;
  drinks: string;
  units: string;

  /** Length of the bar against the longest one, 0 to 1. */
  part: number;
  accessibilityLabel: string;
};

type DrinksCardProps = {
  title: string;
  sentence?: string;
  rows: readonly DrinksRow[];
  onOpenDrink: (drinkKey: DrinkKey) => void;
};

/** What the units came from, the most first. */
function DrinksCard({title, sentence, rows, onOpenDrink}: DrinksCardProps) {
  const styles = useThemeStyles();
  const theme = useTheme();

  return (
    <StatCard title={title} testID="statistics-drinks-card">
      {!!sentence && (
        <Text style={[styles.statsText, styles.mb1]}>{sentence}</Text>
      )}
      {rows.map(row => {
        const icon = DrinkData.find(({key}) => key === row.drinkKey)?.icon;
        const iconSize =
          row.drinkKey === CONST.DRINKS.KEYS.SMALL_BEER
            ? SMALL_ICON_SIZE
            : ICON_SIZE;
        return (
          <PressableWithFeedback
            key={row.drinkKey}
            onPress={() => onOpenDrink(row.drinkKey)}
            role={CONST.ROLE.BUTTON}
            accessibilityLabel={row.accessibilityLabel}
            style={[styles.statsRow, styles.pv2]}
            testID={`statistics-drink-${row.drinkKey}`}>
            <View style={styles.statsDrinkIcon}>
              {!!icon && (
                <Icon
                  src={icon}
                  fill={theme.icon}
                  width={iconSize}
                  height={iconSize}
                />
              )}
            </View>
            <View style={styles.flex1}>
              <View style={styles.statsDrinkFigures}>
                <Text style={styles.statsText}>{row.name}</Text>
                <View
                  style={[
                    styles.flexRow,
                    styles.alignItemsBaseline,
                    styles.gap2,
                  ]}>
                  <Text style={styles.statsNote}>{row.drinks}</Text>
                  <Text style={styles.statsCardTitle}>{row.units}</Text>
                </View>
              </View>
              <View style={styles.statsDrinkBar(row.part)} />
            </View>
            <Icon
              src={KirokuIcons.ArrowRight}
              fill={theme.icon}
              width={14}
              height={14}
            />
          </PressableWithFeedback>
        );
      })}
    </StatCard>
  );
}

DrinksCard.displayName = 'DrinksCard';

export default DrinksCard;
export type {DrinksCardProps, DrinksRow};
