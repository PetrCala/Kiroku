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
import formatSessionDuration from '@libs/formatSessionDuration';
import {getVisibleSwatchEdge} from '@libs/SessionColorPalettes';
import type {SessionNumbers} from '@libs/SessionNumbers';
import CONST from '@src/CONST';

const DRINK_ICON_SIZE = 16;
// Small beer and beer share an icon; the smaller glass tells them apart.
const DRINK_ICON_SIZE_SMALL = 13;

// 12 units fill the bar, and a longer night fills it with its own total, so the
// blocks always fit.
const FULL_SCALE_UNITS = 12;

/** How dark the gaps and the empty rest of the bar are on a photo. */
const PHOTO_SCALE_SCRIM_OPACITY = 0.72;

type ScalePieceProps = {
  /** The fill, and the outline that makes it show. */
  color: string;
  edge: string;

  /** The card's radius where the piece lies in that corner, otherwise 0. */
  leftRadius: number;
  rightRadius: number;

  testID: string;
  fillTestID: string;
};

/**
 * A block or a blackout. The outline is the whole piece and the fill lies 1
 * inside it. In a card the card cuts the outline's corners, and the fill's
 * follow them around the same centres.
 */
function ScalePiece({
  color,
  edge,
  leftRadius,
  rightRadius,
  testID,
  fillTestID,
}: ScalePieceProps) {
  const styles = useThemeStyles();

  return (
    <View style={styles.sessionNumberPiece(edge)} testID={testID}>
      <View style={[styles.flex1, styles.overflowHidden]}>
        <View
          style={styles.sessionNumberPieceFill(color, leftRadius, rightRadius)}
          testID={fillTestID}
        />
      </View>
    </View>
  );
}

ScalePiece.displayName = 'ScalePiece';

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
  cardRadius = 0,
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
  const getEdge = (color: string) =>
    isOnPhoto
      ? getVisibleSwatchEdge(color, theme.photoScrim, theme.photoScaleEdge)
      : getVisibleSwatchEdge(color, surfaceColor ?? theme.cardBG, theme.text);

  // The rounded units, not the blocks' own sum: ten drinks of 1.2 units add up
  // to 11.999..., and their bar is full.
  const scaleUnits = Math.max(FULL_SCALE_UNITS, units);
  const isFull = units >= FULL_SCALE_UNITS;
  const lastBlock = drinkBlocks.length - 1;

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
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        aria-hidden
        style={[
          styles.sessionNumberScale,
          // On a photo the gaps and the empty rest stay dark, and the edges
          // keep showing, however bright the photo is.
          isOnPhoto &&
            StyleUtils.getBackgroundColorWithOpacityStyle(
              theme.photoScrim,
              PHOTO_SCALE_SCRIM_OPACITY,
            ),
          scaleStyle,
        ]}
        testID="session-number-scale">
        {isBlackout ? (
          <ScalePiece
            color={unitsColor}
            edge={getEdge(unitsColor)}
            leftRadius={cardRadius}
            rightRadius={cardRadius}
            testID="session-number-blackout"
            fillTestID="session-number-blackout-fill"
          />
        ) : (
          drinkBlocks.map((block, index) => {
            // The last block of a full bar reaches the card's edge, with no
            // gap and the card's corner.
            const isAtRightEdge = isFull && index === lastBlock;
            return (
              <View
                // A block holds no state, so its place is key enough.
                // eslint-disable-next-line react/no-array-index-key
                key={index}
                style={styles.sessionNumberBlock(
                  block.units / scaleUnits,
                  !isAtRightEdge,
                )}
                testID={`session-number-block-${index}`}>
                <ScalePiece
                  color={block.color}
                  edge={getEdge(block.color)}
                  leftRadius={index === 0 ? cardRadius : 0}
                  rightRadius={isAtRightEdge ? cardRadius : 0}
                  testID={`session-number-block-${index}-edge`}
                  fillTestID={`session-number-block-${index}-fill`}
                />
              </View>
            );
          })
        )}
      </View>
    </View>
  );
}

SessionNumberBlock.displayName = 'SessionNumberBlock';

export default SessionNumberBlock;
export type {SessionNumberBlockProps};
