import HttpsError from '@libs/Errors/HttpsError';
import CONST from '@src/CONST';

/**
 * How a live server call about a session failed: joining, inviting, leaving, or
 * putting one on a crew's page.
 */
type SessionErrorKind =
  /** 404: a dead code, a session that ended, no pending invite, not a member. */
  | 'not_found'
  /** 403: the neutral refusal (a block either way, removed, not allowed). */
  | 'unable'
  /** 409: full, closed or ended, the move refused (photos), an id clash. */
  | 'conflict'
  /**
   * 409 `leave_current_required`: the caller is in another live shared session.
   * Nothing was written. `SharedSession.getCurrentSharedSessionId` says which
   * one; ask, then call again with it as `leaveSessionId`.
   */
  | 'leave_current_required'
  /**
   * 409 `leave_joined_required`: the caller's session is joined with other
   * people's (`JoinedSession`), so it can't become a shared one until they
   * leave those.
   */
  | 'leave_joined_required'
  /** 460: the caller may not do this, or not any more (a stale admin). */
  | 'permission'
  /** 422: well formed, but not possible as the session stands now. */
  | 'unprocessable'
  /** 428: joining makes the caller friends with the host; confirm first. */
  | 'needs_friendship'
  /** 429: too many tries. */
  | 'rate_limited'
  /** No answer at all: no connection, or the request never got through. */
  | 'offline'
  /** Anything else (a server error, an answer without what was expected). */
  | 'unknown';

/** Messages of a fetch that never got an answer, on web and on native. */
const NETWORK_FAILURE_MESSAGES: readonly string[] = [
  CONST.ERROR.FAILED_TO_FETCH,
  CONST.ERROR.NETWORK_REQUEST_FAILED,
  CONST.ERROR.IOS_NETWORK_CONNECTION_LOST,
  CONST.ERROR.IOS_LOAD_FAILED,
  CONST.ERROR.FIREFOX_DOCUMENT_LOAD_ABORTED,
  CONST.ERROR.SAFARI_DOCUMENT_LOAD_ABORTED,
];

/** Whether a request was refused for the other shared session the caller is in. */
function isLeaveCurrentRequired(error: HttpsError): boolean {
  return (
    error.data?.code ===
    CONST.SHARED_SESSION.OP_ERROR_CODE.LEAVE_CURRENT_REQUIRED
  );
}

/**
 * Map a failed request to what the screen shows. The HTTP status says most of
 * it: one 404 for every dead code, a neutral 403 for a refusal, 409 for a
 * session that is full, over or clashing, 428 when joining needs the friendship
 * confirmed, 429 when rate limited, 460 when the caller may not do it and 422
 * when the session no longer takes it. The body's `code` sets apart the 409s
 * the user can answer: they are in another live shared session, or their
 * session is joined with other people's.
 *
 * A request that got no status at all never reached the server, so it reads as
 * offline, like the queue treats it.
 */
function getSessionErrorKind(error: unknown): SessionErrorKind {
  if (error instanceof HttpsError) {
    const status = Number(error.status);
    if (!Number.isFinite(status) || status <= 0) {
      return 'offline';
    }
    switch (status) {
      case CONST.HTTP_STATUS.NOT_FOUND:
        return 'not_found';
      case CONST.HTTP_STATUS.FORBIDDEN:
        return 'unable';
      case CONST.HTTP_STATUS.CONFLICT:
        if (
          error.data?.code ===
          CONST.JOINED_SESSION.ERROR_CODE.LEAVE_JOINED_REQUIRED
        ) {
          return 'leave_joined_required';
        }
        return isLeaveCurrentRequired(error)
          ? 'leave_current_required'
          : 'conflict';
      case CONST.HTTP_STATUS.PRECONDITION_REQUIRED:
        return 'needs_friendship';
      case CONST.HTTP_STATUS.TOO_MANY_REQUESTS:
        return 'rate_limited';
      case CONST.HTTP_STATUS.PERMISSION_DENIED:
        return 'permission';
      case CONST.HTTP_STATUS.UNPROCESSABLE:
        return 'unprocessable';
      default:
        return 'unknown';
    }
  }
  if (
    error instanceof Error &&
    NETWORK_FAILURE_MESSAGES.includes(error.message)
  ) {
    return 'offline';
  }
  return 'unknown';
}

export {getSessionErrorKind, isLeaveCurrentRequired};
export type {SessionErrorKind};
