import type {ValueOf} from 'type-fest';
import type CONST from '@src/CONST';
import type {
  DrinkingSessionId,
  DrinkingSessionType,
  SessionMemberProfile,
  SessionOpenedFrom,
} from './DrinkingSession';
import type {Timestamp, UserID} from './OnyxCommon';
import type {FeedItem, FeedItemId} from './SessionFeed';
import type {SelectedTimezone} from './UserData';

/** The id of the link between sessions, given out by the server */
type JoinedSessionId = string;

/** How someone's session got into the link */
type JoinedVia = ValueOf<typeof CONST.JOINED_SESSION.JOINED_VIA>;

/** Someone whose session is in the link */
type ActiveJoinedMember = {
  /** Their session is in the link */
  status: typeof CONST.JOINED_SESSION.MEMBER_STATUS.ACTIVE;

  /** Their own session */
  session_id: DrinkingSessionId;

  /** When it got into the link (ms) */
  joined_at: Timestamp;

  /** How it got there */
  joined_via?: JoinedVia;

  /** When they ended it (ms). Absent while it's going on. */
  ended_at?: Timestamp;
};

/** Someone who was asked to join and hasn't answered */
type InvitedJoinedMember = {
  /** They were asked to join */
  status: typeof CONST.JOINED_SESSION.MEMBER_STATUS.INVITED;

  /** Who asked them. Nobody else can take the invite back. */
  invited_by: UserID;

  /** When they were asked (ms) */
  invited_at: Timestamp;
};

/** Someone in the link. A person who leaves isn't in it at all. */
type JoinedSessionMember = ActiveJoinedMember | InvitedJoinedMember;

/**
 * The link between the sessions of people who were out together, as its members
 * hold it. It says who is there and nothing about what anybody drank.
 */
type JoinedSession = {
  /** The link's own id */
  id: JoinedSessionId;

  /** Who is in it, or was asked */
  members: Record<UserID, JoinedSessionMember>;

  /** Their names and photos, friends of the reader or not */
  member_profiles?: Record<UserID, SessionMemberProfile>;

  /** The code to join with. `null` once nobody's session is live. */
  join_code?: string | null;
};

/**
 * An invitation to join sessions with someone, at
 * `userDataList[uid].joined_invites[joinedId]`. The times and the name are
 * those of the inviter's own session at that moment.
 */
type JoinedInvite = {
  /** The link the invite is for */
  joined_id: JoinedSessionId;

  /** Who sent it. Can resolve to no profile: show a generic inviter then. */
  invited_by: UserID;

  /** When it was sent (ms) */
  invited_at: Timestamp;

  /** The name the inviter gave their session, if they did */
  name?: string;

  /** When their session started (ms) */
  start_time: Timestamp;

  /** When it ended (ms) */
  end_time?: Timestamp;

  /** Their session's timezone */
  timezone?: SelectedTimezone;

  /** Whether it was still going on */
  ongoing?: boolean;
};

/**
 * Who is out behind a join code, as the public
 * `GET /v1/shared-sessions/join/:code?joined=1` returns it. Held by the join
 * screen, never stored in Onyx.
 */
type JoinedSessionPreview = {
  /** When the link was made (ms), not when any session in it began */
  start_time: Timestamp;

  /** How many people are in it now */
  member_count: number;

  /** Whoever made the code. The one longest in the link, if they've left. */
  person: {
    /** Their name and photo */
    profile: SessionMemberProfile;
  };
};

/** A session the server starts for the user as part of a join. */
type JoinedSessionStart = {
  /** The id the app made for it */
  sessionId: DrinkingSessionId;

  /** When it starts (ms) */
  start_time: Timestamp;

  /** When it ended (ms). Only for an evening that is over. */
  end_time?: Timestamp;

  /** Its timezone */
  timezone: SelectedTimezone;

  /**
   * `edit` for a session entered afterwards, which only an invite to an evening
   * that everybody has ended takes. Live otherwise.
   */
  type?: DrinkingSessionType;

  /** That a join made it, as on any session (`DrinkingSession.opened_from`) */
  opened_from?: SessionOpenedFrom;
};

/**
 * The sessions behind a link that the reader may see. For somebody in it, a push
 * brings every change to one of the others', the whole session each time, but for
 * its photos. One can come before the first read, and is all there is until then.
 */
type JoinedEntries = {
  /**
   * When all of them were like this, by the server's clock (ms): at the read, or
   * at the last push for as long as every push has got here. Missing before the
   * first read, which one person's part can come ahead of.
   */
  as_of?: Timestamp;

  /**
   * Each of them as the feed carries it. The reader's own is among them once
   * they were read, and is never pushed.
   */
  items?: Record<FeedItemId, FeedItem>;

  /** Members whose session the reader can't see. Only sent to a member. */
  others?: Record<UserID, SessionMemberProfile>;
};

export default JoinedSession;
export type {
  ActiveJoinedMember,
  InvitedJoinedMember,
  JoinedEntries,
  JoinedInvite,
  JoinedSessionId,
  JoinedSessionMember,
  JoinedSessionPreview,
  JoinedSessionStart,
  JoinedVia,
};
