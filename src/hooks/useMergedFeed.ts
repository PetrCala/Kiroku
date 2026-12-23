import {useCallback, useEffect, useMemo, useState} from 'react';
import {getNextFeedSource, mergeSessionFeed} from '@libs/SessionFeed';
import type {SessionFeedItem} from '@libs/SessionFeed';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type {FriendFeedPages} from './useFriendFeedPages';
import type {OwnSessionPages} from './useOwnSessionPages';

type MergedFeedParams = {
  /** The user's own side */
  ownPages: OwnSessionPages;

  /** Their friends' side */
  friendPages: FriendFeedPages;

  /** The friends whose sessions are in it. `undefined` until they're known. */
  friendIDs: UserID[] | undefined;

  /** Whether the feed is showing, so it may fill itself */
  isEnabled: boolean;

  /**
   * Which of the loaded sessions belong in the list. The rest stay out of sight
   * and still count for the paging. Has to stay the same while it means the same.
   */
  isListed?: (item: SessionFeedItem) => boolean;

  /**
   * Whether the user's own sessions only stand between their friends': none is
   * older than the oldest one of a friend, and without any there are none.
   */
  isBoundByFriends?: boolean;
};

type MergedFeed = {
  /** The user's and their friends' sessions, newest first */
  items: SessionFeedItem[];

  /** Whether an older session may exist, of the user's or a friend's */
  hasMore: boolean;

  /** True while older sessions are being fetched to show */
  isLoadingMore: boolean;

  /**
   * Whether what's missing from the list didn't come, for being offline or a
   * failed request. `loadMore` asks for it again.
   */
  hasFailed: boolean;

  /** Fetch until something older shows up. A no-op meanwhile and at the end. */
  loadMore: () => void;

  /** Read friends' newest sessions again */
  refresh: () => Promise<void>;
};

/** Every loaded session is in the list unless a feed says otherwise. */
const listAll = () => true;

/**
 * The user's own sessions and their friends' in one list, for Home and for a
 * group's page (docs/session-feed.md, 4.2). The two come from different places,
 * page separately and keep each other back while either has more (see
 * `mergeSessionFeed`), so one page doesn't always add something to see. That's
 * why asking for more asks for a longer list, and pages are read until it is.
 */
function useMergedFeed({
  ownPages,
  friendPages,
  friendIDs,
  isEnabled,
  isListed = listAll,
  isBoundByFriends = false,
}: MergedFeedParams): MergedFeed {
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
      items: friendPages.items.filter(isListed),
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
      isListed,
    ],
  );
  const ownSource = useMemo(
    () => ({
      items: ownPages.items.filter(isListed),
      hasMore: ownPages.hasMore && !isWithoutOwn,
      floor: ownPages.floor,
    }),
    [ownPages.items, ownPages.hasMore, ownPages.floor, isWithoutOwn, isListed],
  );
  const items = useMemo(
    () => mergeSessionFeed(ownSource, friendsSource, isBoundByFriends),
    [ownSource, friendsSource, isBoundByFriends],
  );

  // How long the list is wanted. It starts at one, which fills an empty feed.
  const [wantedCount, setWantedCount] = useState(1);
  // A side that was left out for want of a connection is still to be read, so
  // this isn't the end of the feed. The user's own side isn't missed where it
  // has no friend's session to stand next to.
  const leftOutSource =
    isWithoutOwn && !(isBoundByFriends && friendsSource.items.length === 0)
      ? 'own'
      : undefined;
  const nextSource =
    getNextFeedSource(ownSource, friendsSource, isBoundByFriends) ??
    (isWithoutFriends ? 'friends' : leftOutSource);
  const hasFailed =
    nextSource === 'own' ? ownPages.hasFailed : friendPages.hasFailed;
  const isLoading = ownPages.isLoading || friendPages.isLoading;
  const isShort =
    isEnabled && items.length < wantedCount && nextSource !== undefined;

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
    setWantedCount(items.length + 1);
    if (hasFailed) {
      loadNext();
    }
  }, [isLoading, items.length, hasFailed, loadNext]);

  const {refresh: refreshFriends} = friendPages;
  const refresh = useCallback(() => {
    setWantedCount(1);
    return refreshFriends();
  }, [refreshFriends]);

  return {
    items,
    hasMore: nextSource !== undefined,
    isLoadingMore: isShort && (isLoading || !hasFailed),
    hasFailed: isShort && !isLoading && hasFailed,
    loadMore,
    refresh,
  };
}

export default useMergedFeed;
export type {MergedFeed};
