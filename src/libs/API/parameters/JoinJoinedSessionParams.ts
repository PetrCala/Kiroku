import type {DrinkingSessionId, JoinedSessionStart} from '@src/types/onyx';

/**
 * Which session of the caller's goes into the link: one they have, or one the
 * server starts for them once it has checked everything else. Exactly one of
 * the two is named.
 */
type JoiningSessionParams = {
  /** A session the caller has. */
  sessionId?: DrinkingSessionId;

  /** The session to start. A refused join starts nothing. */
  start?: JoinedSessionStart;

  /**
   * The caller agreed to leave the link their session is in. Without it the
   * answer is a 409 `leave_joined_required` when somebody else is in that one,
   * and nothing is written.
   */
  leaveCurrent?: boolean;
};

/** Params for `POST /v1/joined-sessions/join`: join by code. */
type JoinJoinedSessionParams = JoiningSessionParams & {
  /** The join code, already normalized (`normalizeJoinCode`). */
  code: string;
};

export default JoinJoinedSessionParams;
export type {JoiningSessionParams};
