import type {DrinkingSessionId} from '@src/types/onyx';

/**
 * Params for what is done to a link through the caller's own session in it:
 * its code (`POST /v1/joined-sessions/code`, which makes the link on first
 * use), a new code (`.../code/reset`), and leaving (`.../leave`).
 */
type OwnJoinedSessionParams = {
  /** The caller's own session. */
  sessionId: DrinkingSessionId;
};

export default OwnJoinedSessionParams;
