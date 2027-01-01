import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {getUserFeedItems} from '@libs/SessionFeed';
import type {SessionFeedItem} from '@libs/SessionFeed';
import {fetchFriendSessionsPage} from '@userActions/SessionFeed';
import CONST from '@src/CONST';
import type {DrinkingSessionList} from '@src/types/onyx';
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
  /** The sessions they carried, as the server had them */
  sessions: DrinkingSessionList;

  /** What the next page is older than. `null` once there's none */
  nextCursor: number | null;
};

const NO_SESSIONS: DrinkingSessionList = {};

/**
 * Somebody else's sessions, newest first, for the list on their profile
 * (docs/session-feed.md, 10), and the pagination of their history.
 *
 * Their sessions are in `cachedDrinkingSessions[userID]`, the map their
 * calendar fills too. But a read merges into that map, and a merge takes
 * nothing out. A session its owner has deleted or made private since stays
 * there until the calendar's window read covers it (`GoneSessions`) or the
 * user opens it, and a caption or a photo that's gone from one stays too.
 * A card would still show them. So, as on Home, every visit reads from the
 * top, and the list is what these reads brought, as they brought it. The map
 * only says which of those sessions the device still holds: one that's taken
 * out of it later goes from the list as well. Until the first read answers,
 * the list is whatever the map holds, so the cards are there at once, and
 * offline.
 *
 * The server leaves out the sessions the viewer may not see, after it has cut
 * the page. A page can come with nothing to show and still not be the last, so
 * the reading goes on until one does bring something, with larger pages: a long
 * run of private sessions should take few requests.
 *
 * When the person can't be read any more the server drops their map. The list
 * empties with it and forgets what it has read, so that it starts from the top
 * if they can be read again.
 *
 * @param userID - whose sessions. Empty when the profile is the user's own
 * @param isEnabled - whether the list is showing, so it may read
 */
function useFriendSessionPages(
  userID: UserID,
  isEnabled: boolean,
): FriendSessionPages {
  const [cachedByUser] = useCachedDrinkingSessions();
  const heldSessions = userID ? cachedByUser?.[userID] : undefined;
  const isHeld = heldSessions !== undefined;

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

  // Their map going away, or coming back, starts the list over: what was read
  // before belongs to sessions the viewer lost sight of in between.
  const [wasHeld, setWasHeld] = useState(isHeld);
  if (wasHeld !== isHeld) {
    setWasHeld(isHeld);
    setRead(null);
    setHasFailed(false);
  }

  const readSessions = read?.sessions;
  const items = useMemo(() => {
    if (!heldSessions) {
      return [];
    }
    const shown = readSessions
      ? Object.fromEntries(
          Object.entries(readSessions).filter(
            ([sessionId]) => heldSessions[sessionId] !== undefined,
          ),
        )
      : heldSessions;
    return getUserFeedItems(shown, userID, false);
  }, [heldSessions, readSessions, userID]);

  const nextCursor = read?.nextCursor;
  const hasMore = isHeld && nextCursor !== null;

  const loadMore = useCallback(() => {
    if (!hasMore || isInFlightRef.current) {
      return;
    }
    isInFlightRef.current = true;
    setIsLoading(true);

    const readPage = (
      before: number | undefined,
      known: DrinkingSessionList,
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
        const sessions = {...known, ...page.sessions};
        setRead({sessions, nextCursor: page.nextCursor});
        if (Object.keys(page.sessions).length > 0 || page.nextCursor === null) {
          return;
        }
        return readPage(
          page.nextCursor,
          sessions,
          CONST.OLDER_FRIEND_SESSIONS_PAGE_SIZE,
        );
      });

    // A visit's first page starts at the top, whatever the map holds.
    readPage(nextCursor ?? undefined, readSessions ?? NO_SESSIONS)
      .catch(() => setHasFailed(true))
      .finally(() => {
        isInFlightRef.current = false;
        setIsLoading(false);
      });
  }, [userID, hasMore, nextCursor, readSessions]);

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
