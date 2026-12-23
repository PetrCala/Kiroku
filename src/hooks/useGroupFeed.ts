import {useMemo} from 'react';
import {useOnyx} from 'react-native-onyx';
import {useFirebase} from '@context/global/FirebaseContext';
import {getFriendsInGroup} from '@libs/GroupUtils';
import type {SessionFeedItem} from '@libs/SessionFeed';
import {isSessionPrivate} from '@libs/SessionVisibility';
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
import useMergedFeed from './useMergedFeed';
import type {MergedFeed} from './useMergedFeed';
import useOwnSessionPages from './useOwnSessionPages';
import useReadOnVisit from './useReadOnVisit';
import useStoredGroup from './useStoredGroup';

type GroupFeedState = MergedFeed & {
  /** Whether the group's page has a feed at all: it needs `SESSION_FEED` too */
  isEnabled: boolean;
};

const NO_FRIENDS: UserID[] = [];

/**
 * The sessions on a group's page, with the paging of Home's feed: those of the
 * members who are the user's friends right now, and between them the user's own
 * that aren't private (docs/groups.md, 4.3). It ends with a friend's oldest one,
 * and is empty until a friend has one. A session the page shows as on isn't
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
  const friendIDs = useMemo(() => {
    if (!isReady) {
      return undefined;
    }
    return friendKey === '' ? NO_FRIENDS : friendKey.split(',');
  }, [isReady, friendKey]);
  const shownSessionKey = areSessionsEnabled
    ? Object.keys(group?.sessions ?? {})
        .sort()
        .join(',')
    : '';
  const isListed = useMemo(() => {
    const shownSessionIDs = new Set(shownSessionKey.split(','));
    return (item: SessionFeedItem) =>
      !shownSessionIDs.has(item.sessionId) &&
      !(item.isOwn && isSessionPrivate(item.session));
  }, [shownSessionKey]);

  const ownPages = useOwnSessionPages(userID ?? '');
  const friendPages = useFriendFeedPages(friendIDs ?? NO_FRIENDS, source);
  const feed = useMergedFeed({
    ownPages,
    friendPages,
    friendIDs,
    isEnabled: isReady,
    isListed,
    isBoundByFriends: true,
  });

  useReadOnVisit({
    read: () => {
      feed.refresh();
    },
    readKey: `${groupID}:${friendKey}`,
    isEnabled: isReady && friendKey !== '',
    minInterval: CONST.SESSION_FEED_REFRESH_INTERVAL,
  });

  return {...feed, items: isEnabled ? feed.items : [], isEnabled};
}

export default useGroupFeed;
export type {GroupFeedState};
