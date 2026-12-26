import {useMemo} from 'react';
import {useOnyx} from 'react-native-onyx';
import {useFirebase} from '@context/global/FirebaseContext';
import {filterBlockedUsers} from '@libs/BlockUtils';
import {
  getFriendFeedItems,
  getJoinedParts,
  getOwnFeedItems,
} from '@libs/SessionFeed';
import type {SessionFeedItem} from '@libs/SessionFeed';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSessionId,
  FeedItem,
  JoinedSessionId,
  SessionFeedData,
  SessionMemberProfile,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import useCurrentUserData from './useCurrentUserData';
import useJoinedSessionsEnabled from './useJoinedSessionsEnabled';

/** Somebody in the link whose session the user can't see. */
type JoinedStranger = {
  /** Their user ID */
  userID: UserID;

  /** Their name and photo */
  profile: SessionMemberProfile;
};

type JoinedEntriesState = {
  /**
   * The sessions to see, as the feed shows them and in its order: the user's
   * own first, then by start. A running one of theirs is there too.
   */
  parts: SessionFeedItem[];

  /** Who else was there. Nobody for somebody who wasn't in it. */
  others: JoinedStranger[];

  /** The user's own session in the link, which leaving takes. */
  ownSessionId: DrinkingSessionId | undefined;

  /**
   * Whether the parts were read on this device at least once. Until then
   * they're the ones the feed has.
   */
  hasLoaded: boolean;
};

const NOTHING: JoinedEntriesState = {
  parts: [],
  others: [],
  ownSessionId: undefined,
  hasLoaded: false,
};

/** The items as parts of this link, which on its own page nobody has to say. */
function withLink(
  items: Record<string, FeedItem>,
  joinedID: JoinedSessionId,
): SessionFeedData {
  return {
    items: Object.fromEntries(
      Object.entries(items).map(([id, item]) => [
        id,
        {...item, joined_id: joinedID},
      ]),
    ),
  };
}

/**
 * What the page behind a joint entry lists (docs/joined-sessions.md, 7), from
 * what this device holds. `JoinedSession.openJoinedEntries` reads the rest.
 *
 * Friends' sessions come from that read, and the user's own from where all of
 * theirs do, so an edit shows at once and a session that was just deleted is
 * gone, for as long as that can be undone as well. Only one that is older than
 * what the app has loaded is taken from the read.
 */
function useJoinedEntries(
  joinedID: JoinedSessionId | undefined,
): JoinedEntriesState {
  const isEnabled = useJoinedSessionsEnabled();
  const {auth} = useFirebase();
  const userID = auth?.currentUser?.uid;
  const {friends, blocked} = useCurrentUserData();
  const [read] = useOnyx(
    `${ONYXKEYS.COLLECTION.JOINED_ENTRIES}${joinedID ?? 'none'}`,
  );
  const [feed] = useOnyx(ONYXKEYS.SESSION_FEED);
  const [cachedByUser] = useOnyx(ONYXKEYS.CACHED_DRINKING_SESSIONS);
  const [loadedFromByUser] = useOnyx(ONYXKEYS.SESSIONS_LOADED_FROM);
  const [held] = useOnyx(ONYXKEYS.HELD_SESSION_DELETE);
  const heldSessionId = held?.sessionId;

  return useMemo(() => {
    if (!isEnabled || !joinedID || !userID) {
      return NOTHING;
    }
    const data = read ? withLink(read.items ?? {}, joinedID) : feed;
    const friendIDs = filterBlockedUsers(Object.keys(friends ?? {}), blocked);

    const ownItems = getOwnFeedItems(cachedByUser?.[userID], userID, true);
    const loadedFrom =
      loadedFromByUser?.[userID] ?? ownItems.at(-1)?.session.start_time;
    const [readOwn] = getFriendFeedItems(data, [userID], true);
    const isBelowLoaded =
      !!readOwn &&
      loadedFrom !== undefined &&
      readOwn.session.start_time < loadedFrom &&
      !ownItems.some(item => item.sessionId === readOwn.sessionId);
    const own =
      ownItems.find(item => item.joinedID === joinedID) ??
      (isBelowLoaded ? {...readOwn, isOwn: true} : undefined);
    const isHeld = !!own && own.sessionId === heldSessionId;

    return {
      parts: getJoinedParts(
        joinedID,
        isHeld ? undefined : own,
        getFriendFeedItems(data, friendIDs, true),
      ),
      others: Object.entries(read?.others ?? {}).map(([id, profile]) => ({
        userID: id,
        profile,
      })),
      ownSessionId: isHeld ? undefined : own?.sessionId,
      hasLoaded: !!read,
    };
  }, [
    isEnabled,
    joinedID,
    userID,
    read,
    feed,
    friends,
    blocked,
    cachedByUser,
    loadedFromByUser,
    heldSessionId,
  ]);
}

export default useJoinedEntries;
export type {JoinedEntriesState, JoinedStranger};
