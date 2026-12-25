import {useMemo} from 'react';
import {useOnyx} from 'react-native-onyx';
import useIsLeavingSession from '@hooks/useIsLeavingSession';
import useOwnSessionPages from '@hooks/useOwnSessionPages';
import type {OwnSessionPages} from '@hooks/useOwnSessionPages';
import {getOwnFeedItems} from '@libs/SessionFeed';
import type {SessionFeedItem} from '@libs/SessionFeed';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession, DrinkingSessionId} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

type OwnSessions = Pick<
  OwnSessionPages,
  'items' | 'hasMore' | 'isLoading' | 'hasFailed' | 'loadMore'
> & {
  /**
   * The shared session the user has just left, until the server confirms it. It
   * reads as over here, but it isn't settled yet, so nothing should change it.
   */
  leavingSessionID: DrinkingSessionId | undefined;

  /** The session in the live buffer, for `openOwnSession` */
  liveSessionID: DrinkingSessionId | undefined;
};

/**
 * The sessions with the live buffer's copy of the running one. The server's
 * copy has none of its drinks until it ends, and right after the start there
 * may not be one.
 */
function withLiveSession(
  items: SessionFeedItem[],
  live: DrinkingSession | undefined,
  userID: UserID,
): SessionFeedItem[] {
  if (!live?.ongoing || !live.id) {
    return items;
  }
  const liveID = live.id;
  if (items.some(({sessionId}) => sessionId === liveID)) {
    return items.map(item =>
      item.sessionId === liveID ? {...item, session: live} : item,
    );
  }
  const [liveItem] = getOwnFeedItems({[liveID]: live}, userID);
  const index = items.findIndex(
    ({session}) => session.start_time <= live.start_time,
  );
  return index === -1
    ? [...items, liveItem]
    : [...items.slice(0, index), liveItem, ...items.slice(index)];
}

/**
 * Everything the signed-in user has logged, newest first, as far as it's on the
 * device. Unlike on Home the running session is in it: there's no live card
 * above this list.
 */
function useOwnSessions(userID: UserID): OwnSessions {
  const {
    items: savedItems,
    hasMore,
    isLoading,
    hasFailed,
    loadMore,
  } = useOwnSessionPages(userID);
  const [live] = useOnyx(ONYXKEYS.ONGOING_SESSION_DATA);
  const allItems = useMemo(
    () => withLiveSession(savedItems, live, userID),
    [savedItems, live, userID],
  );

  const runningSessionID = allItems.find(
    ({session}) => session.ongoing,
  )?.sessionId;
  const isLeaving = useIsLeavingSession(runningSessionID);
  const items = useMemo(
    () =>
      isLeaving
        ? allItems.map(item =>
            item.sessionId === runningSessionID
              ? {...item, session: {...item.session, ongoing: false}}
              : item,
          )
        : allItems,
    [allItems, isLeaving, runningSessionID],
  );

  return {
    items,
    hasMore,
    isLoading,
    hasFailed,
    loadMore,
    leavingSessionID: isLeaving ? runningSessionID : undefined,
    liveSessionID: live?.ongoing ? live.id : undefined,
  };
}

export default useOwnSessions;
export type {OwnSessions};
