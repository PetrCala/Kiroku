import {useCallback, useMemo, useRef, useState} from 'react';
import {useOnyx} from 'react-native-onyx';
import {getFriendFeedItems, getFriendsFloor} from '@libs/SessionFeed';
import type {FriendsSource} from '@libs/SessionFeed';
import {fetchFeedPage} from '@userActions/SessionFeed';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {FeedPage} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import useJoinedSessionsEnabled from './useJoinedSessionsEnabled';

/** Which feed of friends' sessions: where it's stored and how it's read. */
type FriendFeed = {
  /** The key its items are under: Home's feed, or one group's */
  key:
    | typeof ONYXKEYS.SESSION_FEED
    | `${typeof ONYXKEYS.COLLECTION.GROUP_FEED}${string}`;

  /** Read one page into that key. `undefined` when it didn't come */
  fetchPage: (
    before: string | undefined,
    limit: number,
  ) => Promise<FeedPage | undefined>;
};

type FriendFeedPages = FriendsSource & {
  /** Whether friends' sessions were ever read on this device */
  hasLoaded: boolean;

  /** True while a page is being fetched */
  isLoading: boolean;

  /**
   * Whether the last page didn't come, for being offline or a failed request.
   * Stays so while it's asked for again, until one does come.
   */
  hasFailed: boolean;

  /**
   * Read the newest page again. Behind another page that's on its way, and not
   * at all if that's the same one.
   */
  refresh: () => Promise<void>;

  /** Fetch the next older page. A no-op while one is in flight or at the end. */
  loadMore: () => void;
};

type PageRequest = {
  promise: Promise<void>;

  /** The friends it asks the newest page of, or nothing for an older page */
  firstPageOf: string | undefined;
};

/** All friends' sessions, `GET /v1/feed`. */
const HOME_FEED: FriendFeed = {
  key: ONYXKEYS.SESSION_FEED,
  fetchPage: (before, limit) => fetchFeedPage(before, limit),
};

/**
 * Friends' side of a feed and its pagination (docs/session-feed.md, 4.2): all
 * friends on Home, the ones in a group on its page. The items live in Onyx, so
 * the feed opens on what was loaded last, with or without a connection. The
 * cursor is local: it belongs to the pages read since the screen was mounted,
 * and until the first one is in, more may remain.
 *
 * One request runs at a time. The first page replaces the items and a later one
 * merges into them, so an older page landing behind a fresh first page would
 * leave a hole between the two.
 *
 * @param friendIDs - whose sessions, in an array that stays the same while they do
 * @param source - which feed, Home's if it's left out. Its `fetchPage` has to
 *   stay the same too.
 */
function useFriendFeedPages(
  friendIDs: UserID[],
  {key, fetchPage}: FriendFeed = HOME_FEED,
): FriendFeedPages {
  const [feed] = useOnyx(key);
  // `undefined` until a first page was read.
  const [cursor, setCursor] = useState<string | null>();
  const [isLoading, setIsLoading] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const inFlightRef = useRef<PageRequest | null>(null);
  const queuedRefreshRef = useRef<Promise<void> | null>(null);
  const friendKey = friendIDs.join(',');

  const areJoinedShown = useJoinedSessionsEnabled();
  const items = useMemo(
    () => getFriendFeedItems(feed, friendIDs, areJoinedShown),
    [feed, friendIDs, areJoinedShown],
  );
  const floor = useMemo(() => getFriendsFloor(items), [items]);
  const hasMore = friendIDs.length > 0 && cursor !== null;

  const request = useCallback(
    (before: string | undefined, limit: number) => {
      setIsLoading(true);
      const promise = fetchPage(before, limit)
        .then(page => {
          if (!page) {
            // The read was discarded offline.
            setHasFailed(true);
            return;
          }
          setHasFailed(false);
          setCursor(page.nextCursor);
        })
        .catch(() => setHasFailed(true))
        .finally(() => {
          inFlightRef.current = null;
          setIsLoading(false);
        });
      inFlightRef.current = {
        promise,
        firstPageOf: before === undefined ? friendKey : undefined,
      };
      return promise;
    },
    [friendKey, fetchPage],
  );

  const loadedCount = items.length;
  const refresh = useCallback((): Promise<void> => {
    if (friendKey === '') {
      return Promise.resolve();
    }
    if (queuedRefreshRef.current) {
      return queuedRefreshRef.current;
    }
    const inFlight = inFlightRef.current;
    if (inFlight?.firstPageOf === friendKey) {
      return inFlight.promise;
    }
    // As much as is loaded, so the list doesn't end under somebody who has
    // scrolled down it.
    const limit = Math.min(
      Math.max(loadedCount, CONST.SESSION_FEED_PAGE_SIZE),
      CONST.SESSION_FEED_MAX_PAGE_SIZE,
    );
    if (!inFlight) {
      return request(undefined, limit);
    }
    const queued = inFlight.promise.then(() => {
      queuedRefreshRef.current = null;
      return request(undefined, limit);
    });
    queuedRefreshRef.current = queued;
    return queued;
  }, [friendKey, loadedCount, request]);

  const loadMore = useCallback(() => {
    if (!hasMore || inFlightRef.current || queuedRefreshRef.current) {
      return;
    }
    if (cursor === undefined) {
      refresh();
      return;
    }
    request(cursor ?? undefined, CONST.SESSION_FEED_PAGE_SIZE);
  }, [hasMore, cursor, refresh, request]);

  return {
    items,
    hasMore,
    floor,
    hasLoaded: feed !== undefined,
    isLoading,
    hasFailed,
    refresh,
    loadMore,
  };
}

export default useFriendFeedPages;
export type {FriendFeed, FriendFeedPages};
