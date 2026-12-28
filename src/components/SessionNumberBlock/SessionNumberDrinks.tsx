import React from 'react';
import {View} from 'react-native';
import type {StyleProp, ViewStyle} from 'react-native';
import Icon from '@components/Icon';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {findDrinkNameTranslationKey} from '@libs/DataHandling';
import DrinkData from '@libs/DrinkData';
import type {SessionNumbers} from '@libs/SessionNumbers';
import CONST from '@src/CONST';

const DRINK_ICON_SIZE = 16;
// Small beer and beer share an icon; the smaller glass tells them apart.
const DRINK_ICON_SIZE_SMALL = 13;

type SessionNumberDrinksProps = {
  /** The counts by type, from `getSessionNumbers`. */
  drinkCounts: SessionNumbers['drinkCounts'];

  /**
   * What each count reads during a session replay (docs/session-replay.md,
   * 4.4), in the order of `drinkCounts`. A type at 0 keeps its place and isn't
   * seen. Left out, every count is its own.
   */
  shownCounts?: number[];

  /** Whether they lie on a photo, where they're white in both themes. */
  isOnPhoto?: boolean;

  style?: StyleProp<ViewStyle>;
};

/**
 * A session's drinks by type (docs/session-feed.md, 8.5): an icon and a count
 * for each, on the right of what they're in, wrapping when they don't fit.
 */
function SessionNumberDrinks({
  drinkCounts,
  shownCounts,
  isOnPhoto = false,
  style,
}: SessionNumberDrinksProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const StyleUtils = useStyleUtils();
  const {translate} = useLocalize();
  const color = isOnPhoto ? theme.white : theme.textSupporting;
  const countStyle = [
    styles.mutedTextLabel,
    styles.sessionSummaryTallyText,
    StyleUtils.getTextColorStyle(color),
  ];

  return (
    <View style={[styles.sessionNumberDrinks, style]}>
      {drinkCounts.map(({key, count}, index) => {
        const shownCount = shownCounts ? (shownCounts.at(index) ?? 0) : count;
        const icon = DrinkData.find(drink => drink.key === key)?.icon;
        const iconSize =
          key === CONST.DRINKS.KEYS.SMALL_BEER
            ? DRINK_ICON_SIZE_SMALL
            : DRINK_ICON_SIZE;
        return (
          <View
            key={key}
            accessible
            accessibilityLabel={`${translate(
              findDrinkNameTranslationKey(key),
            )} ${translate('liveSessionScreen.entryMultiplier', {count})}`}
            style={[
              styles.sessionNumberDrink,
              shownCount === 0 && styles.opacity0,
            ]}
            testID={`session-number-drink-${key}`}>
            {!!icon && (
              <Icon
                src={icon}
                width={iconSize}
                height={iconSize}
                fill={color}
              />
            )}
            {shownCounts ? (
              <View>
                <Text
                  style={[countStyle, styles.opacity0]}
                  testID={`session-number-drink-${key}-hold`}>
                  {count}
                </Text>
                <Text
                  style={[countStyle, styles.sessionNumberStepped]}
                  testID={`session-number-drink-${key}-count`}>
                  {shownCount}
                </Text>
              </View>
            ) : (
              <Text style={countStyle}>{count}</Text>
            )}
          </View>
        );
      })}
    </View>
  );
}

SessionNumberDrinks.displayName = 'SessionNumberDrinks';

export default SessionNumberDrinks;
