import type {JoinedSessionId} from '@src/types/onyx';

/**
 * Params for `GET /v1/joined-sessions/:joinedId`, the link as one of its
 * members, and for `GET /v1/joined-sessions/:joinedId/entries`, the sessions in
 * it that the caller may see.
 */
type JoinedSessionParams = {
  /** The link to read. */
  joinedId: JoinedSessionId;
};

export default JoinedSessionParams;
