import {useCallback, useEffect, useState} from 'react';
import {useOnyx} from 'react-native-onyx';
import {
  getFeedEntryItems,
  getFeedItemId,
  getNewFeedItems,
} from '@libs/SessionFeed';
import type {FeedEntry, NewFeedItems, SessionFeedItem} from '@libs/SessionFeed';
import {markFeedItemsSeen} from '@userActions/SessionFeed';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {FeedItemId} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

type UseNewFeedItems = NewFeedItems & {
  /** Remember that these cards have been on screen, with all that's on them */
  markSeen: (entries: FeedEntry[]) => void;

  /** Remember everything that can count as new, on screen or not */
  markAllSeen: () => void;
};

/**
 * How many friends' sessions are new to the user, and the record that says so
 * (docs/session-feed.md, 8.2). It's counted against what had been seen when
 * they arrived, so it doesn't tick down while they scroll.
 *
 * The first feed this device ever shows counts as seen in whole. Otherwise the
 * second visit after an install would call everything new that the first one
 * didn't scroll to.
 *
 * @param visit - a number that changes with every arrival at the feed
 * @param hasLoaded - whether `friendItems` is what the server last sent, rather
 *   than empty for want of it
 */
function useNewFeedItems(
  userID: UserID,
  friendItems: SessionFeedItem[],
  visit: number,
  hasLoaded: boolean,
): UseNewFeedItems {
  const [seenByUser, seenStatus] = useOnyx(ONYXKEYS.SESSION_FEED_SEEN);
  const isRecordLoaded = seenStatus.status === 'loaded';
  const seen = seenByUser?.[userID];

  const [arrival, setArrival] = useState<{
    visit: number;
    seen: Record<FeedItemId, number> | undefined;
  }>();
  if (isRecordLoaded && arrival?.visit !== visit) {
    setArrival({visit, seen});
  }

  const needsRecord = isRecordLoaded && hasLoaded && seen === undefined;
  useEffect(() => {
    if (!needsRecord) {
      return;
    }
    markFeedItemsSeen(
      userID,
      friendItems.map(item => getFeedItemId(item.ownerID, item.sessionId)),
    );
  }, [needsRecord, userID, friendItems]);

  const markSeen = useCallback(
    (entries: FeedEntry[]) => {
      const ids = entries
        .flatMap(getFeedEntryItems)
        .filter(item => !item.isOwn)
        .map(item => getFeedItemId(item.ownerID, item.sessionId));
      if (ids.length === 0) {
        return;
      }
      markFeedItemsSeen(userID, ids);
    },
    [userID],
  );
  const markAllSeen = useCallback(
    () => markSeen(friendItems.slice(0, CONST.SESSION_FEED_PAGE_SIZE)),
    [friendItems, markSeen],
  );

  return {
    ...getNewFeedItems(friendItems, arrival?.seen),
    markSeen,
    markAllSeen,
  };
}

export default useNewFeedItems;
export type {UseNewFeedItems};
