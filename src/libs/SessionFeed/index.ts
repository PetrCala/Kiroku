import CONST from '@src/CONST';
import type {
  DrinkingSession,
  DrinkingSessionId,
  DrinkingSessionList,
  FeedItemId,
  FeedSession,
  SessionFeedData,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type {SessionPhoto} from '@src/types/onyx/DrinkingSession';
import type {SessionEntry} from '@src/types/onyx/SessionEntries';

/** One card of the feed: the user's own session or a friend's. */
type SessionFeedItem = {
  ownerID: UserID;
  sessionId: DrinkingSessionId;
  session: DrinkingSession;

  /** Whether it's the signed-in user's own */
  isOwn: boolean;
};

/** One of the feed's two sources, as far as it has been loaded. */
type FeedSource<TFloor> = {
  /** The loaded sessions, newest first */
  items: SessionFeedItem[];

  /** Whether the source has older sessions that aren't loaded */
  hasMore: boolean;

  /**
   * How far down the source is complete. Only means something while `hasMore`;
   * `undefined` then says that nothing is known to be complete.
   */
  floor: TFloor | undefined;
};

/** The user's own sessions, complete from now down to a `start_time`. */
type OwnSource = FeedSource<number>;

/** Friends' sessions, complete from now down to the oldest loaded one. */
type FriendsSource = FeedSource<SessionFeedItem>;

/** What the floating "new" button says. */
type NewFeedItems = {
  /** How many of the newest friends' sessions haven't been on screen yet */
  count: number;

  /** Whether all of a full first page is new, so there may be more below it */
  isWholePage: boolean;

  /** Whose they are, the newest first, each friend once */
  ownerIDs: UserID[];
};

const NO_NEW_ITEMS: NewFeedItems = {count: 0, isWholePage: false, ownerIDs: []};

/** The key the server files a friend's session under. */
function getFeedItemId(
  ownerID: UserID,
  sessionId: DrinkingSessionId,
): FeedItemId {
  return `${ownerID}_${sessionId}`;
}

/**
 * The feed's order, the server's too: newest first by start, ties by session
 * id and then owner. Sessions entered afterwards carry only a date, so equal
 * starts are common.
 */
function compareFeedItems(a: SessionFeedItem, b: SessionFeedItem): number {
  return (
    b.session.start_time - a.session.start_time ||
    compareDescending(a.sessionId, b.sessionId) ||
    compareDescending(a.ownerID, b.ownerID)
  );
}

function compareDescending(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  return a < b ? 1 : -1;
}

/** A user's own session map as feed items, newest first. */
function getOwnFeedItems(
  sessions: DrinkingSessionList | null | undefined,
  userID: UserID,
): SessionFeedItem[] {
  return Object.entries(sessions ?? {})
    .filter(([, session]) => Number.isFinite(session?.start_time))
    .map(([sessionId, session]) => ({
      ownerID: userID,
      sessionId,
      session,
      isOwn: true,
    }))
    .sort(compareFeedItems);
}

// Onyx hands out a new object when an item changes, so identity is a safe key,
// and a card whose session is the same object doesn't draw again.
const sessionCache = new WeakMap<FeedSession, DrinkingSession>();

/**
 * A friend's session in the shape the rest of the app reads. The server leaves
 * out who logged a drink or added a photo and from where, because no friend
 * needs it; in a session of their own that's its owner.
 */
function toDrinkingSession(
  session: FeedSession,
  ownerID: UserID,
): DrinkingSession {
  const cached = sessionCache.get(session);
  if (cached) {
    return cached;
  }
  const {entries, photos, ...rest} = session;
  const converted: DrinkingSession = {...rest};
  if (entries) {
    converted.entries = Object.fromEntries(
      Object.entries(entries).map(([id, entry]): [string, SessionEntry] => [
        id,
        {
          ...entry,
          source: CONST.SESSION.ENTRY_SOURCE.PHONE,
          author_uid: ownerID,
          target_uid: ownerID,
          created_at: entry.ts,
        },
      ]),
    );
  }
  if (photos) {
    converted.photos = Object.fromEntries(
      Object.entries(photos).map(([id, photo]): [string, SessionPhoto] => [
        id,
        {...photo, added_by: ownerID},
      ]),
    );
  }
  sessionCache.set(session, converted);
  return converted;
}

/**
 * Friends' sessions as feed items, newest first. The server already decided who
 * the user may see; `friendIDs` only takes out somebody unfriended or blocked
 * since the last read, without waiting for the next one.
 */
function getFriendFeedItems(
  feed: SessionFeedData | null | undefined,
  friendIDs: UserID[],
): SessionFeedItem[] {
  const friends = new Set(friendIDs);
  return Object.values(feed?.items ?? {})
    .filter(
      item =>
        friends.has(item?.owner_uid) &&
        Number.isFinite(item.session?.start_time),
    )
    .map(item => ({
      ownerID: item.owner_uid,
      sessionId: item.session_id,
      session: toDrinkingSession(item.session, item.owner_uid),
      isOwn: false,
    }))
    .sort(compareFeedItems);
}

/**
 * Whether one of the user's own sessions may stand in the list yet, or at all.
 *
 * While friends have older sessions to load, only as far down as those reach.
 * On a list of friends (`isBoundByFriends`) the user's own never go on alone:
 * the oldest one there is a friend's. That bound only moves down as pages come
 * in, so nothing that's on screen moves for them.
 */
function isOwnItemInReach(
  item: SessionFeedItem,
  friends: FriendsSource,
  isBoundByFriends: boolean,
): boolean {
  if (!isBoundByFriends) {
    return (
      !friends.hasMore ||
      (friends.floor !== undefined &&
        compareFeedItems(item, friends.floor) <= 0)
    );
  }
  const oldest = friends.items.at(-1);
  if (!oldest) {
    return false;
  }
  if (
    item.session.start_time > oldest.session.start_time ||
    // The same moment: the two may be one shared session.
    (item.session.start_time === oldest.session.start_time &&
      item.sessionId >= oldest.sessionId)
  ) {
    return true;
  }
  // A shared session that the user joined before the friend did is still the
  // friend's too, and the user's card is the one that stands for both.
  return (
    !friends.hasMore &&
    friends.items.some(({sessionId}) => sessionId === item.sessionId)
  );
}

/**
 * The feed: both sources in one list, newest first (docs/session-feed.md, 4.2).
 *
 * - Pages are sorted in, never appended: a later page may hold newer sessions
 *   of a friend whose first read failed.
 * - While a source has more, the other one is shown only as far down as it
 *   reaches. Otherwise an old session would sit where a newer one is still
 *   going to push in above it.
 * - One session id is one shared session and gets one card, the user's own if
 *   they were there.
 * - The user's running session waits: the live card above the feed is it.
 *
 * @param isBoundByFriends - whether the user's own sessions only stand between
 *   their friends', as on a group's page (docs/groups.md, 4.3)
 */
function mergeSessionFeed(
  own: OwnSource,
  friends: FriendsSource,
  isBoundByFriends = false,
): SessionFeedItem[] {
  const ownItems = own.items.filter(item =>
    isOwnItemInReach(item, friends, isBoundByFriends),
  );
  const {floor: ownFloor} = own;
  const ownIds = new Set(own.items.map(item => item.sessionId));
  const friendIds = new Set<DrinkingSessionId>();
  const friendItems = friends.items.filter(item => {
    if (
      ownIds.has(item.sessionId) ||
      friendIds.has(item.sessionId) ||
      (own.hasMore &&
        (ownFloor === undefined || item.session.start_time < ownFloor))
    ) {
      return false;
    }
    friendIds.add(item.sessionId);
    return true;
  });
  return [
    ...ownItems.filter(item => !item.session.ongoing),
    ...friendItems,
  ].sort(compareFeedItems);
}

/**
 * Which source to read next: the one that holds the other back, so a scroll to
 * the end always ends in something new to show. `undefined` at the very end.
 *
 * With `isBoundByFriends` the end is a friend's oldest session. The user's own
 * are read down to that one and no further, and not at all without one.
 */
function getNextFeedSource(
  own: OwnSource,
  friends: FriendsSource,
  isBoundByFriends = false,
): 'own' | 'friends' | undefined {
  if (own.hasMore && friends.hasMore) {
    if (friends.floor === undefined) {
      return 'friends';
    }
    return own.floor === undefined ||
      own.floor > friends.floor.session.start_time
      ? 'own'
      : 'friends';
  }
  if (friends.hasMore) {
    return 'friends';
  }
  if (own.hasMore && isBoundByFriends) {
    const oldest = friends.items.at(-1);
    return oldest &&
      (own.floor === undefined || own.floor > oldest.session.start_time)
      ? 'own'
      : undefined;
  }
  return own.hasMore ? 'own' : undefined;
}

/**
 * How many friends' sessions are new: the ones on the first page that have
 * never been on the user's screen. Not by their start, because a session
 * entered afterwards arrives today with last week's date.
 *
 * @param friendItems - friends' sessions, newest first
 * @param seen - what had been seen when the user arrived, `undefined` when
 *   nothing was ever recorded. Nothing is new then: after a fresh install all of
 *   it would be.
 */
function getNewFeedItems(
  friendItems: SessionFeedItem[],
  seen: Record<FeedItemId, number> | undefined,
): NewFeedItems {
  if (!seen) {
    return NO_NEW_ITEMS;
  }
  const firstPage = friendItems.slice(0, CONST.SESSION_FEED_PAGE_SIZE);
  const newItems = firstPage.filter(
    item => seen[getFeedItemId(item.ownerID, item.sessionId)] === undefined,
  );
  return {
    count: newItems.length,
    isWholePage: newItems.length === CONST.SESSION_FEED_PAGE_SIZE,
    ownerIDs: [...new Set(newItems.map(item => item.ownerID))],
  };
}

export {
  getFeedItemId,
  getFriendFeedItems,
  getNewFeedItems,
  getNextFeedSource,
  getOwnFeedItems,
  mergeSessionFeed,
};
export type {FriendsSource, NewFeedItems, OwnSource, SessionFeedItem};
