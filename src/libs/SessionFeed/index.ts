import CONST from '@src/CONST';
import type {
  DrinkingSession,
  DrinkingSessionId,
  DrinkingSessionList,
  FeedItemId,
  FeedSession,
  JoinedSessionId,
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

  /**
   * The link between it and the sessions of the people they were out with.
   * Only in a feed that shows those together, and there may be nobody else's
   * to see.
   */
  joinedID?: JoinedSessionId;
};

/** Sessions had together, which the feed shows as one entry. */
type JoinedFeedItem = {
  /** The link between them */
  joinedID: JoinedSessionId;

  /**
   * At least two of them: the user's own first, then in the order they
   * started. Never by units.
   */
  parts: SessionFeedItem[];
};

/** What the feed shows as one: a session, or several had together. */
type FeedEntry = SessionFeedItem | JoinedFeedItem;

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

/** Friends' sessions, complete from now down to `getFriendsFloor`. */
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

/**
 * One person's session map as feed items, newest first.
 *
 * @param isOwn - whether they're the signed-in user
 * @param areJoinedShown - whether the items say which sessions were had together
 */
function getUserFeedItems(
  sessions: DrinkingSessionList | null | undefined,
  userID: UserID,
  isOwn: boolean,
  areJoinedShown = false,
): SessionFeedItem[] {
  return Object.entries(sessions ?? {})
    .filter(([, session]) => Number.isFinite(session?.start_time))
    .map(([sessionId, session]) => ({
      ownerID: userID,
      sessionId,
      session,
      isOwn,
      ...(areJoinedShown && session.joined_id && {joinedID: session.joined_id}),
    }))
    .sort(compareFeedItems);
}

/**
 * The signed-in user's own session map as feed items, newest first.
 *
 * @param areJoinedShown - whether the items say which sessions were had together
 */
function getOwnFeedItems(
  sessions: DrinkingSessionList | null | undefined,
  userID: UserID,
  areJoinedShown = false,
): SessionFeedItem[] {
  return getUserFeedItems(sessions, userID, true, areJoinedShown);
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
 *
 * @param areJoinedShown - whether the items say which sessions were had together
 */
function getFriendFeedItems(
  feed: SessionFeedData | null | undefined,
  friendIDs: UserID[],
  areJoinedShown = false,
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
      ...(areJoinedShown && item.joined_id && {joinedID: item.joined_id}),
    }))
    .sort(compareFeedItems);
}

/** Items by what the feed shows as one, each group in the order given. */
function groupByEntry(items: SessionFeedItem[]): SessionFeedItem[][] {
  const groups: SessionFeedItem[][] = [];
  const joined = new Map<JoinedSessionId, SessionFeedItem[]>();
  items.forEach(item => {
    const group = item.joinedID ? joined.get(item.joinedID) : undefined;
    if (group) {
      group.push(item);
      return;
    }
    const newGroup = [item];
    groups.push(newGroup);
    if (item.joinedID) {
      joined.set(item.joinedID, newGroup);
    }
  });
  return groups;
}

/**
 * How far down friends' loaded sessions are complete: the oldest entry of
 * theirs, by its latest started part. A page brings the other parts of an entry
 * along however old they are, and says nothing about what else is down there
 * (docs/joined-sessions.md, 6.3).
 *
 * @param items - friends' sessions, newest first
 */
function getFriendsFloor(
  items: SessionFeedItem[],
): SessionFeedItem | undefined {
  return groupByEntry(items).at(-1)?.at(0);
}

/** The order inside a joint entry: the user's own first, then by start. */
function compareParts(a: SessionFeedItem, b: SessionFeedItem): number {
  return (
    Number(b.isOwn) - Number(a.isOwn) ||
    a.session.start_time - b.session.start_time ||
    -compareDescending(a.ownerID, b.ownerID)
  );
}

