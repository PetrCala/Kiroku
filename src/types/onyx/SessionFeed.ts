import type DrinkingSession from './DrinkingSession';
import type {
  DrinkingSessionId,
  SessionPhotoId,
  SignedSessionPhoto,
} from './DrinkingSession';
import type {JoinedSessionId} from './JoinedSession';
import type {Timestamp, UserID} from './OnyxCommon';
import type {SessionEntry, SessionEntryId} from './SessionEntries';

/** A feed item's key: `${ownerUid}_${sessionId}` */
type FeedItemId = string;

/** The part of an entry the feed carries: what was drunk and when. */
type FeedSessionEntry = Pick<
  SessionEntry,
  'ts' | 'key' | 'count' | 'volume_ml' | 'abv'
>;

/**
 * A photo as the feed carries it, with a signed url so a page of cards needs no
 * request each, and another for its card-size file when it has one. The urls
 * expire; the record doesn't.
 */
type FeedSessionPhoto = Omit<SignedSessionPhoto, 'added_by'>;

/**
 * A friend's session as `GET /v1/feed` returns it. The server picks the fields,
 * and the note isn't one of them.
 */
type FeedSession = Pick<
  DrinkingSession,
  | 'schema_version'
  | 'name'
  | 'caption'
  | 'start_time'
  | 'end_time'
  | 'timezone'
  | 'type'
  | 'ongoing'
  | 'blackout'
  | 'drinks'
> & {
  /** The drinks of a v2 session. Deleted ones were dropped by the server. */
  entries?: Record<SessionEntryId, FeedSessionEntry>;

  /** The session's photos, each with a signed url */
  photos?: Record<SessionPhotoId, FeedSessionPhoto>;
};

/** One friend's session in the feed. */
type FeedItem = {
  /** Whose session it is */
  owner_uid: UserID;

  /** The session's id, unique per owner */
  session_id: DrinkingSessionId;

  /** The session itself */
  session: FeedSession;

  /** Reserved for shared sessions: other friends in the same one */
  with_uids?: UserID[];

  /**
   * The link between this session and others the viewer may see. The server
   * sends it only when there are at least two of them, the viewer's own
   * included.
   */
  joined_id?: JoinedSessionId;
};

/** Friends' sessions on this device. The user's own are never in here. */
type SessionFeedData = {
  /** Every loaded item. A map, so it has no order of its own */
  items?: Record<FeedItemId, FeedItem>;
};

/** The pagination sidecar of `GET /v1/feed`. */
type FeedPage = {
  /** `before` for the next page, opaque to the app. `null` at the end. */
  nextCursor: string | null;
};

/**
 * The friends' sessions each signed-in user of this device has had on screen,
 * and when, which is what makes the rest of them new. Kept on the device only.
 */
type SessionFeedSeen = Record<UserID, Record<FeedItemId, Timestamp>>;

export default SessionFeedData;
export type {
  FeedItem,
  FeedItemId,
  FeedPage,
  FeedSession,
  FeedSessionEntry,
  FeedSessionPhoto,
  SessionFeedSeen,
};
