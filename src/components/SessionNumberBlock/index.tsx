import React from 'react';
import {View} from 'react-native';
import type {StyleProp, ViewStyle} from 'react-native';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import formatKnownDuration from '@libs/formatKnownDuration';
import type {SessionNumbers} from '@libs/SessionNumbers';
import type {SessionReplayDrive, SessionReplayFrame} from '@libs/SessionReplay';
import SessionNumberDrinks from './SessionNumberDrinks';
import SessionNumberScale from './SessionNumberScale';
import SessionReplayNumbers from './SessionReplayNumbers';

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

  /**
   * The session replay's drive (docs/session-replay.md, 4.4), from
   * `useSessionReplay`. With it the block draws the night as far as its clock
   * has got: the number, the drink counts and the bar. The words beside the
   * number stay as they are at rest. With the clock at the end it draws the
   * block at rest, so a page keeps the drive after a play. Left out, it's the
   * block as a card draws it.
   */
  replay?: SessionReplayDrive;
};

/**
 * A session's number and its bar (docs/session-feed.md, 8.5): the units with
 * the duration beside them, the drinks by type on the right, and under them
 * the night drink by drink (`SessionNumberScale`).
 *
 * The feed card, the session page and the photo viewer all draw it, each with
 * its own spacing. The bar is hidden from screen readers, so a blackout has
 * to be said by whatever labels the card or the page.
 *
 * A session page can play the night on it (`replay`). The last frame of a play
 * is the block at rest, drawn by the same views, so nothing under a finger is
 * replaced when a play ends.
 */
function SessionNumberBlock({
  numbers,
  isOnPhoto = false,
  surfaceColor,
  rowStyle,
  scaleStyle,
  cardRadius,
  replay,
}: SessionNumberBlockProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const StyleUtils = useStyleUtils();
  const {translate} = useLocalize();
  const {units, drinkCounts} = numbers;
  const duration = formatKnownDuration(numbers, translate);

  const supportingTextStyle = [
    styles.mutedTextLabel,
    StyleUtils.getTextColorStyle(
      isOnPhoto ? theme.white : theme.textSupporting,
    ),
  ];

  const unitsStyle = [
    styles.sessionSummaryUnits,
    isOnPhoto && styles.textOnPhoto,
  ];

  // The row: the session's own, and for a block with a drive the frame its
  // clock is at. A driven row has the settled layout in every frame. The
  // number lies over an unseen copy of the settled one, and so does each
  // count, and nothing on the way is written wider than what it settles on
  // (`getSessionReplayTimeline`). So nothing beside them moves or wraps
  // another way while they step, and the last frame is the row at rest.
  const renderRow = (frame?: SessionReplayFrame) => (
    <View style={[styles.sessionNumberRow, rowStyle]}>
      {frame ? (
        <View>
          <Text
            style={[unitsStyle, styles.opacity0]}
            accessibilityElementsHidden
            importantForAccessibility="no"
            aria-hidden
            testID="session-number-units-hold">
            {units}
          </Text>
          <Text
            style={[unitsStyle, styles.sessionNumberStepped]}
            testID="session-number-units">
            {frame.units}
          </Text>
        </View>
      ) : (
        <Text style={unitsStyle} testID="session-number-units">
          {units}
        </Text>
      )}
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
      <SessionNumberDrinks
        drinkCounts={drinkCounts}
        shownCounts={frame?.counts}
        isOnPhoto={isOnPhoto}
      />
    </View>
  );

  return (
    <View>
      {replay ? (
        <SessionReplayNumbers replay={replay}>{renderRow}</SessionReplayNumbers>
      ) : (
        renderRow()
      )}
      <SessionNumberScale
        numbers={numbers}
        isOnPhoto={isOnPhoto}
        surfaceColor={surfaceColor}
        style={scaleStyle}
        cardRadius={cardRadius}
        replay={replay}
      />
    </View>
  );
}

SessionNumberBlock.displayName = 'SessionNumberBlock';

export default SessionNumberBlock;
export type {SessionNumberBlockProps};
