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
import {useReducedMotion} from 'react-native-reanimated';
import FriendSuggestionsRow from '@components/FriendSuggestions/FriendSuggestionsRow';
import {useUserData} from '@components/OnyxProvider';
import HandoverContent from '@components/SkeletonHandover/HandoverContent';
import HandoverSkeleton from '@components/SkeletonHandover/HandoverSkeleton';
import useSkeletonHandover from '@components/SkeletonHandover/useSkeletonHandover';
import useAppFocusEvent from '@hooks/useAppFocusEvent';
import useCurrentUserPreferences from '@hooks/useCurrentUserPreferences';
import useFriendSuggestions from '@hooks/useFriendSuggestions';
import useIsPlusPlanOn from '@hooks/useIsPlusPlanOn';
import useNetwork from '@hooks/useNetwork';
import useNewFeedItems from '@hooks/useNewFeedItems';
import useScrollToTopOnTabPress from '@hooks/useScrollToTopOnTabPress';
import useSessionFeed from '@hooks/useSessionFeed';
import useThemeStyles from '@hooks/useThemeStyles';
import {isJoinedFeedItem} from '@libs/SessionFeed';
import type {SessionFeedItem} from '@libs/SessionFeed';
import CONST from '@src/CONST';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import BackToTopButton from './BackToTopButton';
import {isFeedAd, placeFeedAds} from './feedAds';
import {
  ARRIVAL_DRAW_DISTANCE,
  ARRIVAL_FADE_DELAY,
  DRAW_DISTANCE,
  isFeedTopInView,
} from './feedArrival';
import getFeedPerson from './getFeedPerson';
import JoinedFeedCard from './JoinedFeedCard';
import NewSessionsButton from './NewSessionsButton';
import openFeedProfile from './openFeedProfile';
import openFeedSession from './openFeedSession';
import SessionFeedAdRow from './SessionFeedAdRow';
import SessionFeedAds, {NO_SLOTS} from './SessionFeedAds';
import type {SessionFeedAdsHandle} from './SessionFeedAds';
import openJoinedPage from './openJoinedPage';
import SessionFeedArrivalHighlight from './SessionFeedArrivalHighlight';
import SessionFeedCard from './SessionFeedCard';
import SessionFeedCell, {FeedGlideContext} from './SessionFeedCell';
import SessionFeedFooter from './SessionFeedFooter';
import SessionFeedMenu from './SessionFeedMenu';
import SessionFeedSkeleton from './SessionFeedSkeleton';
import {
  getHomeRowKey,
  getHomeRowType,
  getRowRange,
  getSuggestionsIndex,
  isSameRange,
  isSessionRow,
  isSuggestionsRow,
  withSuggestionsRow,
} from './suggestionsRow';
import type {HomeFeedRow, RowRange} from './suggestionsRow';
import useBackToTopButton from './useBackToTopButton';
import useFeedArrival from './useFeedArrival';

/**
 * Fetch the next page once the user is within this fraction of the visible
 * length from the end. Generous, so a fling rarely reaches a blank end.
 */
const END_REACHED_THRESHOLD = 0.8;

/** A card counts as seen once half of it has been on screen. */
const VIEWABILITY_CONFIG = {itemVisiblePercentThreshold: 50};

const SCROLL_EVENT_THROTTLE = 16;

