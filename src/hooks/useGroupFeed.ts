import {useCallback, useEffect, useMemo, useState} from 'react';
import {useOnyx} from 'react-native-onyx';
import {useFirebase} from '@context/global/FirebaseContext';
import {getFriendsInGroup} from '@libs/GroupUtils';
import {mergeSessionFeed} from '@libs/SessionFeed';
import type {OwnSource, SessionFeedItem} from '@libs/SessionFeed';
import {fetchGroupFeedPage} from '@userActions/Group';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {GroupID} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import useCurrentUserData from './useCurrentUserData';
import useFeatureFlag from './useFeatureFlag';
import useFriendFeedPages from './useFriendFeedPages';
import type {FriendFeed} from './useFriendFeedPages';
import useGroupSessionsEnabled from './useGroupSessionsEnabled';
import useReadOnVisit from './useReadOnVisit';
import useStoredGroup from './useStoredGroup';

type GroupFeedState = {
  /** Whether the group's page has a feed at all: it needs `SESSION_FEED` too */
  isEnabled: boolean;

  /** The friends' sessions, newest first */
  items: SessionFeedItem[];

  /** Whether a friend may have an older one */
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

  /** Read the newest sessions again */
  refresh: () => Promise<void>;
};

const NO_FRIENDS: UserID[] = [];

/** The user's own sessions aren't on a group's page. Home has them. */
const NO_OWN_SESSIONS: OwnSource = {
  items: [],
  hasMore: false,
  floor: undefined,
};

/**
 * The sessions on a group's page: those of the members who are the user's
 * friends right now (docs/groups.md, 4.3). A shared session is one card, also
 * when the user was in it: a friend's. A session the page shows as on isn't
 * repeated.
 *
 * Reads the newest page on a visit, at most once a minute, like Home does.
 */
function useGroupFeed(groupID: GroupID): GroupFeedState {
  const isFeedEnabled = useFeatureFlag('SESSION_FEED');
  const areSessionsEnabled = useGroupSessionsEnabled();
  const {auth} = useFirebase();
  const userID = auth?.currentUser?.uid;
  const {friends, blocked} = useCurrentUserData();
  const {group} = useStoredGroup(groupID);
  const source = useMemo<FriendFeed>(
    () => ({
      key: `${ONYXKEYS.COLLECTION.GROUP_FEED}${groupID}`,
      fetchPage: (before, limit) => fetchGroupFeedPage(groupID, before, limit),
    }),
    [groupID],
  );
  // Not before the feed that's stored on the device is in: Onyx would put that
  // over an answer that beat it.
  const [, storedFeed] = useOnyx(source.key);
  const isEnabled = isFeedEnabled && !!group;
  const isReady = isEnabled && storedFeed.status === 'loaded';

  // By its ids, since every minute brings a new group with the same people.
  const friendKey = getFriendsInGroup(group, userID, friends, blocked).join(
    ',',
  );
  const friendIDs = useMemo(
    () => (!isReady || friendKey === '' ? NO_FRIENDS : friendKey.split(',')),
    [isReady, friendKey],
  );
  const friendPages = useFriendFeedPages(friendIDs, source);

  const shownSessionKey = areSessionsEnabled
    ? Object.keys(group?.sessions ?? {})
        .sort()
        .join(',')
    : '';
  const {items: friendItems} = friendPages;
  const items = useMemo(() => {
    const shownSessionIDs = new Set(shownSessionKey.split(','));
    return mergeSessionFeed(NO_OWN_SESSIONS, {
      items: friendItems.filter(
        ({sessionId}) => !shownSessionIDs.has(sessionId),
      ),
      hasMore: false,
      floor: undefined,
    });
  }, [friendItems, shownSessionKey]);

  // How long the list is wanted, as on Home: a page can bring nothing new to
  // see, so pages are read until the list is that long. It starts at one, which
  // fills an empty feed.
  const [wantedCount, setWantedCount] = useState(1);
  const {
    isLoading,
    hasFailed,
    loadMore: loadNext,
    refresh: refreshPages,
  } = friendPages;
  // Until it's known who the friends are, there may be some.
  const hasMore = !isReady || friendPages.hasMore;
  const isShort = isReady && hasMore && items.length < wantedCount;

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

  const refresh = useCallback(() => {
    setWantedCount(1);
    return refreshPages();
  }, [refreshPages]);

  useReadOnVisit({
    read: () => {
      refresh();
    },
    readKey: `${groupID}:${friendKey}`,
    isEnabled: isReady && friendKey !== '',
    minInterval: CONST.SESSION_FEED_REFRESH_INTERVAL,
  });

  return {
    isEnabled,
    items: isEnabled ? items : [],
    hasMore,
    isLoadingMore: isShort && (isLoading || !hasFailed),
    hasFailed: isShort && !isLoading && hasFailed,
    loadMore,
    refresh,
  };
}

export default useGroupFeed;
export type {GroupFeedState};
