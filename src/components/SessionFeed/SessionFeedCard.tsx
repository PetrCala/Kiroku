import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {
  PressableWithFeedback,
  PressableWithoutFeedback,
} from '@components/Pressable';
import SessionNumberBlock from '@components/SessionNumberBlock';
import useDayStartHour from '@hooks/useDayStartHour';
import useLocalize from '@hooks/useLocalize';
import useResolvedPalette from '@hooks/useResolvedPalette';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useToday from '@hooks/useToday';
import formatSessionDay from '@libs/formatSessionDay';
import type {SessionFeedItem} from '@libs/SessionFeed';
import {getSessionNumbers} from '@libs/SessionNumbers';
import {isSessionPrivate} from '@libs/SessionVisibility';
import {isSharedSession} from '@libs/SharedSessionUtils';
import CONST from '@src/CONST';
import type {Preferences, Profile} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import describeFeedItem from './describeFeedItem';
import getFeedCardLabel from './getFeedCardLabel';
import SessionFeedCaption from './SessionFeedCaption';
import SessionFeedPhotos from './SessionFeedPhotos';
import SessionFeedWho from './SessionFeedWho';

const MENU_ICON_SIZE = 16;

type SessionFeedCardProps = {
  item: SessionFeedItem;

  /** The owner's profile */
  profile: Profile | undefined;

  /**
   * The owner's preferences, never the viewer's: the same night has to add up
   * to the same number, on the same day, here and in the owner's calendar.
   */
  preferences: Preferences | undefined;

  /** "Now", taken by the list so that every card agrees on it */
  now: number;

  /** Open the session's page */
  onOpen: (item: SessionFeedItem) => void;

  /**
   * Open the owner's profile, which a tap on their face or name then does.
   * Without it those open the session too, as the rest of the card: in a list of
   * one person's sessions there's nobody to go to.
   */
  onOpenProfile?: (userID: UserID) => void;

  /** Open what's behind "...", which the card has only with this */
  onOpenMenu?: (item: SessionFeedItem) => void;

  /** What a long press does, if anything. Not on the card's photos */
  onLongPress?: (item: SessionFeedItem) => void;

  /**
   * Whether the card says which day it was ("Dec 11") instead of how long ago.
   * In a list that goes back years most cards would say "2 years ago".
   */
  isDated?: boolean;
};

/**
 * One session as a card, the user's own or a friend's, on Home and wherever else
 * sessions are listed (docs/session-feed.md, 8.3): who and when, the caption,
 * the number with the drinks beside it, and the night drink by drink as the
 * card's bottom edge. Photos go in behind the number.
 *
 * To a screen reader the card is one button that says everything on it, and
 * "..." is another, which is why it lies over the card and not inside. That
 * menu is also its way to the owner's profile (`ProfileTouchable`).
 */
function SessionFeedCard({
  item,
  profile,
  preferences,
  now,
  onOpen,
  onOpenProfile,
  onOpenMenu,
  onLongPress,
  isDated = false,
}: SessionFeedCardProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate, preferredLocale} = useLocalize();
  const palette = useResolvedPalette(preferences);
  const today = useToday();
  const dayStartHour = useDayStartHour(preferences);

  const {ownerID, sessionId, session, isOwn} = item;
  const {photos, caption} = session;
  const hasPhotos = !!photos && Object.keys(photos).length > 0;
  const isPrivate = isOwn && isSessionPrivate(session);
  const numbers = getSessionNumbers(session, {
    preferences,
    palette,
    ownerID,
    now,
  });
  const {
    ownerName,
    sessionName,
    day: relativeDay,
  } = describeFeedItem(item, profile, dayStartHour, today, translate);
  const day = isDated
    ? formatSessionDay(session, dayStartHour, today, translate, preferredLocale)
    : relativeDay;
  const open = () => onOpen(item);

  return (
    <View style={styles.sessionFeedCard}>
      <PressableWithFeedback
        accessibilityLabel={getFeedCardLabel(
          {ownerName, sessionName, day, isPrivate, caption, numbers},
          translate,
        )}
        accessibilityRole={CONST.ROLE.BUTTON}
        onPress={open}
        onLongPress={onLongPress ? () => onLongPress(item) : undefined}
        testID={`session-feed-card-${sessionId}`}>
        <SessionFeedWho
          ownerID={ownerID}
          photoUrl={profile?.photo_url}
          name={ownerName}
          description={`${sessionName} · ${day}`}
          isLive={numbers.isLive}
          isPrivate={isPrivate}
          onOpenProfile={onOpenProfile}
        />
        {/* The list reuses a card for another session as it scrolls. What the
            user opened or swiped to on the last one mustn't come along. */}
        {!!caption && (
          <SessionFeedCaption
            key={`caption-${sessionId}`}
            caption={caption}
            style={[
              styles.ph3,
              styles.pt2,
              hasPhotos ? styles.pb3 : styles.pb2,
            ]}
          />
        )}
        {hasPhotos ? (
          <View style={!caption && styles.pt2}>
            <SessionFeedPhotos
              key={`photos-${sessionId}`}
              sessionId={sessionId}
              photos={photos}
              ownerID={isOwn ? undefined : ownerID}
              canRemove={!isSharedSession(session)}
              numbers={numbers}
            />
          </View>
        ) : (
          <View style={!caption && styles.sessionFeedNumber}>
            <SessionNumberBlock
              numbers={numbers}
              rowStyle={styles.ph3}
              scaleStyle={styles.mt2}
              cardRadius={styles.sessionFeedCard.borderRadius}
            />
          </View>
        )}
      </PressableWithFeedback>
      {!!onOpenMenu && (
        <PressableWithoutFeedback
          accessibilityLabel={translate('sessionMenu.open')}
          accessibilityRole={CONST.ROLE.BUTTON}
          onPress={() => onOpenMenu(item)}
          style={styles.sessionFeedMenuButton}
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

SessionFeedCard.displayName = 'SessionFeedCard';

export default React.memo(
  SessionFeedCard,
  (previous, next) =>
    previous.item.session === next.item.session &&
    previous.item.sessionId === next.item.sessionId &&
    previous.item.ownerID === next.item.ownerID &&
    previous.profile === next.profile &&
    previous.preferences === next.preferences &&
    previous.now === next.now &&
    previous.onOpen === next.onOpen &&
    previous.onOpenProfile === next.onOpenProfile &&
    previous.onOpenMenu === next.onOpenMenu &&
    previous.onLongPress === next.onLongPress &&
    previous.isDated === next.isDated,
);
export type {SessionFeedCardProps};
