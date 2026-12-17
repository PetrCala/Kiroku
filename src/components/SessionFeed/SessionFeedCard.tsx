import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {
  PressableWithFeedback,
  PressableWithoutFeedback,
} from '@components/Pressable';
import SessionNumberBlock from '@components/SessionNumberBlock';
import useCurrentUserPreferences from '@hooks/useCurrentUserPreferences';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {resolvePalette} from '@libs/SessionColorPalettes';
import type {SessionFeedItem} from '@libs/SessionFeed';
import {getSessionNumbers} from '@libs/SessionNumbers';
import {isSessionPrivate} from '@libs/SessionVisibility';
import CONST from '@src/CONST';
import type {Preferences, Profile} from '@src/types/onyx';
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
   * to the same number, at the same colour level, here and in the owner's
   * calendar. Only the palette is the viewer's.
   */
  preferences: Preferences | undefined;

  /** "Now", taken by the list so that every card agrees on it */
  now: number;

  /** Open the session's page */
  onOpen: (item: SessionFeedItem) => void;

  /** Open what's behind "..." */
  onOpenMenu: (item: SessionFeedItem) => void;
};

/**
 * One session in the Home feed, the user's own or a friend's
 * (docs/session-feed.md, 8.3): who and when, the caption, the number with the
 * drinks beside it, and the session's strip as the card's bottom edge. Photos
 * go in behind the number.
 *
 * To a screen reader the card is one button that says everything on it, and
 * "..." is another, which is why it lies over the card and not inside.
 */
function SessionFeedCard({
  item,
  profile,
  preferences,
  now,
  onOpen,
  onOpenMenu,
}: SessionFeedCardProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  // Home is drawn in the signed-in user's palette, no matter whose session it
  // is (docs/session-feed.md, 2). The units and the thresholds stay the owner's.
  const ownPreferences = useCurrentUserPreferences();
  const palette = resolvePalette(ownPreferences?.session_color_palette);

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
  const {ownerName, sessionName, day} = describeFeedItem(
    item,
    profile,
    now,
    translate,
  );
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
        testID={`session-feed-card-${sessionId}`}>
        <SessionFeedWho
          photoUrl={profile?.photo_url}
          name={ownerName}
          description={`${sessionName} · ${day}`}
          isLive={numbers.isLive}
          isPrivate={isPrivate}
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
    previous.onOpenMenu === next.onOpenMenu,
);
export type {SessionFeedCardProps};
