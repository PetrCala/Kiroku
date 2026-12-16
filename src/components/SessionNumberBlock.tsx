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

const LAST_STEP = UNITS_SCALE_COLORS.length - 1;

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

  /**
   * The radius of the card whose bottom edge the scale is. The card cuts the
   * scale's corners off, so the outline has to follow them.
   */
  cardRadius?: number;
};

type FilledStepProps = {
  /** The session's colour, and the outline that makes it show. */
  color: string;
  edge: string;

  /** The card's radius where the step lies in that corner, otherwise 0. */
  leftRadius: number;
  rightRadius: number;

  testID: string;
};

/**
 * A step the session has reached. In a card's corner the outline is the step
 * itself, cut to shape by the card, and the fill lies inside it with a corner
 * of its own around the same centre.
 */
function FilledStep({
  color,
  edge,
  leftRadius,
  rightRadius,
  testID,
}: FilledStepProps) {
  const styles = useThemeStyles();

  if (leftRadius === 0 && rightRadius === 0) {
    return (
      <View
        style={[
          styles.sessionNumberScaleStep,
          styles.sessionNumberScaleStepFilled(color, edge),
        ]}
        testID={testID}
      />
    );
  }

  return (
    <View
      style={[
        styles.sessionNumberScaleStep,
        styles.sessionNumberScaleStepInCorner(edge),
      ]}
      testID={testID}>
      <View style={styles.sessionNumberScaleCornerClip}>
        <View
          style={styles.sessionNumberScaleCornerFill(
            color,
            leftRadius,
            rightRadius,
          )}
          testID={`${testID}-fill`}
        />
      </View>
    </View>
  );
}

FilledStep.displayName = 'FilledStep';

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
  cardRadius = 0,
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
          <FilledStep
            color={unitsColor}
            edge={edge}
            leftRadius={cardRadius}
            rightRadius={cardRadius}
            testID="session-number-scale-blackout"
          />
        ) : (
          UNITS_SCALE_COLORS.map((name, step) =>
            step <= unitsStep ? (
              <FilledStep
                key={name}
                color={unitsColor}
                edge={edge}
                leftRadius={step === 0 ? cardRadius : 0}
                rightRadius={step === LAST_STEP ? cardRadius : 0}
                testID={`session-number-scale-${step}`}
              />
            ) : (
              <View
                key={name}
                style={[
                  styles.sessionNumberScaleStep,
                  isOnPhoto && styles.sessionNumberScaleStepOnPhoto,
                ]}
                testID={`session-number-scale-${step}`}
              />
            ),
          )
        )}
      </View>
    </View>
  );
}

SessionNumberBlock.displayName = 'SessionNumberBlock';

export default SessionNumberBlock;
export type {SessionNumberBlockProps};
