import {useCallback, useEffect, useMemo, useState} from 'react';
import type {SessionFeedItem} from '@libs/SessionFeed';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import useFriendSessionPages from './useFriendSessionPages';
import useNetwork from './useNetwork';
import useOwnSessionPages from './useOwnSessionPages';

type ProfileSessions = {
  /** The person's sessions, newest first */
  items: SessionFeedItem[];

  /** Whether an older one may exist */
  hasMore: boolean;

  /** True while older sessions are being fetched to show */
  isLoadingMore: boolean;

  /** Fetch until something older shows up. A no-op meanwhile and at the end. */
  loadMore: () => void;
};

/**
 * The sessions on a profile: one person's, as Home's feed would show them
 * (docs/session-feed.md, 10).
 *
 * **The user's own** are Home's side of the feed (`useOwnSessionPages`): the
 * map every screen reads, which the user's own writes keep right. The running
 * session waits until it's over, as it does on Home. Asking for more asks for a
 * longer list, and pages are read until it is.
 *
 * **A friend's** are read from the top on every visit
 * (`useFriendSessionPages`), because what the device holds of them can be out
 * of date. Their running session is there, as live.
 *
 * Only one of the two is at work. The other is given nobody to read.
 *
 * @param isOwn - whether it's the signed-in user's profile
 * @param isEnabled - whether the list is showing, so it may fill itself
 */
function useProfileSessions(
  userID: UserID,
  isOwn: boolean,
  isEnabled: boolean,
): ProfileSessions {
  const {
    items: loadedItems,
    hasMore: hasMoreOwn,
    isLoading,
    hasFailed,
    loadMore: loadNext,
  } = useOwnSessionPages(isOwn ? userID : '');
  const friend = useFriendSessionPages(
    isOwn ? '' : userID,
    isEnabled && !isOwn,
  );

  const ownItems = useMemo(
    () => loadedItems.filter(item => !item.session.ongoing),
    [loadedItems],
  );

  // How long the user's own list is wanted. It starts at one, which finds the
  // latest session of somebody whose last months are empty.
  const [wantedCount, setWantedCount] = useState(1);
  const isShort =
    isOwn && isEnabled && hasMoreOwn && ownItems.length < wantedCount;

  // A page that didn't come isn't asked for again here. The next scroll does,
  // or the connection coming back.
  useEffect(() => {
    if (!isShort || isLoading || hasFailed) {
      return;
    }
    loadNext();
  }, [isShort, isLoading, hasFailed, loadNext]);
  useNetwork({
    onReconnect: () => {
      if (!isShort || !hasFailed) {
        return;
      }
      loadNext();
    },
  });

  const loadMoreOwn = useCallback(() => {
    if (isLoading) {
      return;
    }
    setWantedCount(ownItems.length + 1);
    if (hasFailed) {
      loadNext();
    }
  }, [isLoading, ownItems.length, hasFailed, loadNext]);

  if (!isOwn) {
    return {
      items: friend.items,
      hasMore: friend.hasMore,
      isLoadingMore: friend.isLoading,
      loadMore: friend.loadMore,
    };
  }
  return {
    items: ownItems,
    hasMore: hasMoreOwn,
    isLoadingMore: isShort && (isLoading || !hasFailed),
    loadMore: loadMoreOwn,
  };
}

export default useProfileSessions;
export type {ProfileSessions};
