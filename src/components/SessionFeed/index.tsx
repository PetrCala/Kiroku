import {useFocusEffect, useIsFocused} from '@react-navigation/native';
import {FlashList} from '@shopify/flash-list';
import type {
  FlashListRef,
  ListRenderItemInfo,
  ViewToken,
} from '@shopify/flash-list';
import type {ReactElement} from 'react';
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  LayoutRectangle,
  NativeScrollEvent,
  NativeSyntheticEvent,
  StyleProp,
  ViewStyle,
} from 'react-native';
import {View} from 'react-native';
import {useUserData} from '@components/OnyxProvider';
import useAppFocusEvent from '@hooks/useAppFocusEvent';
import useCurrentUserPreferences from '@hooks/useCurrentUserPreferences';
import useIsPlusPlanOn from '@hooks/useIsPlusPlanOn';
import useNetwork from '@hooks/useNetwork';
import useNewFeedItems from '@hooks/useNewFeedItems';
import useSessionFeed from '@hooks/useSessionFeed';
import useThemeStyles from '@hooks/useThemeStyles';
import type {SessionFeedItem} from '@libs/SessionFeed';
import CONST from '@src/CONST';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import {getFeedRowKey, getFeedRowType, isFeedAd, placeFeedAds} from './feedAds';
import type {FeedRow} from './feedAds';
import NewSessionsButton from './NewSessionsButton';
import openFeedSession from './openFeedSession';
import SessionFeedAdRow from './SessionFeedAdRow';
import SessionFeedAds, {NO_SLOTS} from './SessionFeedAds';
import type {SessionFeedAdsHandle} from './SessionFeedAds';
import SessionFeedCard from './SessionFeedCard';
import SessionFeedFooter from './SessionFeedFooter';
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

/**
 * How far the user may scroll before "3 new from friends" fades out. Back above
 * it the button returns, unless they got as far as the feed in between.
 */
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
 * sessions, newest first (docs/session-feed.md, 8.2). Without any there's only
 * the header.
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
  const isFocused = useIsFocused();
  const userDataList = useUserData();
  const ownPreferences = useCurrentUserPreferences();
  const listRef = useRef<FlashListRef<FeedRow>>(null);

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
  const {markSeen, markAllSeen, ...newItems} = useNewFeedItems(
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
  // first card is on the first screen. It is once its top row fits, which says
  // whose it is and when.
  const [gap, setGap] = useState<LayoutRectangle>();
  const [visibleHeight, setVisibleHeight] = useState<number>();
  const [isAtTop, setIsAtTop] = useState(true);
  const hasCards = isReady && items.length > 0;
  // How far that top row is below the screen before any scrolling. Zero or less
  // when it fits.
  const distanceToFeed =
    hasCards && gap !== undefined && visibleHeight !== undefined
      ? gap.y + gap.height + styles.sessionFeedWho.height - visibleHeight
      : undefined;
  const isFirstCardBelowScreen =
    distanceToFeed !== undefined && distanceToFeed > 0;

  // The last visit on which the user scrolled as far as the feed. From there on
  // nothing in it is news, whether or not they went through all of it.
  const [lastVisitInFeed, setLastVisitInFeed] = useState<number>();
  const isNewButtonVisible = isAtTop && lastVisitInFeed !== visit;
  const onScroll = ({nativeEvent}: NativeSyntheticEvent<NativeScrollEvent>) => {
    const {y} = nativeEvent.contentOffset;
    setIsAtTop(y <= NEW_BUTTON_SCROLL_LIMIT);
    if (
      distanceToFeed !== undefined &&
      y > Math.max(distanceToFeed, NEW_BUTTON_SCROLL_LIMIT)
    ) {
      setLastVisitInFeed(visit);
      markAllSeen();
    }
  };

  const [menuItem, setMenuItem] = useState<SessionFeedItem>();
  const [isMenuVisible, setIsMenuVisible] = useState(false);
  const openMenu = useCallback((item: SessionFeedItem) => {
    setMenuItem(item);
    setIsMenuVisible(true);
  }, []);

  // Everything above counts sessions. From here on there can be an ad of our
  // own between two of them. Which ones is up to `SessionFeedAds`.
  const isPlanOn = useIsPlusPlanOn();
  const isMeasured =
    hasCards && gap !== undefined && visibleHeight !== undefined;
  const adsRef = useRef<SessionFeedAdsHandle>(null);
  const [adSlots, setAdSlots] = useState(NO_SLOTS);
  const rows = useMemo(() => placeFeedAds(items, adSlots), [items, adSlots]);
  useLayoutEffect(() => {
    if (isReady) {
      return;
    }
    adsRef.current?.clear();
  }, [isReady]);

  const renderItem = useCallback(
    ({item}: ListRenderItemInfo<FeedRow>) => {
      if (isFeedAd(item)) {
        return <SessionFeedAdRow slot={item.adSlot} adsRef={adsRef} />;
      }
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
    ({viewableItems}: {viewableItems: Array<ViewToken<FeedRow>>}) => {
      markSeen(
        viewableItems.flatMap(({item}) => (isFeedAd(item) ? [] : [item])),
      );
      adsRef.current?.noticeRows(viewableItems);
    },
    [markSeen],
  );

  return (
    <>
      <FlashList
        ref={listRef}
        data={isReady ? rows : undefined}
        renderItem={renderItem}
        keyExtractor={getFeedRowKey}
        getItemType={getFeedRowType}
        ListHeaderComponent={
          <View>
            {header}
            {!!hasCards && (
              <View
                style={styles.sessionFeedGap}
                onLayout={({nativeEvent}) => setGap(nativeEvent.layout)}
                testID="session-feed-gap"
              />
            )}
          </View>
        }
        ListFooterComponent={
          hasCards ? (
            <SessionFeedFooter
              isLoadingMore={isLoadingMore}
              hasMore={hasMore}
              onBackToTop={() =>
                listRef.current?.scrollToOffset({offset: 0, animated: true})
              }
            />
          ) : null
        }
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
        testID="session-feed"
      />
      {!!isPlanOn && (
        <SessionFeedAds
          ref={adsRef}
          items={items}
          listRef={listRef}
          isMeasured={isMeasured}
          setSlots={setAdSlots}
        />
      )}
      {!!isFirstCardBelowScreen && newItems.count > 0 && (
        <NewSessionsButton
          newItems={newItems}
          isVisible={isNewButtonVisible}
          bottom={newButtonBottom}
          onPress={() =>
            listRef.current?.scrollToOffset({
              offset: gap?.y ?? 0,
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
          onClose={() => setIsMenuVisible(false)}
        />
      )}
    </>
  );
}

SessionFeed.displayName = 'SessionFeed';
export default SessionFeed;
export type {SessionFeedProps};
