import type {DrinkingSessionId} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

/**
 * Params for `POST /v1/shared-sessions/:sessionId/invite`: invite friends to a
 * live session. Shares a session that is still solo.
 */
type InviteToSharedSessionParams = {
  /** The live session to invite to. */
  sessionId: DrinkingSessionId;

  /** The friends to invite, at most `CONST.SHARED_SESSION.MAX_MEMBERS`. */
  userIds: UserID[];

  /**
   * See `JoinSharedSessionParams.leaveSessionId`. Needed only when the call
   * shares a solo session.
   */
  leaveSessionId?: DrinkingSessionId;
};

export default InviteToSharedSessionParams;
