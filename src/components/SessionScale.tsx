import React from 'react';
import type {ReactNode} from 'react';
import {View} from 'react-native';
import type {StyleProp, ViewStyle} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
} from 'react-native-reanimated';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {getVisibleSwatchEdge} from '@libs/SessionColorPalettes';
import type {SessionDrinkBlock} from '@libs/SessionNumbers';
import {getRevealedShare} from '@libs/SessionReplay';
import type {SessionReplayDrive} from '@libs/SessionReplay';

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

type ScaleRevealProps = {
  replay: SessionReplayDrive;

  /** Each block's share of the bar's width, in the blocks' order */
  shares: number[];

  /** The blocks, as the bar at rest draws them */
  children: ReactNode;
};

/**
 * The blocks of a bar that has a drive (docs/session-replay.md, 4.4), shown as
 * far as the night has landed. The blocks themselves don't move: a window
 * around them slides in from the left and they are held in place inside it, so
 * each one is uncovered from its left edge. That takes two moving views,
 * however many blocks there are, and no layout.
 *
 * From the end of the play on the window lies in its place, over all of the
 * bar and moved by nothing, which is the bar at rest. The page keeps it there,
 * so the end of a play replaces no view.
 */
function ScaleReveal({replay, shares, children}: ScaleRevealProps) {
  const styles = useThemeStyles();
  const {time, timeline} = replay;
  // The bar's width in points.
  const width = useSharedValue(0);
  // The share of the bar that is still covered.
  const covered = useDerivedValue(
    () => 1 - getRevealedShare(time.get(), timeline, shares),
  );
  // How far the window still is from its place, in whole points, so that the
  // blocks stay on the pixels they have at rest.
  const offset = useDerivedValue(() => Math.round(width.get() * covered.get()));
  const windowStyle = useAnimatedStyle(() => ({
    // Until the width is known the window can't be placed, and nothing shows,
    // which is also what a play begins with. A bar at rest needs no placing.
    opacity: width.get() > 0 || covered.get() === 0 ? 1 : 0,
    transform: [{translateX: -offset.get()}],
  }));
  const blocksStyle = useAnimatedStyle(() => ({
    transform: [{translateX: offset.get()}],
  }));

  return (
    <View
      style={styles.sessionNumberScaleWindow}
      onLayout={({nativeEvent}) => width.set(nativeEvent.layout.width)}
      testID="session-number-scale-reveal">
      <Animated.View
        style={[styles.sessionNumberScaleWindow, windowStyle]}
        testID="session-number-scale-window">
        <Animated.View style={[styles.sessionNumberScaleBlocks, blocksStyle]}>
          {children}
        </Animated.View>
      </Animated.View>
    </View>
  );
}

ScaleReveal.displayName = 'ScaleReveal';

type SessionScaleProps = {
  /** The drinks, in the order they were drunk. */
  blocks: SessionDrinkBlock[];

  /**
   * What they add up to, rounded. From 12 on the bar is full.
   */
  units: number;

  /** A blackout is one line in this colour, whatever the drinks were. */
  blackoutColor?: string;

  /** Whether the bar lies on a photo. */
  isOnPhoto?: boolean;

  /**
   * The colour behind the bar when it isn't on a photo, which it has to show
   * against. Defaults to a card's.
   */
  surfaceColor?: string;

  /**
   * The radius of the card whose bottom edge the bar is. The card cuts the
   * bar's corners off, so the outline has to follow them.
   */
  cardRadius?: number;

  /**
   * The session replay's drive (docs/session-replay.md, 4.4). With it the bar
   * shows the night as far as its clock has got, which from the end of a play
   * on is all of it. Left out, it's the bar as a card draws it. A blackout has
   * nothing to play and ignores it.
   */
  replay?: SessionReplayDrive;

  style?: StyleProp<ViewStyle>;
};

/**
 * A night drink by drink, as the bar that ends a card (docs/session-feed.md,
 * 8.5): each block as long as its units and in the colour the night had reached
 * with it. Hidden from screen readers.
 */
function SessionScale({
  blocks,
  units,
  blackoutColor,
  isOnPhoto = false,
  surfaceColor,
  cardRadius = 0,
  replay,
  style,
}: SessionScaleProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const StyleUtils = useStyleUtils();
  const getEdge = (color: string) =>
    isOnPhoto
      ? getVisibleSwatchEdge(color, theme.photoScrim, theme.photoScaleEdge)
      : getVisibleSwatchEdge(color, surfaceColor ?? theme.cardBG, theme.text);

  // The rounded units, not the blocks' own sum: ten drinks of 1.2 units add up
  // to 11.999..., and their bar is full.
  const scaleUnits = Math.max(FULL_SCALE_UNITS, units);
  const isFull = units >= FULL_SCALE_UNITS;
  const lastBlock = blocks.length - 1;

  let content: ReactNode;
  if (blackoutColor) {
    content = (
      <ScalePiece
        color={blackoutColor}
        edge={getEdge(blackoutColor)}
        leftRadius={cardRadius}
        rightRadius={cardRadius}
        testID="session-number-blackout"
        fillTestID="session-number-blackout-fill"
      />
    );
  } else {
    const pieces = blocks.map((block, index) => {
      // The last block of a full bar reaches the card's edge, with no gap
      // and the card's corner.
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
    });
    content = replay ? (
      <ScaleReveal
        replay={replay}
        shares={blocks.map(block => block.units / scaleUnits)}>
        {pieces}
      </ScaleReveal>
    ) : (
      pieces
    );
  }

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
      {content}
    </View>
  );
}

SessionScale.displayName = 'SessionScale';

export default SessionScale;
export {FULL_SCALE_UNITS};
export type {SessionScaleProps};
