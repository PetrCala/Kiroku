import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import getJoinedStateText from '@components/JoinedSession/getJoinedStateText';
import {
  PressableWithFeedback,
  PressableWithoutFeedback,
} from '@components/Pressable';
import ProfileImage from '@components/ProfileImage';
import getFeedCardLabel from '@components/SessionFeed/getFeedCardLabel';
import ProfileTouchable, {
  ROW_FACE_HIT_SLOP,
} from '@components/SessionFeed/ProfileTouchable';
import SessionFeedCaption from '@components/SessionFeed/SessionFeedCaption';
import SessionFeedOwner from '@components/SessionFeed/SessionFeedOwner';
import SessionNumberDrinks from '@components/SessionNumberBlock/SessionNumberDrinks';
import SessionNumberScale from '@components/SessionNumberBlock/SessionNumberScale';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useResolvedPalette from '@hooks/useResolvedPalette';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import type {SessionFeedItem} from '@libs/SessionFeed';
import {getJoinedSessionNumbers} from '@libs/SessionNumbers';
import {isSessionPrivate} from '@libs/SessionVisibility';
import CONST from '@src/CONST';
import type {Timestamp, UserID} from '@src/types/onyx/OnyxCommon';
import type {JoinedPart} from './getJoinedPageParts';

const MENU_ICON_SIZE = 16;

type JoinedPageRowProps = {
  part: JoinedPart;

  now: number;

  /**
   * Set when the others' numbers may be old ones: when they were current, or
   * `null` if nobody knows
   */
  asOf: Timestamp | null | undefined;

  /** The same once it has to be said */
  statedAsOf: Timestamp | null | undefined;

  /** Whether somebody is still out, so that it matters who is */
  isRunning: boolean;

  /** Whether the strip is the card's bottom edge, and follows its corners */
  isAtBottom: boolean;

  /**
   * Whether it's about the numbers alone, on the live screen's tab: without the
   * name of the session, the caption, and room for "..."
   */
  isPlain?: boolean;

  /** Open that person's session. Without it the row is no button. */
  onOpen?: (item: SessionFeedItem) => void;

  /** Open that person's profile, from their face */
  onOpenProfile?: (userID: UserID) => void;

  /** Open what's behind "...", which a row without it leaves out */
  onOpenMenu?: (item: SessionFeedItem) => void;
};

/**
 * One person on the page behind a joint card (docs/joined-sessions.md, 8.2):
 * their row on that card (`JoinedFeedRow`) with where they stand, the name they
 * gave their session and what they wrote, and "..." lying over it. The live
 * screen's "Everyone" tab has the same row without the last three.
 *
 * The drinks stay on one line, so every row without a caption is as high as
 * the next, and nothing says how long anybody's session ran.
 */
