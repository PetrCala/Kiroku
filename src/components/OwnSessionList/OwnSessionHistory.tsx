import {FlashList} from '@shopify/flash-list';
import type {
  FlashListRef,
  ListRenderItem,
  ViewToken,
} from '@shopify/flash-list';
import lodashDebounce from 'lodash/debounce';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {View} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import {
  getFeedCardType,
  getFeedItemKey,
} from '@components/SessionFeed/feedList';
import SessionFeedFooter from '@components/SessionFeed/SessionFeedFooter';
import Text from '@components/Text';
import useInitialListScroll from '@hooks/useInitialListScroll';
import type {ListLanding} from '@hooks/useInitialListScroll';
import useLocalize from '@hooks/useLocalize';
import useOwnDayStartHour from '@hooks/useOwnDayStartHour';
import useThemeStyles from '@hooks/useThemeStyles';
import {getSessionDay} from '@libs/DrinkingSessionUtils';
import type {SessionFeedItem} from '@libs/SessionFeed';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DateString} from '@src/types/onyx/OnyxCommon';
import findDayIndex from './findDayIndex';
import type {OwnSessions} from './useOwnSessions';

/** Older sessions are asked for this far from the end, in screens. */
const END_REACHED_THRESHOLD = 0.8;

const VIEWABILITY_CONFIG = {itemVisiblePercentThreshold: 50};

/** So a fast scroll reports the day it ends on and not each one it passes. */
const VISIBLE_DAY_DEBOUNCE_MS = 250;

type OwnSessionHistoryProps = {
  sessions: Pick<
    OwnSessions,
    'items' | 'hasMore' | 'isLoading' | 'hasFailed' | 'loadMore'
  >;

  renderItem: ListRenderItem<SessionFeedItem>;

  /** The day to open at. Later changes don't move the list */
  initialDay: DateString;

  /** Called once the list is at that day */
  onReady: () => void;

  /** The day at the top of the list, each time the user's scroll comes to rest */
  onVisibleDayChange: (day: DateString) => void;
};

/**
 * All of the user's sessions, newest first, opened at a day: its latest session
 * is at the top, with newer ones above and older ones below. A day without any
 * opens at the last session before it.
 */
function OwnSessionHistory({
  sessions,
  renderItem,
  initialDay,
  onReady,
  onVisibleDayChange,
}: OwnSessionHistoryProps) {
  const {items, hasMore, isLoading, hasFailed, loadMore} = sessions;
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const listRef = useRef<FlashListRef<SessionFeedItem>>(null);

  const dayStartHour = useOwnDayStartHour();
  const [landingDay] = useState(initialDay);
  const dayIndex = useMemo(
    () => findDayIndex(items, landingDay, dayStartHour),
    [items, landingDay, dayStartHour],
  );
  const landing = useMemo<ListLanding>(() => {
    if (dayIndex !== undefined) {
      return {index: dayIndex, viewPosition: 0};
    }
    // The day is further back than what's loaded, and more may still come.
    if (hasMore && !hasFailed) {
      return 'waiting';
    }
    return items.length > 0
      ? {index: items.length - 1, viewPosition: 0}
      : 'empty';
  }, [dayIndex, hasMore, hasFailed, items.length]);
  const isWaiting = landing === 'waiting';
  useEffect(() => {
    if (!isWaiting || isLoading) {
      return;
    }
    loadMore();
  }, [isWaiting, isLoading, loadMore]);

  // This list comes back after each search, and lands again then.
  const [hasLanded, setHasLanded] = useState(false);
  const onLanded = useCallback(() => {
    setHasLanded(true);
    onReady();
  }, [onReady]);
  const onLoad = useInitialListScroll({listRef, landing, onReady: onLanded});

  // Undo puts a deleted card back. The list keeps what's on screen in place, so
  // one that was at the top would come back above it, out of sight.
  const [held] = useOnyx(ONYXKEYS.HELD_SESSION_DELETE);
  const heldID = held?.sessionId;
  const lastHeldIDRef = useRef(heldID);
  useEffect(() => {
    const restoredID = lastHeldIDRef.current;
    lastHeldIDRef.current = heldID;
    const list = listRef.current;
    if (!restoredID || restoredID === heldID || !list) {
      return;
    }
    // Not there when the delete went through.
    const index = items.findIndex(({sessionId}) => sessionId === restoredID);
    if (index === -1 || index > list.getFirstVisibleIndex()) {
      return;
    }
    list.scrollToIndex({index, animated: true, viewPosition: 0});
  }, [heldID, items]);

  // Only a scroll of the user's own counts. Opening the list and going back
  // leaves the calendar where it was. A mouse wheel doesn't begin a drag.
  const hasUserScrolledRef = useRef(false);
  const onUserScroll = useCallback(() => {
    hasUserScrolledRef.current = true;
  }, []);
  const reportVisibleDay = useMemo(
    () => lodashDebounce(onVisibleDayChange, VISIBLE_DAY_DEBOUNCE_MS),
    [onVisibleDayChange],
  );
  useEffect(() => () => reportVisibleDay.cancel(), [reportVisibleDay]);
  const onViewableItemsChanged = useCallback(
    ({viewableItems}: {viewableItems: Array<ViewToken<SessionFeedItem>>}) => {
      const top = viewableItems
        .filter(({index}) => index !== null)
        .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
        .at(0);
      if (!hasUserScrolledRef.current || !top) {
        return;
      }
      reportVisibleDay(getSessionDay(top.item.session, dayStartHour));
    },
    [reportVisibleDay, dayStartHour],
  );

  return (
    <View
      // Invisible until it's at its day, so nobody sees it jump there.
      style={[styles.flex1, !hasLanded && styles.opacity0]}
      onWheel={onUserScroll}>
      <FlashList
        ref={listRef}
        data={items}
        renderItem={renderItem}
        keyExtractor={getFeedItemKey}
        getItemType={getFeedCardType}
        // FlashList goes to the first index it gets, however late. If the day
        // only loads after the list opened elsewhere, it has to stay put.
        initialScrollIndex={hasLanded ? undefined : dayIndex}
        onLoad={onLoad}
        onScrollBeginDrag={onUserScroll}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={VIEWABILITY_CONFIG}
        onEndReached={loadMore}
        onEndReachedThreshold={END_REACHED_THRESHOLD}
        ListEmptyComponent={
          <Text style={[styles.mutedTextLabel, styles.textAlignCenter]}>
            {translate('dayOverviewScreen.noDrinkingSessions')}
          </Text>
        }
        ListFooterComponent={
          items.length > 0 ? (
            <SessionFeedFooter
              isLoadingMore={isLoading}
              hasMore={hasMore}
              endText={translate('ownSessions.end')}
              onBackToTop={() =>
                listRef.current?.scrollToOffset({offset: 0, animated: true})
              }
            />
          ) : null
        }
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={[styles.ph4, styles.pt2]}
        testID="own-sessions"
      />
    </View>
  );
}

OwnSessionHistory.displayName = 'OwnSessionHistory';

export default OwnSessionHistory;
