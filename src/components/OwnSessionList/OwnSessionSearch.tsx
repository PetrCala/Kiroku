import {FlashList} from '@shopify/flash-list';
import type {FlashListRef, ListRenderItem} from '@shopify/flash-list';
import React, {useEffect, useMemo, useRef} from 'react';
import {ActivityIndicator, View} from 'react-native';
import {
  getFeedCardType,
  getFeedItemKey,
} from '@components/SessionFeed/feedList';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useOwnDayStartHour from '@hooks/useOwnDayStartHour';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import type {SessionFeedItem} from '@libs/SessionFeed';
import {searchSessions} from '@libs/SessionSearch';
import type {OwnSessions} from './useOwnSessions';

/** The best results come first, and stay there when more are found. */
const MAINTAIN_VISIBLE_CONTENT_POSITION = {disabled: true};

type OwnSessionSearchProps = {
  sessions: Pick<
    OwnSessions,
    'items' | 'hasMore' | 'isLoading' | 'hasFailed' | 'loadMore'
  >;

  /** What to search for, with at least one word in it */
  query: string;

  renderItem: ListRenderItem<SessionFeedItem>;
};

/**
 * The user's sessions that match a search, newest first. It searches what's on
 * the device, which soon after launch is everything. Until then it reads the
 * rest, and says so if that didn't work.
 */
function OwnSessionSearch({
  sessions,
  query,
  renderItem,
}: OwnSessionSearchProps) {
  const {items, hasMore, isLoading, hasFailed, loadMore} = sessions;
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate, preferredLocale} = useLocalize();
  const dayStartHour = useOwnDayStartHour();
  const listRef = useRef<FlashListRef<SessionFeedItem>>(null);
  const found = useMemo(
    () => searchSessions(items, query, preferredLocale, dayStartHour),
    [items, query, preferredLocale, dayStartHour],
  );

  // A read that failed isn't repeated by itself, but each search tries it once.
  const lastTriedQueryRef = useRef<string>(undefined);
  useEffect(() => {
    if (!hasMore || isLoading) {
      return;
    }
    if (hasFailed && lastTriedQueryRef.current === query) {
      return;
    }
    lastTriedQueryRef.current = query;
    loadMore();
  }, [hasMore, isLoading, hasFailed, loadMore, query]);

  // Another search starts at its first result.
  useEffect(() => {
    listRef.current?.scrollToOffset({offset: 0, animated: false});
  }, [query]);

  const isIncomplete = hasMore && hasFailed && !isLoading;
  const isStillReading = hasMore && !isIncomplete;

  return (
    <FlashList
      ref={listRef}
      data={found}
      renderItem={renderItem}
      keyExtractor={getFeedItemKey}
      getItemType={getFeedCardType}
      maintainVisibleContentPosition={MAINTAIN_VISIBLE_CONTENT_POSITION}
      ListEmptyComponent={
        isStillReading ? null : (
          <View style={styles.p5} testID="own-sessions-no-matches">
            <Text style={[styles.textNormal, styles.textAlignCenter]}>
              {translate('ownSessions.noMatches', {query: query.trim()})}
            </Text>
            <Text
              style={[
                styles.mutedTextLabel,
                styles.textAlignCenter,
                styles.mt1,
              ]}>
              {translate('ownSessions.noMatchesDetail')}
            </Text>
          </View>
        )
      }
      ListFooterComponent={
        <>
          {!!isStillReading && (
            <View style={[styles.alignItemsCenter, styles.p3]}>
              <ActivityIndicator size="small" color={theme.spinner} />
            </View>
          )}
          {!!isIncomplete && (
            <Text
              style={[styles.mutedTextLabel, styles.textAlignCenter]}
              testID="own-sessions-incomplete">
              {translate('ownSessions.incomplete')}
            </Text>
          )}
        </>
      }
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={[
        styles.ph4,
        styles.pt2,
        styles.ownSessionSearchContent,
      ]}
      testID="own-sessions-found"
    />
  );
}

OwnSessionSearch.displayName = 'OwnSessionSearch';

export default OwnSessionSearch;
