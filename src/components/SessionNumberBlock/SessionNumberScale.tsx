import React from 'react';
import type {StyleProp, ViewStyle} from 'react-native';
import SessionScale from '@components/SessionScale';
import type {SessionNumbers} from '@libs/SessionNumbers';
import type {SessionReplayDrive} from '@libs/SessionReplay';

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

  /** A play of the session replay. Left out, it's the bar at rest. */
  replay?: SessionReplayDrive;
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
  isOnPhoto,
  surfaceColor,
  style,
  cardRadius,
  replay,
}: SessionNumberScaleProps) {
  const {units, unitsColor, isBlackout, drinkBlocks} = numbers;

  return (
    <SessionScale
      blocks={drinkBlocks}
      units={units}
      blackoutColor={isBlackout ? unitsColor : undefined}
      isOnPhoto={isOnPhoto}
      surfaceColor={surfaceColor}
      cardRadius={cardRadius}
      replay={replay}
      style={style}
    />
  );
}

SessionNumberScale.displayName = 'SessionNumberScale';

export default SessionNumberScale;
export type {SessionNumberScaleProps};
