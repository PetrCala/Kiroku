import type {DrinkingSessionId} from '@src/types/onyx';
import type OwnSessionChoice from './OwnSessionChoice';

/**
 * Params for `POST /v1/shared-sessions/:sessionId/invite/respond`: accept or
 * decline the caller's pending invite. Accepting is a join, with the same
 * guardrails and the same 428 as `JoinSharedSessionParams`.
 */
type RespondSharedSessionInviteParams = {
  /** The session the caller was invited to. */
  sessionId: DrinkingSessionId;

  /** Accept (join) or decline (drop the invite). */
  accept: boolean;

  /** See `JoinSharedSessionParams.confirmFriendship`. Accepting only. */
  confirmFriendship?: boolean;

  /** What happens to the caller's own live session. Accepting only. */
  ownSession?: OwnSessionChoice;

  /** See `JoinSharedSessionParams.leaveSessionId`. Accepting only. */
  leaveSessionId?: DrinkingSessionId;
};

export default RespondSharedSessionInviteParams;
