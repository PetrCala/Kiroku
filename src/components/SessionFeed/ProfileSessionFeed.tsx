import {useIsFocused} from '@react-navigation/native';
import {FlashList} from '@shopify/flash-list';
import type {FlashListRef, ListRenderItemInfo} from '@shopify/flash-list';
import type {ReactElement} from 'react';
import React, {useCallback, useRef, useState} from 'react';
import {View} from 'react-native';
import useLocalize from '@hooks/useLocalize';
import useNow from '@hooks/useNow';
import useProfileSessions from '@hooks/useProfileSessions';
import useThemeStyles from '@hooks/useThemeStyles';
import type {SessionFeedItem} from '@libs/SessionFeed';
import type {Preferences, Profile} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import {getFeedCardType, getFeedItemKey} from './feedList';
import openFeedSession from './openFeedSession';
import SessionFeedCard from './SessionFeedCard';
import SessionFeedFooter from './SessionFeedFooter';
import SessionFeedMenu from './SessionFeedMenu';

/** Older sessions are asked for this far from the end, in screens. */
const END_REACHED_THRESHOLD = 0.8;

/** Cards never push what's being read up or down, as on Home. */
const MAINTAIN_VISIBLE_CONTENT_POSITION = {disabled: true};

type ProfileSessionFeedProps = {
  /** Whose profile it is */
  userID: UserID;

  /** Whether that's the signed-in user */
  isOwn: boolean;

  /** What the profile shows above the sessions (the overview, the calendar) */
  header: ReactElement;

  /**
   * Whether the sessions may show: the profile has this person's calendar, and
   * the screen is done sliding in.
   */
  isReady: boolean;

  /** The person's profile */
  profile: Profile | undefined;

  /** Their preferences, the ones the calendar above is drawn with */
  preferences: Preferences | undefined;
};

/**
 * A profile's scroll container while the feed is on (docs/session-feed.md, 10):
 * one virtualised list whose header is everything the profile showed before and
 * whose rows are that person's sessions, newest first, as the cards of Home's
 * feed. Without any there's only the header.
 *
 * The header is a single element rather than list rows so the calendar keeps
 * its identity (and its heavy index) across page loads: only the rows below it
 * change.
 *
 * The cards are as wide as the month card and the calendar above them, which
 * on a profile is wider than on Home.
 */
function ProfileSessionFeed({
  userID,
  isOwn,
  header,
  isReady,
  profile,
  preferences,
}: ProfileSessionFeedProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const listRef = useRef<FlashListRef<SessionFeedItem>>(null);
  // One "now" for every card, so the days agree across the list.
  const now = useNow(useIsFocused());
  const {items, hasMore, isLoadingMore, loadMore} = useProfileSessions(
    userID,
    isOwn,
    isReady,
  );

  const [menuItem, setMenuItem] = useState<SessionFeedItem>();
  const [isMenuVisible, setIsMenuVisible] = useState(false);
  const openMenu = useCallback((item: SessionFeedItem) => {
    setMenuItem(item);
    setIsMenuVisible(true);
  }, []);

  const renderItem = useCallback(
    ({item}: ListRenderItemInfo<SessionFeedItem>) => (
      <View style={styles.ph2}>
        <SessionFeedCard
          item={item}
          profile={profile}
          preferences={preferences}
          now={now}
          onOpen={openFeedSession}
          onOpenMenu={openMenu}
        />
      </View>
    ),
    [profile, preferences, now, openMenu, styles.ph2],
  );

  const hasCards = isReady && items.length > 0;
  // Somebody whose newest sessions the viewer may not see has none yet while
  // the older ones are read.
  const hasFooter = hasCards || (isReady && isLoadingMore);

  return (
    <>
      <FlashList
        ref={listRef}
        data={isReady ? items : undefined}
        renderItem={renderItem}
        keyExtractor={getFeedItemKey}
        getItemType={getFeedCardType}
        ListHeaderComponent={
          <View>
            {header}
            {hasCards ? (
              <View
                style={styles.sessionFeedGap}
                testID="profile-sessions-gap"
              />
            ) : null}
          </View>
        }
        ListFooterComponent={
          hasFooter ? (
            <View style={styles.ph2}>
              <SessionFeedFooter
                isLoadingMore={isLoadingMore}
                hasMore={hasMore}
                endText={translate(
                  isOwn ? 'ownSessions.end' : 'profileScreen.sessionsEnd',
                )}
                onBackToTop={() =>
                  listRef.current?.scrollToOffset({offset: 0, animated: true})
                }
              />
            </View>
          ) : null
        }
        onEndReached={hasCards ? loadMore : undefined}
        onEndReachedThreshold={END_REACHED_THRESHOLD}
        maintainVisibleContentPosition={MAINTAIN_VISIBLE_CONTENT_POSITION}
        showsVerticalScrollIndicator={false}
        testID="profile-sessions"
      />
      {!!menuItem && (
        <SessionFeedMenu
          item={menuItem}
          profile={profile}
          preferences={preferences}
          isVisible={isMenuVisible}
          isOnProfile
          onClose={() => setIsMenuVisible(false)}
        />
      )}
    </>
  );
}

ProfileSessionFeed.displayName = 'ProfileSessionFeed';

export default ProfileSessionFeed;
export type {ProfileSessionFeedProps};
