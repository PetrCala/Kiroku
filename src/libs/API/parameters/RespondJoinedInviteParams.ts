import type {JoinedSessionId} from '@src/types/onyx';
import type {JoiningSessionParams} from './JoinJoinedSessionParams';

/**
 * Params for `POST /v1/joined-sessions/:joinedId/invite/respond`: accept or
 * decline the caller's pending invite. Accepting is a join, and works after
 * everybody's session is over too.
 */
type RespondJoinedInviteParams = JoiningSessionParams & {
  /** The link the caller was invited to. */
  joinedId: JoinedSessionId;

  /** Accept (join) or decline (drop the invite). */
  accept: boolean;
};

export default RespondJoinedInviteParams;
