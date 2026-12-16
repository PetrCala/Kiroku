import {useFocusEffect, useIsFocused} from '@react-navigation/native';
import {FlashList} from '@shopify/flash-list';
import type {
  FlashListRef,
  ListRenderItemInfo,
  ViewToken,
} from '@shopify/flash-list';
import type {ReactElement} from 'react';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import type {
  LayoutRectangle,
  NativeScrollEvent,
  NativeSyntheticEvent,
  StyleProp,
  ViewStyle,
} from 'react-native';
import {ActivityIndicator, View} from 'react-native';
import {useUserData} from '@components/OnyxProvider';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useAppFocusEvent from '@hooks/useAppFocusEvent';
import useCurrentUserPreferences from '@hooks/useCurrentUserPreferences';
import useLocalize from '@hooks/useLocalize';
import useNetwork from '@hooks/useNetwork';
import useNewFeedItems from '@hooks/useNewFeedItems';
import useSessionFeed from '@hooks/useSessionFeed';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import type {SessionFeedItem} from '@libs/SessionFeed';
import CONST from '@src/CONST';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import NewSessionsButton from './NewSessionsButton';
import NoFriendsCard from './NoFriendsCard';
import openFeedSession from './openFeedSession';
import SessionFeedCard from './SessionFeedCard';
import SessionFeedHeading from './SessionFeedHeading';
import SessionFeedMenu from './SessionFeedMenu';

/**
 * Fetch the next page once the user is within this fraction of the visible
 * length from the end. Generous, so a fling rarely reaches a blank end.
 */
const END_REACHED_THRESHOLD = 0.8;

/** A card counts as seen once half of it has been on screen. */
const VIEWABILITY_CONFIG = {itemVisiblePercentThreshold: 50};

const SCROLL_EVENT_THROTTLE = 16;

/**
 * Off, and never switched while the list is mounted. On iOS the scroll view
 * remembers the view it was holding in place across a switch, and for FlashList
 * that's an anchor a million points down. The next time it goes on, the list is
 * moved by the difference and lands back at the top. Always on isn't right
 * either: sessions that arrive while the calendar is in view would scroll the
 * user down by as much as arrived.
 */
const MAINTAIN_VISIBLE_CONTENT_POSITION = {disabled: true};

/** How far the user may scroll before "3 new from friends" fades out. */
const NEW_BUTTON_SCROLL_LIMIT = 24;

/** How often a running session's duration moves on, while Home is in view. */
const CLOCK_INTERVAL = 60 * 1000;

type SessionFeedProps = {
  /** Whose feed: the signed-in user on Home. */
  userID: UserID;

  /** What sits above the feed (the live card, the overview, the calendar). */
  header: ReactElement;

  /** Whether the header's data has resolved, so the feed may show its own states. */
  isReady: boolean;

  /** Padding of the whole scrollable content, as the plain ScrollView had it. */
  contentContainerStyle: StyleProp<ViewStyle>;

  /** Where the floating button goes to be level with the start button. */
  newButtonBottom: number;
};

/**
 * Home's scroll container while the feed is on (RFC §10, decision 15): one
 * virtualised list whose header is everything Home showed before (the live
 * card, then the calendar) and whose rows are the user's and their friends'
 * sessions, newest first (docs/session-feed.md, 8.2).
 *
 * The header is a single element rather than list rows so the calendar keeps
 * its identity (and its heavy index) across page loads: only the rows below it
 * change.
 */
