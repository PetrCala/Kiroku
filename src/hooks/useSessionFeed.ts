import {useCallback, useEffect, useMemo, useState} from 'react';
import {useOnyx} from 'react-native-onyx';
import {filterBlockedUsers} from '@libs/BlockUtils';
import {
  getFeedEntryItems,
  getNextFeedSource,
  mergeFeedEntries,
} from '@libs/SessionFeed';
import type {FeedEntry, SessionFeedItem} from '@libs/SessionFeed';
import ONYXKEYS from '@src/ONYXKEYS';
import type {UserID, UserList} from '@src/types/onyx/OnyxCommon';
import {isEmptyObject} from '@src/types/utils/EmptyObject';
import useCurrentUserData from './useCurrentUserData';
import useFriendFeedPages from './useFriendFeedPages';
import useOwnSessionPages from './useOwnSessionPages';

type SessionFeedState = {
  /**
   * What the feed shows, newest first: the user's and their friends' sessions,
   * the ones had together as one. Without any of those it's `items`.
   */
  entries: FeedEntry[];

  /** The same sessions one by one */
  items: SessionFeedItem[];

  /** Friends' sessions alone, newest first, for counting the new ones */
  friendItems: SessionFeedItem[];

  /** The friends whose sessions are in here. `undefined` until they're known. */
  friendIDs: UserID[] | undefined;

  /**
   * Whether `friendItems` says something: the friends are known, there are some,
   * and their sessions were read on this device at least once.
   */
  hasLoadedFriends: boolean;

  /** Whether an older session may exist, of the user's or a friend's */
  hasMore: boolean;

  /** True while older sessions are being fetched to show */
  isLoadingMore: boolean;

  /** Fetch until something older shows up. A no-op meanwhile and at the end. */
  loadMore: () => void;

  /** Read friends' newest sessions again */
  refresh: () => Promise<void>;
};

const NO_FRIENDS: UserID[] = [];

/** The signed-in user's friends, without the ones they blocked. */
function getFriendIDs(
  friends: UserList | undefined,
  blocked: UserList | undefined,
): UserID[] {
  return filterBlockedUsers(Object.keys(friends ?? {}), blocked);
}

/**
 * The Home feed: the signed-in user's own sessions and their friends' in one
 * list (docs/session-feed.md, 4.2). The two come from different places, page
 * separately and keep each other back while either has more (see
 * `mergeFeedEntries`), so one page doesn't always add something to see. That's
 * why asking for more asks for a longer list, and pages are read until it is.
 *
 * @param isEnabled - whether the feed is showing, so it may fill itself
 */
function useSessionFeed(userID: UserID, isEnabled: boolean): SessionFeedState {
  const userData = useCurrentUserData();
  const {friends, blocked} = userData;
  // Friends aren't read before the feed that's stored on the device is in: Onyx
  // would put that over a response that beat it.
  const [, storedFeed] = useOnyx(ONYXKEYS.SESSION_FEED);
  const isLoaded = !isEmptyObject(userData) && storedFeed.status === 'loaded';
  const friendIDs = useMemo(
    () => (isLoaded ? getFriendIDs(friends, blocked) : undefined),
    [isLoaded, friends, blocked],
  );
  const ownPages = useOwnSessionPages(userID);
  const friendPages = useFriendFeedPages(friendIDs ?? NO_FRIENDS);

  // A side with nothing on the device and no way to get it doesn't hold the
  // other one back.
  const isWithoutFriends =
    friendPages.hasMore &&
    friendPages.hasFailed &&
    friendPages.items.length === 0;
  const isWithoutOwn =
    ownPages.hasMore && ownPages.hasFailed && ownPages.items.length === 0;
  const friendsSource = useMemo(
    () => ({
      items: friendPages.items,
      // Until it's known who they are there may be some.
      hasMore:
        friendIDs === undefined || (friendPages.hasMore && !isWithoutFriends),
      floor: friendPages.floor,
    }),
    [
      friendIDs,
      friendPages.items,
      friendPages.hasMore,
      friendPages.floor,
      isWithoutFriends,
    ],
  );
  const ownSource = useMemo(
    () => ({
      items: ownPages.items,
      hasMore: ownPages.hasMore && !isWithoutOwn,
      floor: ownPages.floor,
    }),
    [ownPages.items, ownPages.hasMore, ownPages.floor, isWithoutOwn],
  );
  const entries = useMemo(
    () => mergeFeedEntries(ownSource, friendsSource),
    [ownSource, friendsSource],
  );
  const items = useMemo(() => entries.flatMap(getFeedEntryItems), [entries]);

  // How long the list is wanted. It starts at one, which fills an empty feed.
  const [wantedCount, setWantedCount] = useState(1);
  // A side that was left out for want of a connection is still to be read, so
  // this isn't the end of the feed.
  const leftOutSource = isWithoutOwn ? 'own' : undefined;
  const nextSource =
    getNextFeedSource(ownSource, friendsSource) ??
    (isWithoutFriends ? 'friends' : leftOutSource);
  const hasFailed =
    nextSource === 'own' ? ownPages.hasFailed : friendPages.hasFailed;
  const isLoading = ownPages.isLoading || friendPages.isLoading;
  const isShort =
    isEnabled && entries.length < wantedCount && nextSource !== undefined;

  const {loadMore: loadMoreOwn} = ownPages;
  const {loadMore: loadMoreOfFriends} = friendPages;
  const loadNext = useCallback(() => {
    if (nextSource === 'own') {
      loadMoreOwn();
    } else if (nextSource === 'friends') {
      loadMoreOfFriends();
    }
  }, [nextSource, loadMoreOwn, loadMoreOfFriends]);

  // A page that didn't come isn't asked for again here: the next scroll, the
  // next visit and the connection coming back all do.
  useEffect(() => {
    if (!isShort || isLoading || hasFailed) {
      return;
    }
    loadNext();
  }, [isShort, isLoading, hasFailed, loadNext]);

  const loadMore = useCallback(() => {
    if (isLoading) {
      return;
    }
    setWantedCount(entries.length + 1);
    if (hasFailed) {
      loadNext();
    }
  }, [isLoading, entries.length, hasFailed, loadNext]);

  const {refresh: refreshFriends} = friendPages;
  const refresh = useCallback(() => {
    setWantedCount(1);
    return refreshFriends();
  }, [refreshFriends]);

  return {
    entries,
    items,
    friendItems: friendPages.items,
    friendIDs,
    hasLoadedFriends: !!friendIDs?.length && friendPages.hasLoaded,
    hasMore: nextSource !== undefined,
    isLoadingMore: isShort && (isLoading || !hasFailed),
    loadMore,
    refresh,
  };
}

export default useSessionFeed;
export type {SessionFeedState};
