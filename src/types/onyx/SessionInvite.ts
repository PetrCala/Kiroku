import type {ValueOf} from 'type-fest';
import type CONST from '@src/CONST';
import type {Timestamp, UserID} from './OnyxCommon';

/**
 * What the server did for one person named in an invite call. `unable` is one
 * word for every other reason (not a friend, a block either way with any
 * member, removed, banned), so a block never shows.
 */
type SessionInviteOutcome = ValueOf<typeof CONST.SHARED_SESSION.INVITE_OUTCOME>;

/**
 * An invitation to a shared session that the signed-in user has not answered
 * yet, at `userDataList[uid].session_invites[sessionId]`. It arrives with the
 * user node on app open and live afterwards, and goes away when the invite is
 * accepted, declined, or the session ends.
 */
type SessionInvite = {
  /** The session the invite is for */
  session_id: string;

  /**
   * Who sent the invite. Can be `deleted_account`, or resolve to no profile:
   * show a generic inviter then.
   */
  invited_by: UserID;

  /** When the invite was sent (ms) */
  invited_at: Timestamp;

  /** The session's typed name when the invite was sent. Absent when it has none. */
  name?: string;

  /**
   * The session's host, when the server says so. Not sent yet: neither this
   * record nor the 428 answer names the host (a gap in kiroku-api#213), so the
   * accept screen names the host when this is present and uses generic copy
   * ("you'll become friends with the host") when it is not.
   */
  host_uid?: UserID;
};

export default SessionInvite;
export type {SessionInviteOutcome};