/** How many cards stand in for the first ones. */
const SKELETON_COUNT = 2;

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

  /** Whether the header shows skeletons, which the feed's then go below. */
  isHeaderLoading: boolean;

  /** Whether Home has a place for friend suggestions now. */
  areSuggestionsAllowed: boolean;

  /**
   * Padding of the whole scrollable content. Not at the sides: everything but
   * the suggestions, which run to the edges, brings Home's 16 itself.
   */
  contentContainerStyle: StyleProp<ViewStyle>;

  /** Where the floating buttons go to be level with the start button. */
  floatingButtonBottom: number;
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
  isHeaderLoading,
  areSuggestionsAllowed,
  contentContainerStyle,
  floatingButtonBottom,
}: SessionFeedProps) {
  const styles = useThemeStyles();
  const isFocused = useIsFocused();
  const userDataList = useUserData();
  const ownPreferences = useCurrentUserPreferences();
  const listRef = useRef<FlashListRef<HomeFeedRow>>(null);
  const backToTop = useBackToTopButton();
  const scrollToTop = useScrollToTopOnTabPress(
    listRef,
    backToTop.hideForScrollToTop,
  );

  const {
    entries,
    friendItems,
    friendIDs,
    hasLoadedFriends,
    hasMore,
    isLoadingMore,
    loadMore,
    refresh,
  } = useSessionFeed(userID, isReady);

  // Until the first cards are there, or it's known that there are none, two
  // skeletons stand in for them. Only that once: a feed that empties later has
  // nothing to come back to.
  const [hasSettled, setHasSettled] = useState(false);
  const isFirstLoad = isReady && entries.length === 0 && isLoadingMore;
  if (isReady && !isFirstLoad && !hasSettled) {
    setHasSettled(true);
  }
  const isFeedLoading = isHeaderLoading || (!hasSettled && isFirstLoad);
  const {phase, onFaded} = useSkeletonHandover(isFeedLoading);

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
  const {isOffline} = useNetwork({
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

  // Everything above counts cards of sessions. From here on there can be an ad
  // of our own between two of them. Which ones is up to `SessionFeedAds`.
  const isPlanOn = useIsPlusPlanOn();
  const adsRef = useRef<SessionFeedAdsHandle>(null);
  const [adSlots, setAdSlots] = useState(NO_SLOTS);
  const feedRows = useMemo(
    () => placeFeedAds(entries, adSlots),
    [entries, adSlots],
  );
  useLayoutEffect(() => {
    if (isReady) {
      return;
    }
    adsRef.current?.clear();
  }, [isReady]);

  // With too few sessions the row of suggestions waits for those still on their
  // way, which would push it down.
  const isPlaceKnown =
    entries.length >= CONST.FRIEND_SUGGESTIONS.AFTER_SESSION ||
    !hasMore ||
    isOffline;
  const hasPlaceForSuggestions = isReady && !isFeedLoading && isPlaceKnown;
  // The first and the last row in view. The list only tells when these change,
  // not when another row takes a place among them, so whether the suggestions
  // are in view is worked out from the rows there are now.
  const [rangeInView, setRangeInView] = useState<RowRange>();
  // Only the suggestions need it, so without them it's kept where it renders
  // nothing. The list won't tell again just because they are allowed.
  const lastRangeRef = useRef<RowRange>(undefined);
  useEffect(() => {
    if (!areSuggestionsAllowed) {
      return;
    }
    setRangeInView(lastRangeRef.current);
    return () => setRangeInView(undefined);
  }, [areSuggestionsAllowed]);
  const suggestionsIndex = getSuggestionsIndex(feedRows);
  const suggestions = useFriendSuggestions(
    userID,
    areSuggestionsAllowed,
    hasPlaceForSuggestions &&
      rangeInView !== undefined &&
      suggestionsIndex >= rangeInView[0] &&
      suggestionsIndex <= rangeInView[1],
  );
  const hasSuggestions =
    hasPlaceForSuggestions && suggestions.people.length > 0;
  const rows = withSuggestionsRow(feedRows, hasSuggestions);

  // Where the feed starts, and how much of Home is in view, to tell whether the
  // first card is on the first screen. It is once its top row fits, which says
  // whose it is and when.
  const [gap, setGap] = useState<LayoutRectangle>();
  const [visibleHeight, setVisibleHeight] = useState<number>();
  const [isAtTop, setIsAtTop] = useState(true);
  const hasCards = isReady && entries.length > 0;
  const isMeasured =
    hasCards && gap !== undefined && visibleHeight !== undefined;
  // How far that top row is below the screen before any scrolling. Zero or less
  // when it fits.
  const distanceToFeed =
    hasCards && gap !== undefined && visibleHeight !== undefined
      ? gap.y + gap.height + styles.sessionFeedWho.height - visibleHeight
      : undefined;
  const isFirstCardBelowScreen =
    distanceToFeed !== undefined && distanceToFeed > 0;

  // A session that lands while the user looks at where the feed starts gets
  // room made for it (`feedArrival`). What the last scroll said about that
  // place, and before any scroll what holds at the top.
  const feedTop = gap !== undefined ? gap.y + gap.height : undefined;
  const [wasFeedTopInView, setWasFeedTopInView] = useState<boolean>();
  const isWatchingFeedTop =
    isFocused &&
    isReady &&
    phase === 'done' &&
    (wasFeedTopInView ?? isFeedTopInView(0, feedTop, visibleHeight));
  const arrival = useFeedArrival(rows, isWatchingFeedTop);
  const isReducedMotion = useReducedMotion();
  const isGlideOn = arrival.fresh !== undefined && !isReducedMotion;
  const glide = useMemo(
    () => ({keys: arrival.keys, isOn: isGlideOn, crossed: arrival.crossed}),
    [arrival.keys, isGlideOn, arrival.crossed],
  );

  // The last visit on which the user scrolled as far as the feed. From there on
  // nothing in it is news, whether or not they went through all of it.
  const [lastVisitInFeed, setLastVisitInFeed] = useState<number>();
  const isNewButtonVisible = isAtTop && lastVisitInFeed !== visit;
  const onScroll = ({nativeEvent}: NativeSyntheticEvent<NativeScrollEvent>) => {
    backToTop.onScroll(nativeEvent);
    const {y} = nativeEvent.contentOffset;
    setIsAtTop(y <= NEW_BUTTON_SCROLL_LIMIT);
    setWasFeedTopInView(isFeedTopInView(y, feedTop, visibleHeight));
    if (
      distanceToFeed !== undefined &&
      y > Math.max(distanceToFeed, NEW_BUTTON_SCROLL_LIMIT)
    ) {
      setLastVisitInFeed(visit);
      markAllSeen();
    }
  };

  // The session the menu is about, and whether it's from a joint card.
  const [menu, setMenu] = useState<{
    item: SessionFeedItem;
    isOnJoinedCard: boolean;
  }>();
  const [isMenuVisible, setIsMenuVisible] = useState(false);
  const openMenu = useCallback((item: SessionFeedItem) => {
    setMenu({item, isOnJoinedCard: false});
    setIsMenuVisible(true);
  }, []);
  const openJoinedMenu = useCallback((item: SessionFeedItem) => {
    setMenu({item, isOnJoinedCard: true});
    setIsMenuVisible(true);
  }, []);

  const renderRow = (entry: HomeFeedRow) => {
    if (isSuggestionsRow(entry)) {
      return (
        <FriendSuggestionsRow
          people={suggestions.people}
          getOffset={suggestions.getOffset}
          onScrolled={suggestions.onScrolled}
          onUse={suggestions.onUse}
        />
      );
    }
    if (isFeedAd(entry)) {
      return (
        <View style={styles.ph4}>
          <SessionFeedAdRow slot={entry.adSlot} adsRef={adsRef} />
        </View>
      );
    }
    if (isJoinedFeedItem(entry)) {
      return (
        <View style={styles.ph4}>
          <JoinedFeedCard
            joinedID={entry.joinedID}
            people={entry.parts.map(part =>
              getFeedPerson(part, userDataList, ownPreferences),
            )}
            now={now}
            onOpen={openFeedSession}
            onOpenProfile={openFeedProfile}
            onOpenJoined={openJoinedPage}
            onOpenMenu={openJoinedMenu}
          />
        </View>
      );
    }
    const {item, profile, preferences} = getFeedPerson(
      entry,
      userDataList,
      ownPreferences,
    );
    return (
      <View style={styles.ph4}>
        <SessionFeedCard
          item={item}
          profile={profile}
          preferences={preferences}
          now={now}
          onOpen={openFeedSession}
          onOpenProfile={openFeedProfile}
          onOpenMenu={openMenu}
        />
      </View>
    );
  };

  const renderItem = ({item}: ListRenderItemInfo<HomeFeedRow>) => {
    const rowKey = getHomeRowKey(item);
    const isArriving = arrival.fresh?.has(rowKey) ?? false;
    // A card that was taken across the friend suggestions is there at once,
    // and fades in like a new one.
    const isFadingIn = isArriving || (arrival.crossed?.has(rowKey) ?? false);
    // It waits only for a card that is gliding out of its place.
    const fadeDelay = arrival.waiting?.has(rowKey) ? ARRIVAL_FADE_DELAY : 0;
    const fades = arrival.fades.get(rowKey);
    return (
      // The list reuses a row's views for another row. A card that fades in
      // this way has a key of its own, so that it mounts for each fade and
      // never otherwise.
      <HandoverContent
        key={fades === undefined ? undefined : `${rowKey}:${fades}`}
        phase={phase}
        arrivalDelay={isFadingIn ? fadeDelay : undefined}>
        {renderRow(item)}
        {isArriving ? <SessionFeedArrivalHighlight /> : null}
      </HandoverContent>
    );
  };

  const onViewableItemsChanged = useCallback(
    ({viewableItems}: {viewableItems: Array<ViewToken<HomeFeedRow>>}) => {
      markSeen(viewableItems.map(({item}) => item).filter(isSessionRow));
      adsRef.current?.noticeRows(viewableItems);
      const range = getRowRange(viewableItems.map(({index}) => index ?? 0));
      const hasMoved = !isSameRange(lastRangeRef.current, range);
      lastRangeRef.current = range;
      if (areSuggestionsAllowed && hasMoved) {
        setRangeInView(range);
      }
    },
    [markSeen, areSuggestionsAllowed],
  );

  return (
    <FeedGlideContext.Provider value={glide}>
      <FlashList
        ref={listRef}
        data={isReady ? rows : undefined}
        renderItem={renderItem}
        CellRendererComponent={SessionFeedCell}
        drawDistance={arrival.fresh ? ARRIVAL_DRAW_DISTANCE : DRAW_DISTANCE}
        keyExtractor={getHomeRowKey}
        getItemType={getHomeRowType}
        ListHeaderComponent={
          <>
            <View style={styles.ph4}>
              {header}
              {!!(hasCards || hasSuggestions || phase !== 'done') && (
                <View
                  style={styles.sessionFeedGap}
                  onLayout={({nativeEvent}) => setGap(nativeEvent.layout)}
                  testID="session-feed-gap"
                />
              )}
            </View>
            {/* Ends where the first card starts, so a skeleton that fades out
                over the cards hangs from here. */}
            <View>
              {phase !== 'done' && (
                <HandoverSkeleton phase={phase} onFaded={onFaded}>
                  <SessionFeedSkeleton
                    count={SKELETON_COUNT}
                    testID="session-feed-skeleton"
                  />
                </HandoverSkeleton>
              )}
            </View>
          </>
        }
        // Above the rows, for that skeleton.
        ListHeaderComponentStyle={styles.zIndex1}
        ListFooterComponent={
          hasCards ? (
            <View style={styles.ph4} onLayout={backToTop.onEndLayout}>
              <HandoverContent phase={phase}>
                <SessionFeedFooter
                  isLoadingMore={isLoadingMore}
                  hasMore={hasMore}
                  onBackToTop={scrollToTop}
                />
              </HandoverContent>
            </View>
          ) : null
        }
        onEndReached={isReady ? loadMore : undefined}
        onEndReachedThreshold={END_REACHED_THRESHOLD}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={VIEWABILITY_CONFIG}
        refreshing={isPulling}
        onRefresh={onPull}
        onScroll={onScroll}
        onScrollBeginDrag={backToTop.onDragBegin}
        onScrollEndDrag={backToTop.onDragEnd}
        onMomentumScrollBegin={backToTop.onMomentumBegin}
        onMomentumScrollEnd={backToTop.onMomentumEnd}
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
          entries={entries}
          listRef={listRef}
          isMeasured={isMeasured}
          setSlots={setAdSlots}
        />
      )}
      {!!isFirstCardBelowScreen && newItems.count > 0 && (
        <NewSessionsButton
          newItems={newItems}
          isVisible={isNewButtonVisible}
          bottom={floatingButtonBottom}
          onPress={() =>
            listRef.current?.scrollToOffset({
              offset: gap?.y ?? 0,
              animated: true,
            })
          }
        />
      )}
      {hasCards ? (
        <BackToTopButton
          isVisible={backToTop.isShown}
          bottom={floatingButtonBottom}
          onPress={scrollToTop}
        />
      ) : null}
      {!!menu && (
        <SessionFeedMenu
          item={menu.item}
          profile={userDataList?.[menu.item.ownerID]?.profile}
          preferences={
            menu.item.isOwn
              ? ownPreferences
              : userDataList?.[menu.item.ownerID]?.preferences
          }
          isVisible={isMenuVisible}
          isOnJoinedCard={menu.isOnJoinedCard}
          onClose={() => setIsMenuVisible(false)}
        />
      )}
    </FeedGlideContext.Provider>
  );
}

SessionFeed.displayName = 'SessionFeed';
export default SessionFeed;
export type {SessionFeedProps};