/** One group of `groupByEntry` as the feed shows it. */
function toFeedEntry(parts: SessionFeedItem[]): FeedEntry {
  const [first] = parts;
  return parts.length > 1 && first.joinedID
    ? {joinedID: first.joinedID, parts: [...parts].sort(compareParts)}
    : first;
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
 * - Sessions had together are one entry, which stands where the latest started
 *   of them would. That one alone says whether it can be shown yet: older ones
 *   that load later join it without moving it. With one of them to see it's
 *   that person's ordinary card.
 */
function mergeFeedEntries(own: OwnSource, friends: FriendsSource): FeedEntry[] {
  const {floor: friendsFloor} = friends;
  const {floor: ownFloor} = own;
  const isShown = (item: SessionFeedItem) =>
    item.isOwn
      ? !friends.hasMore ||
        (friendsFloor !== undefined &&
          compareFeedItems(item, friendsFloor) <= 0)
      : !own.hasMore ||
        (ownFloor !== undefined && item.session.start_time >= ownFloor);

  const ownIds = new Set(own.items.map(item => item.sessionId));
  const friendIds = new Set<DrinkingSessionId>();
  const friendItems = friends.items.filter(item => {
    if (ownIds.has(item.sessionId) || friendIds.has(item.sessionId)) {
      return false;
    }
    friendIds.add(item.sessionId);
    return true;
  });
  return groupByEntry(
    [...own.items.filter(item => !item.session.ongoing), ...friendItems].sort(
      compareFeedItems,
    ),
  )
    .filter(([latest]) => isShown(latest))
    .map(toFeedEntry);
}

/**
 * The sessions of one link, for the page behind a joint entry, in the order of
 * the card.
 *
 * @param own - the user's own, if it's in there
 * @param friendItems - friends' sessions, of any link or none
 */
function getJoinedParts(
  joinedID: JoinedSessionId,
  own: SessionFeedItem | undefined,
  friendItems: SessionFeedItem[],
): SessionFeedItem[] {
  return [
    ...(own ? [{...own, joinedID}] : []),
    ...friendItems.filter(item => item.joinedID === joinedID),
  ].sort(compareParts);
}

/** Whether an entry is several sessions that were had together. */
function isJoinedFeedItem(entry: FeedEntry): entry is JoinedFeedItem {
  return 'parts' in entry;
}

/** The sessions an entry is made of. */
function getFeedEntryItems(entry: FeedEntry): SessionFeedItem[] {
  return isJoinedFeedItem(entry) ? entry.parts : [entry];
}

/**
 * What an entry is known by in a list. A linked session goes by its link even
 * while it's the only one of them to see, so its place in the list is the same
 * one when the others load.
 */
function getFeedEntryKey(entry: FeedEntry): string {
  return isJoinedFeedItem(entry) || entry.joinedID
    ? `joined_${entry.joinedID}`
    : getFeedItemId(entry.ownerID, entry.sessionId);
}

/** The feed as single sessions, for whatever doesn't show any together. */
function mergeSessionFeed(
  own: OwnSource,
  friends: FriendsSource,
): SessionFeedItem[] {
  return mergeFeedEntries(own, friends).flatMap(getFeedEntryItems);
}

/**
 * Which source to read next: the one that holds the other back, so a scroll to
 * the end always ends in something new to show. `undefined` at the very end.
 */
function getNextFeedSource(
  own: OwnSource,
  friends: FriendsSource,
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
  return own.hasMore ? 'own' : undefined;
}

/**
 * How many friends' sessions are new: the ones on the first page that have
 * never been on the user's screen. Not by their start, because a session
 * entered afterwards arrives today with last week's date.
 *
 * Sessions had together count once, and are new while the latest started of them
 * is. An older one that comes to them afterwards makes nothing new.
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
  const latestItems = groupByEntry(firstPage).map(([latest]) => latest);
  const newItems = latestItems.filter(
    item => seen[getFeedItemId(item.ownerID, item.sessionId)] === undefined,
  );
  return {
    count: newItems.length,
    isWholePage:
      firstPage.length === CONST.SESSION_FEED_PAGE_SIZE &&
      newItems.length === latestItems.length,
    ownerIDs: [...new Set(newItems.map(item => item.ownerID))],
  };
}

export {
  compareFeedItems,
  getFeedEntryItems,
  getFeedEntryKey,
  getFeedItemId,
  getFriendFeedItems,
  getFriendsFloor,
  getJoinedParts,
  getNewFeedItems,
  getNextFeedSource,
  getOwnFeedItems,
  getUserFeedItems,
  isJoinedFeedItem,
  mergeFeedEntries,
  mergeSessionFeed,
};
export type {
  FeedEntry,
  FriendsSource,
  JoinedFeedItem,
  NewFeedItems,
  OwnSource,
  SessionFeedItem,
};