function SessionFeed({
  userID,
  header,
  isReady,
  contentContainerStyle,
  newButtonBottom,
}: SessionFeedProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const isFocused = useIsFocused();
  const userDataList = useUserData();
  const ownPreferences = useCurrentUserPreferences();
  const listRef = useRef<FlashListRef<SessionFeedItem>>(null);

  const {
    items,
    friendItems,
    friendIDs,
    hasLoadedFriends,
    hasMore,
    isLoadingMore,
    loadMore,
    refresh,
  } = useSessionFeed(userID, isReady);

  // One "now" for every card, so the relative days and the live durations
  // agree across the list, and a render stays pure.
  const [now, setNow] = useState(() => Date.now());
  // Counts the times the user came to the feed. What's new is fixed for one.
  const [visit, setVisit] = useState(0);
  const {markSeen, ...newItems} = useNewFeedItems(
    userID,
    friendItems,
    visit,
    hasLoadedFriends,
  );

  const refreshRef = useRef(refresh);
  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);
  const lastReadAtRef = useRef(0);
  const readFirstPage = useCallback((): Promise<void> => {
    lastReadAtRef.current = Date.now();
    return refreshRef.current();
  }, []);

  const arrive = useCallback(() => {
    setNow(Date.now());
    setVisit(previous => previous + 1);
    const sinceLastRead = Date.now() - lastReadAtRef.current;
    if (sinceLastRead >= CONST.SESSION_FEED_REFRESH_INTERVAL) {
      readFirstPage();
    }
  }, [readFirstPage]);
  useFocusEffect(
    useCallback(() => {
      arrive();
      const clock = setInterval(() => setNow(Date.now()), CLOCK_INTERVAL);
      return () => clearInterval(clock);
    }, [arrive]),
  );
  useAppFocusEvent(
    useCallback(() => {
      if (!isFocused) {
        return;
      }
      arrive();
    }, [isFocused, arrive]),
  );
  useNetwork({
    onReconnect: () => {
      readFirstPage();
    },
  });
  // A new friend's sessions are worth a read of their own, and on a cold start
  // this is when it's first known whose to ask for.
  const friendKey = friendIDs?.join(',') ?? '';
  useEffect(() => {
    if (friendKey === '') {
      return;
    }
    readFirstPage();
  }, [friendKey, readFirstPage]);

  const [isPulling, setIsPulling] = useState(false);
  const onPull = () => {
    setIsPulling(true);
    setNow(Date.now());
    setVisit(previous => previous + 1);
    readFirstPage().finally(() => setIsPulling(false));
  };

  // Where the feed starts, and how much of Home is in view, to tell whether the
  // heading is on the first screen.
  const [section, setSection] = useState<LayoutRectangle>();
  const [visibleHeight, setVisibleHeight] = useState<number>();
  const [isAtTop, setIsAtTop] = useState(true);
  const headingBottom = section
    ? section.y +
      styles.sessionFeedHeading.marginTop +
      styles.sessionFeedHeading.height
    : undefined;
  const isHeadingBelowScreen =
    headingBottom !== undefined &&
    visibleHeight !== undefined &&
    headingBottom > visibleHeight;

  const onScroll = ({nativeEvent}: NativeSyntheticEvent<NativeScrollEvent>) => {
    const {y} = nativeEvent.contentOffset;
    setIsAtTop(y <= NEW_BUTTON_SCROLL_LIMIT);
  };

  const [menuItem, setMenuItem] = useState<SessionFeedItem>();
  const [isMenuVisible, setIsMenuVisible] = useState(false);
  const openMenu = useCallback((item: SessionFeedItem) => {
    setMenuItem(item);
    setIsMenuVisible(true);
  }, []);

  const renderItem = useCallback(
    ({item}: ListRenderItemInfo<SessionFeedItem>) => {
      const owner = userDataList?.[item.ownerID];
      return (
        <SessionFeedCard
          item={item}
          profile={owner?.profile}
          preferences={item.isOwn ? ownPreferences : owner?.preferences}
          now={now}
          onOpen={openFeedSession}
          onOpenMenu={openMenu}
        />
      );
    },
    [userDataList, ownPreferences, now, openMenu],
  );

  const onViewableItemsChanged = useCallback(
    ({viewableItems}: {viewableItems: Array<ViewToken<SessionFeedItem>>}) =>
      markSeen(viewableItems.map(({item}) => item)),
    [markSeen],
  );

  const renderFooter = () => {
    if (isLoadingMore) {
      return (
        <View style={[styles.alignItemsCenter, styles.p3]}>
          <ActivityIndicator
            size="small"
            color={theme.spinner}
            testID="session-feed-loading"
          />
        </View>
      );
    }
    if (items.length === 0) {
      return (
        <Text
          style={[styles.textSupporting, styles.textAlignCenter, styles.p3]}
          testID="session-feed-empty">
          {translate('homeScreen.feed.empty')}
        </Text>
      );
    }
    if (hasMore) {
      return null;
    }
    return (
      <View style={styles.sessionFeedEnd} testID="session-feed-end">
        <Text style={[styles.mutedTextLabel, styles.textAlignCenter]}>
          {translate('homeScreen.feed.end')}
        </Text>
        <PressableWithFeedback
          accessibilityLabel={translate('homeScreen.feed.backToTop')}
          accessibilityRole={CONST.ROLE.BUTTON}
          style={styles.sessionFeedBackToTop}
          onPress={() =>
            listRef.current?.scrollToOffset({offset: 0, animated: true})
          }>
          <Text style={[styles.textLabel, styles.textStrong]}>
            {translate('homeScreen.feed.backToTop')}
          </Text>
        </PressableWithFeedback>
      </View>
    );
  };

  return (
    <>
      <FlashList
        ref={listRef}
        data={isReady ? items : undefined}
        renderItem={renderItem}
        keyExtractor={keyExtractor}
        getItemType={getItemType}
        ListHeaderComponent={
          <View>
            {header}
            {!!isReady && (
              <View
                onLayout={({nativeEvent}) => setSection(nativeEvent.layout)}
                testID="session-feed">
                <SessionFeedHeading newItems={newItems} />
                {friendIDs?.length === 0 && <NoFriendsCard />}
              </View>
            )}
          </View>
        }
        ListFooterComponent={isReady ? renderFooter() : null}
        onEndReached={isReady ? loadMore : undefined}
        onEndReachedThreshold={END_REACHED_THRESHOLD}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={VIEWABILITY_CONFIG}
        refreshing={isPulling}
        onRefresh={onPull}
        onScroll={onScroll}
        scrollEventThrottle={SCROLL_EVENT_THROTTLE}
        onLayout={({nativeEvent}) =>
          setVisibleHeight(nativeEvent.layout.height)
        }
        maintainVisibleContentPosition={MAINTAIN_VISIBLE_CONTENT_POSITION}
        contentContainerStyle={contentContainerStyle}
        showsVerticalScrollIndicator={false}
      />
      {!!isHeadingBelowScreen && newItems.count > 0 && (
        <NewSessionsButton
          newItems={newItems}
          isVisible={isAtTop}
          bottom={newButtonBottom}
          onPress={() =>
            listRef.current?.scrollToOffset({
              offset: section?.y ?? 0,
              animated: true,
            })
          }
        />
      )}
      {!!menuItem && (
        <SessionFeedMenu
          item={menuItem}
          profile={userDataList?.[menuItem.ownerID]?.profile}
          isVisible={isMenuVisible}
          now={now}
          onClose={() => setIsMenuVisible(false)}
        />
      )}
    </>
  );
}

function keyExtractor({ownerID, sessionId}: SessionFeedItem): string {
  return `${ownerID}_${sessionId}`;
}

/** Cards with a photo are twice as tall, so the two are recycled apart. */
function getItemType({session}: SessionFeedItem): string {
  return session.photos ? 'photo' : 'plain';
}

SessionFeed.displayName = 'SessionFeed';
export default SessionFeed;
export type {SessionFeedProps};
