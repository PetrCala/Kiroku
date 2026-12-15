import React from 'react';
import {View} from 'react-native';
import type {StyleProp, ViewStyle} from 'react-native';
import Icon from '@components/Icon';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {
  findDrinkNameTranslationKey,
  UNITS_SCALE_COLORS,
} from '@libs/DataHandling';
import DrinkData from '@libs/DrinkData';
import formatSessionDuration from '@libs/formatSessionDuration';
import {getVisibleSwatchEdge} from '@libs/SessionColorPalettes';
import type {SessionNumbers} from '@libs/SessionNumbers';
import CONST from '@src/CONST';

const DRINK_ICON_SIZE = 16;
// Small beer and beer share an icon; the smaller glass tells them apart.
const DRINK_ICON_SIZE_SMALL = 13;

/** How dark the gaps in the scale are on a photo. */
const PHOTO_SCALE_GAP_OPACITY = 0.72;

type SessionNumberBlockProps = {
  /** What to draw, from `getSessionNumbers`. */
  numbers: SessionNumbers;

  /** Whether the block lies on a photo, where it's white in both themes. */
  isOnPhoto?: boolean;

  /**
   * The colour behind the block when it isn't on a photo, which the scale has
   * to show against. Defaults to a card's.
   */
  surfaceColor?: string;

  /** The inset of the number row. The scale has none of its own. */
  rowStyle?: StyleProp<ViewStyle>;

  /** The gap between the row and the scale, and the scale's corners, if any. */
  scaleStyle?: StyleProp<ViewStyle>;
};

/**
 * A session's number and its scale (docs/session-feed.md, 8.5): the units with
 * the duration beside them, the drinks by type on the right, and under them
 * the units scale, filled up to the step the session is on. A blackout is one
 * unbroken line in place of the steps.
 *
 * The feed card, the session page and the photo viewer all draw it, each with
 * its own spacing. The scale is hidden from screen readers, so a blackout has
 * to be said by whatever labels the card or the page.
 */
function SessionNumberBlock({
  numbers,
  isOnPhoto = false,
  surfaceColor,
  rowStyle,
  scaleStyle,
}: SessionNumberBlockProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {
    units,
    unitsStep,
    unitsColor,
    isBlackout,
    isLive,
    durationMs,
    drinkCounts,
  } = numbers;

  const supportingColor = isOnPhoto ? theme.white : theme.textSupporting;
  const supportingTextStyle = [styles.mutedTextLabel, {color: supportingColor}];
  const edge = isOnPhoto
    ? getVisibleSwatchEdge(unitsColor, theme.photoScrim, theme.photoScaleEdge)
    : getVisibleSwatchEdge(
        unitsColor,
        surfaceColor ?? theme.cardBG,
        theme.text,
      );
  const filledStepStyle = styles.sessionNumberScaleStepFilled(unitsColor, edge);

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
          style={[
            styles.sessionSummaryUnits,
            isOnPhoto && {color: theme.white},
          ]}
          testID="session-number-units">
          {units}
        </Text>
        <View style={styles.sessionNumberLabels}>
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
                    {color: supportingColor},
                  ]}>
                  {count}
                </Text>
              </View>
            );
          })}
        </View>
      </View>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        aria-hidden
        style={[
          styles.sessionNumberScale,
          isOnPhoto &&
            StyleUtils.getBackgroundColorWithOpacityStyle(
              theme.photoScrim,
              PHOTO_SCALE_GAP_OPACITY,
            ),
          scaleStyle,
        ]}
        testID="session-number-scale">
        {isBlackout ? (
          <View
            style={[styles.sessionNumberScaleStep, filledStepStyle]}
            testID="session-number-scale-blackout"
          />
        ) : (
          UNITS_SCALE_COLORS.map((name, step) => (
            <View
              key={name}
              style={[
                styles.sessionNumberScaleStep,
                isOnPhoto && styles.sessionNumberScaleStepOnPhoto,
                step <= unitsStep && filledStepStyle,
              ]}
              testID={`session-number-scale-${step}`}
            />
          ))
        )}
      </View>
    </View>
  );
}

SessionNumberBlock.displayName = 'SessionNumberBlock';

export default SessionNumberBlock;
export type {SessionNumberBlockProps};
