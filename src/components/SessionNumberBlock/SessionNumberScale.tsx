import React from 'react';
import {View} from 'react-native';
import type {StyleProp, ViewStyle} from 'react-native';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {getVisibleSwatchEdge} from '@libs/SessionColorPalettes';
import type {SessionNumbers} from '@libs/SessionNumbers';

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

type SessionNumberScaleProps = {
  /** What to draw, from `getSessionNumbers`. */
  numbers: Pick<
    SessionNumbers,
    'units' | 'unitsColor' | 'isBlackout' | 'drinkBlocks'
  >;

  /** Whether the bar lies on a photo. */
  isOnPhoto?: boolean;

  /**
   * The colour behind the bar when it isn't on a photo, which it has to show
   * against. Defaults to a card's.
   */
  surfaceColor?: string;

  style?: StyleProp<ViewStyle>;

  /**
   * The radius of the card whose bottom edge the bar is. The card cuts the
   * bar's corners off, so the outline has to follow them.
   */
  cardRadius?: number;
};

/**
 * The night drink by drink as a bar (docs/session-feed.md, 8.5): each block as
 * long as its units and in the colour the night had reached with it. A blackout
 * is one line in the palette's black.
 *
 * It's hidden from screen readers, so a blackout has to be said by whatever
 * labels the card or the page.
 */
function SessionNumberScale({
  numbers,
  isOnPhoto = false,
  surfaceColor,
  style,
  cardRadius = 0,
}: SessionNumberScaleProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const StyleUtils = useStyleUtils();
  const {units, unitsColor, isBlackout, drinkBlocks} = numbers;

  const getEdge = (color: string) =>
    isOnPhoto
      ? getVisibleSwatchEdge(color, theme.photoScrim, theme.photoScaleEdge)
      : getVisibleSwatchEdge(color, surfaceColor ?? theme.cardBG, theme.text);

  // The rounded units, not the blocks' own sum: ten drinks of 1.2 units add up
  // to 11.999..., and their bar is full.
  const scaleUnits = Math.max(FULL_SCALE_UNITS, units);
  const isFull = units >= FULL_SCALE_UNITS;
  const lastBlock = drinkBlocks.length - 1;

  return (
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
        style,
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
  );
}

SessionNumberScale.displayName = 'SessionNumberScale';

export default SessionNumberScale;
export type {SessionNumberScaleProps};
