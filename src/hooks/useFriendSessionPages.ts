import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {getUserFeedItems} from '@libs/SessionFeed';
import type {SessionFeedItem} from '@libs/SessionFeed';
import {fetchFriendSessionsPage} from '@userActions/SessionFeed';
import CONST from '@src/CONST';
import type {DrinkingSessionId} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import useCachedDrinkingSessions from './useCachedDrinkingSessions';
import useNetwork from './useNetwork';

type FriendSessionPages = {
  /** Their sessions that may show, newest first */
  items: SessionFeedItem[];

  /** Whether an older one may exist */
  hasMore: boolean;

  /** True while pages are being fetched */
  isLoading: boolean;

  /**
   * Whether the last page didn't come, for being offline or a failed request.
   * Stays so while it's asked for again, until one does come.
   */
  hasFailed: boolean;

  /**
   * Fetch older sessions: pages are read until one brings something to show,
   * or there are none left. A no-op while that's under way and at the end.
   */
  loadMore: () => void;
};

/** What the pages of this visit have brought. */
type PagesRead = {
  /** The sessions they carried */
  sessionIds: ReadonlySet<DrinkingSessionId>;

  /** What the next page is older than. `null` once there's none */
  nextCursor: number | null;
};

const NO_SESSIONS: ReadonlySet<DrinkingSessionId> = new Set();

/**
 * Somebody else's sessions, newest first, for the list on their profile
 * (docs/session-feed.md, 10), and the pagination of their history.
 *
 * The sessions are in `cachedDrinkingSessions[userID]`, the map their calendar
 * fills too. But that map only ever grows: a read merges into it, so a session
 * its owner has deleted or made private since stays there until the whole map
 * is dropped. A card would still show its caption and its photos. So, as on
 * Home, every visit reads from the top, and the list is the sessions that
 * these reads brought, looked up in the map. Until the first one answers it's
 * whatever the map holds, so the cards are there at once and offline.
 *
 * The server leaves out the sessions the viewer may not see, after it has cut
 * the page. A page can come with nothing to show and still not be the last, so
 * the reading goes on until one does bring something, with larger pages: a long
 * run of private sessions should take few requests.
 *
 * When the person can't be read any more the server drops their map, and the
 * list empties with it.
 *
 * @param userID - whose sessions. Empty when the profile is the user's own
 * @param isEnabled - whether the list is showing, so it may read
 */
function useFriendSessionPages(
  userID: UserID,
  isEnabled: boolean,
): FriendSessionPages {
  const [cachedByUser] = useCachedDrinkingSessions();
  const sessions = userID ? cachedByUser?.[userID] : undefined;

  const [read, setRead] = useState<PagesRead | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const isInFlightRef = useRef(false);
  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const items = useMemo(() => {
    if (!sessions) {
      return [];
    }
    const shown = read
      ? Object.fromEntries(
          Object.entries(sessions).filter(([sessionId]) =>
            read.sessionIds.has(sessionId),
          ),
        )
      : sessions;
    return getUserFeedItems(shown, userID, false);
  }, [sessions, read, userID]);

  const nextCursor = read?.nextCursor;
  const knownIDs = read?.sessionIds;
  const hasMore = sessions !== undefined && nextCursor !== null;

  const loadMore = useCallback(() => {
    if (!hasMore || isInFlightRef.current) {
      return;
    }
    isInFlightRef.current = true;
    setIsLoading(true);

    const readPage = (
      before: number | undefined,
      known: ReadonlySet<DrinkingSessionId>,
      limit?: number,
    ): Promise<void> =>
      fetchFriendSessionsPage(userID, before, limit).then(page => {
        if (!isMountedRef.current) {
          return;
        }
        if (!page) {
          // The read was discarded offline, or the person can't be read.
          setHasFailed(true);
          return;
        }
        setHasFailed(false);
        const sessionIds = new Set([...known, ...page.sessionIds]);
        setRead({sessionIds, nextCursor: page.nextCursor});
        if (page.sessionIds.length > 0 || page.nextCursor === null) {
          return;
        }
        return readPage(
          page.nextCursor,
          sessionIds,
          CONST.OLDER_FRIEND_SESSIONS_PAGE_SIZE,
        );
      });

    // A visit's first page starts at the top, whatever the map holds.
    readPage(nextCursor ?? undefined, knownIDs ?? NO_SESSIONS)
      .catch(() => setHasFailed(true))
      .finally(() => {
        isInFlightRef.current = false;
        setIsLoading(false);
      });
  }, [userID, hasMore, nextCursor, knownIDs]);

  // The top of the list is read as soon as it shows. A page that didn't come
  // isn't asked for again here: the next scroll does, or the connection coming
  // back.
  const isUnread = isEnabled && hasMore && read === null && !hasFailed;
  useEffect(() => {
    if (!isUnread) {
      return;
    }
    loadMore();
  }, [isUnread, loadMore]);
  useNetwork({
    onReconnect: () => {
      if (!isEnabled || !hasFailed) {
        return;
      }
      loadMore();
    },
  });

  return {items, hasMore, isLoading, hasFailed, loadMore};
}

export default useFriendSessionPages;
export type {FriendSessionPages};
