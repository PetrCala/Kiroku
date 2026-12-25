import React from 'react';
import {View} from 'react-native';
import type {StyleProp, ViewStyle} from 'react-native';
import Icon from '@components/Icon';
import SessionScale from '@components/SessionScale';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {findDrinkNameTranslationKey} from '@libs/DataHandling';
import DrinkData from '@libs/DrinkData';
import formatSessionDuration from '@libs/formatSessionDuration';
import type {SessionNumbers} from '@libs/SessionNumbers';
import CONST from '@src/CONST';

const DRINK_ICON_SIZE = 16;
// Small beer and beer share an icon; the smaller glass tells them apart.
const DRINK_ICON_SIZE_SMALL = 13;

type SessionNumberBlockProps = {
  /** What to draw, from `getSessionNumbers`. */
  numbers: SessionNumbers;

  /** Whether the block lies on a photo, where it's white in both themes. */
  isOnPhoto?: boolean;

  /**
   * The colour behind the block when it isn't on a photo, which the bar has
   * to show against. Defaults to a card's.
   */
  surfaceColor?: string;

  /** The inset of the number row. The bar has none of its own. */
  rowStyle?: StyleProp<ViewStyle>;

  /** The gap between the row and the bar. */
  scaleStyle?: StyleProp<ViewStyle>;

  /**
   * The radius of the card whose bottom edge the bar is. The card cuts the
   * bar's corners off, so the outline has to follow them.
   */
  cardRadius?: number;
};

/**
 * A session's number and its bar (docs/session-feed.md, 8.5): the units with
 * the duration beside them, the drinks by type on the right, and under them
 * the night drink by drink, each block as long as its units and in the colour
 * the night had reached with it. A blackout is one line in the palette's black.
 *
 * The feed card, the session page and the photo viewer all draw it, each with
 * its own spacing. The bar is hidden from screen readers, so a blackout has
 * to be said by whatever labels the card or the page.
 */
function SessionNumberBlock({
  numbers,
  isOnPhoto = false,
  surfaceColor,
  rowStyle,
  scaleStyle,
  cardRadius,
}: SessionNumberBlockProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const StyleUtils = useStyleUtils();
  const {translate} = useLocalize();
  const {
    units,
    unitsColor,
    isBlackout,
    isLive,
    durationMs,
    drinkCounts,
    drinkBlocks,
  } = numbers;

  const supportingColor = isOnPhoto ? theme.white : theme.textSupporting;
  const supportingTextStyle = [
    styles.mutedTextLabel,
    StyleUtils.getTextColorStyle(supportingColor),
  ];
  let duration: string | undefined;
  if (durationMs !== undefined) {
    duration = formatSessionDuration(durationMs);
    if (isLive) {
      duration = translate('sessionNumbers.soFar', {duration});
    }
  }

  return (
    <View>
      <View style={[styles.sessionNumberRow, rowStyle]}>
        <Text
          style={[styles.sessionSummaryUnits, isOnPhoto && styles.textOnPhoto]}
          testID="session-number-units">
          {units}
        </Text>
        <View style={[styles.flexShrink0, styles.ml2]}>
          <Text style={supportingTextStyle} numberOfLines={1}>
            {translate('sessionNumbers.units', {unitCount: units})}
          </Text>
          {duration === undefined ? null : (
            <Text
              style={supportingTextStyle}
              numberOfLines={1}
              testID="session-number-duration">
              {duration}
            </Text>
          )}
        </View>
        <View style={styles.sessionNumberDrinks}>
          {drinkCounts.map(({key, count}) => {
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
                style={styles.sessionNumberDrink}
                testID={`session-number-drink-${key}`}>
                {!!icon && (
                  <Icon
                    src={icon}
                    width={iconSize}
                    height={iconSize}
                    fill={supportingColor}
                  />
                )}
                <Text
                  style={[
                    styles.mutedTextLabel,
                    styles.sessionSummaryTallyText,
                    StyleUtils.getTextColorStyle(supportingColor),
                  ]}>
                  {count}
                </Text>
              </View>
            );
          })}
        </View>
      </View>
      <SessionScale
        blocks={drinkBlocks}
        units={units}
        blackoutColor={isBlackout ? unitsColor : undefined}
        isOnPhoto={isOnPhoto}
        surfaceColor={surfaceColor}
        cardRadius={cardRadius}
        style={scaleStyle}
      />
    </View>
  );
}

SessionNumberBlock.displayName = 'SessionNumberBlock';

export default SessionNumberBlock;
export type {SessionNumberBlockProps};
