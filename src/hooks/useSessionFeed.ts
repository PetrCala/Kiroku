import {useMemo} from 'react';
import {useOnyx} from 'react-native-onyx';
import {filterBlockedUsers} from '@libs/BlockUtils';
import type {SessionFeedItem} from '@libs/SessionFeed';
import {fetchFeedPage} from '@userActions/SessionFeed';
import ONYXKEYS from '@src/ONYXKEYS';
import type {UserID, UserList} from '@src/types/onyx/OnyxCommon';
import {isEmptyObject} from '@src/types/utils/EmptyObject';
import useCurrentUserData from './useCurrentUserData';
import useFriendFeedPages from './useFriendFeedPages';
import type {FriendFeed} from './useFriendFeedPages';
import useMergedFeed from './useMergedFeed';
import type {MergedFeed} from './useMergedFeed';
import useOwnSessionPages from './useOwnSessionPages';

type SessionFeedState = MergedFeed & {
  /** Friends' sessions alone, newest first, for counting the new ones */
  friendItems: SessionFeedItem[];

  /** The friends whose sessions are in here. `undefined` until they're known. */
  friendIDs: UserID[] | undefined;

  /**
   * Whether `friendItems` says something: the friends are known, there are some,
   * and their sessions were read on this device at least once.
   */
  hasLoadedFriends: boolean;
};

const NO_FRIENDS: UserID[] = [];

/** All friends' sessions, `GET /v1/feed`. */
const HOME_FEED: FriendFeed = {
  key: ONYXKEYS.SESSION_FEED,
  fetchPage: (before, limit) => fetchFeedPage(before, limit),
};

/** The signed-in user's friends, without the ones they blocked. */
function getFriendIDs(
  friends: UserList | undefined,
  blocked: UserList | undefined,
): UserID[] {
  return filterBlockedUsers(Object.keys(friends ?? {}), blocked);
}

/**
 * The Home feed: the signed-in user's own sessions and their friends' in one
 * list (docs/session-feed.md, 4.2). `useMergedFeed` has the rules.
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
  const friendPages = useFriendFeedPages(friendIDs ?? NO_FRIENDS, HOME_FEED);
  const feed = useMergedFeed({ownPages, friendPages, friendIDs, isEnabled});

  return {
    ...feed,
    friendItems: friendPages.items,
    friendIDs,
    hasLoadedFriends: !!friendIDs?.length && friendPages.hasLoaded,
  };
}

export default useSessionFeed;
export type {SessionFeedState};