function JoinedPageRow({
  part: {person, isLive, endedAt},
  now,
  asOf,
  statedAsOf,
  isRunning,
  isAtBottom,
  isPlain = false,
  onOpen,
  onOpenProfile,
  onOpenMenu,
}: JoinedPageRowProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {item, profile, preferences} = person;
  const palette = useResolvedPalette(preferences);
  const {ownerID, sessionId, session, isOwn} = item;
  const {name: title, caption}: Partial<typeof session> = isPlain
    ? {}
    : session;

  // The user's own session is this device's, and always as it is now.
  const isOld = !isOwn && isLive && asOf !== undefined;
  const isAgeStated = isOld && statedAsOf !== undefined;
  // Without its owner's factors a session adds up to 0, which it didn't.
  const numbers = preferences?.drinks_to_units
    ? {
        ...getJoinedSessionNumbers(session, {
          preferences,
          palette,
          ownerID,
          now,
        }),
        isLive,
      }
    : undefined;

  const ownerName = isOwn
    ? translate('common.you')
    : (profile?.display_name ?? '');
  const isPrivate = isOwn && isSessionPrivate(session);
  const state = isRunning
    ? getJoinedStateText(
        {isLive, endedAt, statedAsOf: isAgeStated ? statedAsOf : undefined},
        translate,
      )
    : '';
  // Only "Live" stands beside the name. The longer ones would push it out, so
  // they start the second line, where nothing before them cuts them off.
  const longState = isLive && !isAgeStated ? '' : state;
  // "as of" says that they were out then, so "Live" isn't said with it.
  const said = numbers && {...numbers, isLive: isLive && !isAgeStated};
  const details = [longState, title].filter(Boolean).join(' · ');
  const drinkCounts = numbers?.drinkCounts ?? [];

  const label = said
    ? getFeedCardLabel(
        {
          ownerName,
          sessionName: title,
          isPrivate,
          state,
          caption,
          numbers: said,
        },
        translate,
      )
    : [ownerName, title, state, caption].filter(Boolean).join(', ');

  const content = (
    <>
      <View
        style={[
          styles.joinedFeedRowContent,
          !isPlain && styles.joinedPageRowContent,
        ]}>
        <ProfileTouchable
          onPress={onOpenProfile ? () => onOpenProfile(ownerID) : undefined}
          hitSlop={ROW_FACE_HIT_SLOP}
          testID={`joined-page-face-${ownerID}`}>
          <ProfileImage
            photoUrl={profile?.photo_url}
            style={styles.avatarSmallNormal}
          />
        </ProfileTouchable>
        <View style={styles.flex1}>
          <View
            style={[styles.flexRow, styles.alignItemsBaseline, styles.gap3]}>
            <View style={styles.flex1}>
              <SessionFeedOwner
                name={ownerName}
                isLive={isLive ? !isAgeStated : false}
                isPrivate={isPrivate}
              />
            </View>
            {!!numbers && (
              <View
                style={[
                  styles.flexRow,
                  styles.alignItemsBaseline,
                  styles.gap1,
                ]}>
                <Text
                  style={[
                    styles.joinedFeedUnits,
                    isOld && styles.joinedOldUnits,
                  ]}
                  testID="session-number-units">
                  {numbers.units}
                </Text>
                <Text style={styles.mutedTextLabel} numberOfLines={1}>
                  {translate('sessionNumbers.units', {
                    unitCount: numbers.units,
                  })}
                </Text>
              </View>
            )}
          </View>
          {(details !== '' || drinkCounts.length > 0) && (
            <View style={styles.flexRow}>
              <Text
                style={[styles.mutedTextLabel, styles.flex1]}
                numberOfLines={1}
                testID="joined-page-details">
                {details}
              </Text>
              <SessionNumberDrinks drinkCounts={drinkCounts} isOneLine />
            </View>
          )}
        </View>
      </View>
      {!!caption && (
        <SessionFeedCaption
          caption={caption}
          style={[styles.ph3, styles.pt2]}
        />
      )}
      {!!numbers && (
        <SessionNumberScale
          numbers={numbers}
          style={[styles.mt2, isOld && styles.joinedOldScale]}
          cardRadius={
            isAtBottom ? styles.sessionFeedCard.borderRadius : undefined
          }
        />
      )}
    </>
  );

  return (
    <View testID={`joined-page-part-${ownerID}`}>
      {onOpen ? (
        <PressableWithFeedback
          accessibilityLabel={label}
          accessibilityRole={CONST.ROLE.BUTTON}
          onPress={() => onOpen(item)}
          style={styles.joinedFeedRow}
          testID={`joined-page-open-${ownerID}`}>
          {content}
        </PressableWithFeedback>
      ) : (
        <View
          accessible
          accessibilityLabel={label}
          style={styles.joinedFeedRow}>
          {content}
        </View>
      )}
      {!!onOpenMenu && (
        <PressableWithoutFeedback
          accessibilityLabel={
            isOwn
              ? translate('sessionMenu.open')
              : translate('sessionMenu.openFor', {sessionName: ownerName})
          }
          accessibilityRole={CONST.ROLE.BUTTON}
          onPress={() => onOpenMenu(item)}
          style={[styles.sessionFeedMenuButton, styles.joinedPageMenuButton]}
          testID={`session-feed-menu-${sessionId}`}>
          <Icon
            src={KirokuIcons.ThreeDots}
            width={MENU_ICON_SIZE}
            height={MENU_ICON_SIZE}
            fill={theme.icon}
          />
        </PressableWithoutFeedback>
      )}
    </View>
  );
}

JoinedPageRow.displayName = 'JoinedPageRow';

export default JoinedPageRow;
