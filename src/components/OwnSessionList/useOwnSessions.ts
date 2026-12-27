import {useMemo} from 'react';
import {useOnyx} from 'react-native-onyx';
import useOwnDayStartHour from '@hooks/useOwnDayStartHour';
import useOwnSessionPages from '@hooks/useOwnSessionPages';
import type {OwnSessionPages} from '@hooks/useOwnSessionPages';
import {getSessionDay} from '@libs/DrinkingSessionUtils';
import {getOwnFeedItems} from '@libs/SessionFeed';
import type {SessionFeedItem} from '@libs/SessionFeed';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type {DayStartHour} from '@src/types/onyx/Preferences';

type OwnSessions = Pick<
  OwnSessionPages,
  'items' | 'hasMore' | 'isLoading' | 'hasFailed' | 'loadMore'
>;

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
 * The sessions, newest first, with the days in order too. By their start alone
 * they aren't, once a day starts later than midnight: an entry for Saturday
 * starts at its midnight, and would come below a session from 01:30 that's still
 * Friday's.
 */
function orderByDay(
  items: SessionFeedItem[],
  dayStartHour: DayStartHour,
): SessionFeedItem[] {
  if (dayStartHour === CONST.DAY_BOUNDARY.MIDNIGHT) {
    return items;
  }
  const days = new Map(
    items.map(item => [item, getSessionDay(item.session, dayStartHour)]),
  );
  // The sort keeps the order within a day.
  return [...items].sort((a, b) => {
    const [dayA = '', dayB = ''] = [days.get(a), days.get(b)];
    if (dayA === dayB) {
      return 0;
    }
    return dayA < dayB ? 1 : -1;
  });
}

/**
 * Everything the signed-in user has logged, the newest day first, as far as it's
 * on the device. Unlike on Home the running session is in it: there's no live card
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
  const dayStartHour = useOwnDayStartHour();
  const items = useMemo(
    () => orderByDay(withLiveSession(savedItems, live, userID), dayStartHour),
    [savedItems, live, userID, dayStartHour],
  );

  return {items, hasMore, isLoading, hasFailed, loadMore};
}

export default useOwnSessions;
export type {OwnSessions};
