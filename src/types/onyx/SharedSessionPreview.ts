import type {Timestamp, UserID} from './OnyxCommon';
import type {SelectedTimezone} from './UserData';
import type {SessionMemberProfile} from './DrinkingSession';

/**
 * The live session behind a join code, as the public
 * `GET /v1/shared-sessions/join/:code` preview returns it. Only what the
 * session shares with anyone holding the code: never the session id, the
 * members or a single drink. Held by the Join screen, never stored in Onyx.
 */
type SharedSessionPreview = {
  /**
   * The name the admin typed. Absent when there is none: build the default
   * from `start_time` and `timezone`, like any unnamed session.
   */
  name?: string;

  /** When the session started (ms) */
  start_time: Timestamp;

  /** The session's timezone, for the default name and "live for" copy */
  timezone?: SelectedTimezone;

  /** How many members are active in the session right now */
  member_count: number;

  /** The session's admin */
  host: {
    /** The host's user ID */
    userID: UserID;

    /** The host's display name and avatar */
    profile: SessionMemberProfile;
  };
};

export default SharedSessionPreview;
