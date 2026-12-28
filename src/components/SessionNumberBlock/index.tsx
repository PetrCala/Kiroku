import React, {useState} from 'react';
import {View} from 'react-native';
import type {LayoutChangeEvent, StyleProp, ViewStyle} from 'react-native';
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
import SessionReplayClock from './SessionReplayClock';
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
   * number stay as they are at rest, but for a timed night's clock, which
   * stands where the duration sits while it plays. With the clock at the end
   * it draws the block at rest, so a page keeps the drive after a play. Left
   * out, it's the block as a card draws it.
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

  // A driven row measures the free room between the place of the number with
  // its words and the first drink count. The counts are laid out from the
  // right, so nothing but their layout says where they begin.
  const [leadRight, setLeadRight] = useState<number>();
  const [countsLeft, setCountsLeft] = useState<number>();
  const onLeadLayout = (event: LayoutChangeEvent) => {
    const {x, width} = event.nativeEvent.layout;
    setLeadRight(x + width);
  };
  const leadRoom =
    leadRight === undefined || countsLeft === undefined
      ? 0
      : Math.max(0, countsLeft - leadRight);

  // The words beside the number. While a timed night plays, the seen ones
  // have its clock where the duration sits (docs/session-replay.md, 8.2); the
  // unseen copy keeps the duration, so the row is laid out as at rest.
  const renderWords = (isSeen: boolean, clockText?: string) => {
    let seenTestID: string | undefined;
    if (isSeen) {
      seenTestID =
        clockText === undefined
          ? 'session-number-duration'
          : 'session-number-clock';
    }
    const timeText = clockText ?? duration;
    return (
      <View style={[styles.flexShrink0, styles.ml2]}>
        <Text style={supportingTextStyle} numberOfLines={1}>
          {translate('sessionNumbers.units', {unitCount: units})}
        </Text>
        {timeText === undefined ? null : (
          <Text
            style={supportingTextStyle}
            numberOfLines={1}
            testID={seenTestID}>
            {timeText}
          </Text>
        )}
      </View>
    );
  };

  // The row: the session's own, and for a block with a drive the frame its
  // clock is at. A driven row is laid out as the settled row in every frame.
  // An unseen copy of the settled number and words holds their place, so the
  // counts get the room they have at rest whatever the number on the way is:
  // they stay where they are and never wrap another way. The number and the
  // words that are seen lie over the copy. The number steps, and the words
  // follow its width as far as the free room before the first count goes:
  // they may come right up to it. Past that they'd lie over the count, so
  // for as long they aren't shown.
  // With the settled number the two copies lie on each other, which is the
  // row at rest.
  const renderRow = (frame?: SessionReplayFrame) => (
    <View style={[styles.sessionNumberRow, rowStyle]}>
      {frame ? (
        <View onLayout={onLeadLayout}>
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            aria-hidden
            style={[styles.flexRow, styles.alignItemsCenter, styles.opacity0]}
            testID="session-number-lead-hold">
            <Text style={unitsStyle} testID="session-number-units-hold">
              {units}
            </Text>
            {renderWords(false)}
          </View>
          <View
            style={[
              styles.flexRow,
              styles.alignItemsCenter,
              styles.sessionNumberStepped,
              styles.sessionNumberSteppedRoom(leadRoom),
            ]}
            testID="session-number-lead">
            <Text style={unitsStyle} testID="session-number-units">
              {frame.units}
            </Text>
            <View
              style={styles.sessionNumberSteppedWords}
              testID="session-number-words">
              <View style={styles.sessionNumberSteppedWordsLine} />
              {/* A timed night's clock is drawn again by itself, at each
                  of its steps; the row only when a block lands. */}
              {replay?.timeline.night ? (
                <SessionReplayClock replay={replay}>
                  {clockText => renderWords(true, clockText)}
                </SessionReplayClock>
              ) : (
                renderWords(true)
              )}
            </View>
          </View>
        </View>
      ) : (
        <>
          <Text style={unitsStyle} testID="session-number-units">
            {units}
          </Text>
          {renderWords(true)}
        </>
      )}
      <SessionNumberDrinks
        drinkCounts={drinkCounts}
        shownCounts={frame?.counts}
        onLeftEdgeLayout={frame ? setCountsLeft : undefined}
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
