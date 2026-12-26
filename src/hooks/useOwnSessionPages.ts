import {useCallback, useMemo, useRef, useState} from 'react';
import {useOnyx} from 'react-native-onyx';
import {getOwnFeedItems} from '@libs/SessionFeed';
import type {OwnSource} from '@libs/SessionFeed';
import {fetchSessionsPage} from '@userActions/SessionFeed';
import ONYXKEYS from '@src/ONYXKEYS';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import useJoinedSessionsEnabled from './useJoinedSessionsEnabled';

type OwnSessionPages = OwnSource & {
  /** True while a page is being fetched */
  isLoading: boolean;

  /**
   * Whether the last page didn't come, for being offline or a failed request.
   * Stays so while it's asked for again, until one does come.
   */
  hasFailed: boolean;

  /** Fetch the next older page. A no-op while one is in flight or at the end. */
  loadMore: () => void;
};

/**
 * The signed-in user's side of the Home feed and its pagination (RFC §10).
 *
 * The list is derived from `cachedDrinkingSessions[userID]`, the one map every
 * session read fills (the app-open snapshot, the calendar's month windows, the
 * feed's own pages), so a session added, edited or deleted anywhere shows up
 * here without the feed holding a copy. Only the pagination state is local: the
 * cursor is simply the oldest loaded session (the map is a contiguous run from
 * the newest downwards, so nothing older is loaded and nothing newer missing),
 * and the end of the history is remembered as the cursor the server answered
 * "nothing older" for. If the map later shrinks (a full re-baseline replaces
 * it with the boot window), the oldest loaded session moves and paging resumes
 * from there by itself.
 *
 * Two marks end paging without a round trip: the user's `earliest_session_at`,
 * once the oldest loaded session reaches it, and `SESSIONS_LOADED_FROM` at 0,
 * which the history read behind app open leaves (see `SessionWindow`).
 */
function useOwnSessionPages(userID: UserID): OwnSessionPages {
  const [cachedByUser] = useOnyx(ONYXKEYS.CACHED_DRINKING_SESSIONS);
  const [userDataList] = useOnyx(ONYXKEYS.USER_DATA_LIST);
  const [loadedFromByUser] = useOnyx(ONYXKEYS.SESSIONS_LOADED_FROM);
  const [held] = useOnyx(ONYXKEYS.HELD_SESSION_DELETE);
  const sessions = cachedByUser?.[userID];
  const earliestSessionAt = userDataList?.[userID]?.earliest_session_at;
  const loadedFrom = loadedFromByUser?.[userID];

  // Paging goes by every session that's loaded. One that was just deleted is
  // only left out of the list: without it the cursor would move to a newer
  // session, and the next page would ask for the deleted one again.
  const areJoinedShown = useJoinedSessionsEnabled();
  const loadedItems = useMemo(
    () => getOwnFeedItems(sessions, userID, areJoinedShown),
    [sessions, userID, areJoinedShown],
  );
  const oldestLoaded = loadedItems.at(-1)?.session.start_time;
  const items = useMemo(
    () =>
      held
        ? loadedItems.filter(item => item.sessionId !== held.sessionId)
        : loadedItems,
    [loadedItems, held],
  );

  // The cursor the server last said had nothing older than it. Compared by
  // value: if the oldest loaded session changes, the answer no longer applies.
  const [endedAt, setEndedAt] = useState<{cursor: number | undefined} | null>(
    null,
  );
  const [isLoading, setIsLoading] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const isInFlightRef = useRef(false);

  const reachedFloor =
    loadedFrom === 0 ||
    (earliestSessionAt !== undefined &&
      oldestLoaded !== undefined &&
      oldestLoaded <= earliestSessionAt);
  const hasMore =
    sessions !== undefined &&
    !reachedFloor &&
    !(endedAt !== null && endedAt.cursor === oldestLoaded);

  const loadMore = useCallback(() => {
    if (!hasMore || isInFlightRef.current) {
      return;
    }
    isInFlightRef.current = true;
    setIsLoading(true);
    fetchSessionsPage(userID, oldestLoaded)
      .then(page => {
        if (!page) {
          // The read was discarded offline.
          setHasFailed(true);
          return;
        }
        setHasFailed(false);
        if (page.nextCursor === null) {
          setEndedAt({cursor: oldestLoaded});
        }
      })
      .catch(() => setHasFailed(true))
      .finally(() => {
        isInFlightRef.current = false;
        setIsLoading(false);
      });
  }, [userID, hasMore, oldestLoaded]);

  return {
    items,
    hasMore,
    floor: loadedFrom ?? oldestLoaded,
    isLoading,
    hasFailed,
    loadMore,
  };
}

export default useOwnSessionPages;
export type {OwnSessionPages};
