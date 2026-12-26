import type {JoinedSessionId} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

/**
 * Params for `POST /v1/joined-sessions/:joinedId/invite/cancel`: take back an
 * invite the caller sent.
 */
type CancelJoinedInviteParams = {
  /** The link the invite is for. */
  joinedId: JoinedSessionId;

  /** Who was invited. */
  userId: UserID;
};

export default CancelJoinedInviteParams;
