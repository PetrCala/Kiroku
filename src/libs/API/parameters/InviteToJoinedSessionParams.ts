import type {DrinkingSessionId} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

/**
 * Params for `POST /v1/joined-sessions/invite`: ask friends to link their
 * sessions with the caller's. Makes the link if there's none. Unlike a code it
 * works for a session that is over as well.
 */
type InviteToJoinedSessionParams = {
  /** The caller's own session. */
  sessionId: DrinkingSessionId;

  /** The friends to invite, at most `CONST.SHARED_SESSION.MAX_MEMBERS`. */
  userIds: UserID[];
};

export default InviteToJoinedSessionParams;
