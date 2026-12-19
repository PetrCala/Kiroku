import * as API from '@libs/API';
import type {
  JoinSharedSessionParams,
  RespondSharedSessionInviteParams,
} from '@libs/API/parameters';
import {READ_COMMANDS, SIDE_EFFECT_REQUEST_COMMANDS} from '@libs/API/types';
import HttpsError from '@libs/Errors/HttpsError';
import Log from '@libs/Log';
import {isSharedSessionsEnabled} from '@libs/SharedSessionUtils';
import CONST from '@src/CONST';
import type {
  DrinkingSessionId,
  SessionInviteOutcome,
  SharedSessionPreview,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

/**
 * Shared sessions (Sessions v2 W6a, RFC §7), backed by kiroku-api
 * `/v1/shared-sessions/*`. Everything here ships behind `SHARED_SESSIONS` (see
 * `isSharedSessionsEnabled` and `useSharedSessionsEnabled`); the screens that
 * call these are only reachable with it on.
 *
 * Like `FriendInvite`, these are live server calls whose outcome the screen
 * waits on, so they use `makeRequestWithSideEffects` rather than the persisted
 * write queue: a join or an invite replayed minutes later from the queue would
 * be confusing, and the preview has to work before sign-in. The screens gate
 * them on connectivity. Each answer's `onyxData` (the whole session, the
 * member's slice, the `userDataList` patch) is merged into Onyx by the API
 * layer; what is returned here is only the sidecar the screen needs.
 *
 * Drinks are not written here: a shared session takes the ordinary session ops
 * (`POST /v1/sessions/ops`), and the server fans each op out to every member.
 */

/** How a shared-session call failed, as far as the UI cares. */
type SharedSessionErrorKind =
  /** 404: a dead code, a session that ended, no pending invite, not a member. */
  | 'not_found'
  /** 403: the neutral refusal (a block either way, removed, not allowed). */
  | 'unable'
  /** 409: full, closed or ended, the move refused (photos), an id clash. */
  | 'conflict'
  /** 428: joining makes the caller friends with the host; confirm first. */
  | 'needs_friendship'
  /** 429: too many tries. */
  | 'rate_limited'
  /** No answer at all: no connection, or the request never got through. */
  | 'offline'
  /** Anything else (a server error, an answer without what was expected). */
  | 'unknown';

/** What a join, and the acceptance of an invite, may carry beyond the code. */
type JoinSharedSessionOptions = Omit<JoinSharedSessionParams, 'code'>;

/** What accepting or declining an invite may carry beyond the session id. */
type RespondToSessionInviteOptions = Omit<
  RespondSharedSessionInviteParams,
  'sessionId'
>;

/** Messages of a fetch that never got an answer, on web and on native. */
const NETWORK_FAILURE_MESSAGES: readonly string[] = [
  CONST.ERROR.FAILED_TO_FETCH,
  CONST.ERROR.NETWORK_REQUEST_FAILED,
  CONST.ERROR.IOS_NETWORK_CONNECTION_LOST,
  CONST.ERROR.IOS_LOAD_FAILED,
  CONST.ERROR.FIREFOX_DOCUMENT_LOAD_ABORTED,
  CONST.ERROR.SAFARI_DOCUMENT_LOAD_ABORTED,
];

/**
 * Map a failed shared-session request to what the screen shows. Only the HTTP
 * status survives a failed request (the client drops error bodies), which is
 * what the server's contract encodes: one 404 for every dead code, a neutral
 * 403 for a refusal, 409 for a session that is full, over or clashing, 428 when
 * joining needs the friendship confirmed, 429 when rate limited.
 *
 * A request that got no status at all never reached the server, so it reads as
 * offline, like the queue treats it.
 */
function getSharedSessionErrorKind(error: unknown): SharedSessionErrorKind {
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
        return 'conflict';
      case CONST.HTTP_STATUS.PRECONDITION_REQUIRED:
        return 'needs_friendship';
      case CONST.HTTP_STATUS.TOO_MANY_REQUESTS:
        return 'rate_limited';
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

/**
 * Who hosts the live session behind a join code, and how long it has been
 * going. Works signed out. Rejects with an `HttpsError` (one 404 for every
 * unusable code) that the caller maps with `getSharedSessionErrorKind`.
 */
async function getSharedSessionPreview(
  code: string,
): Promise<SharedSessionPreview> {
  // eslint-disable-next-line rulesdir/no-api-side-effects-method
  const response = await API.makeRequestWithSideEffects(
    SIDE_EFFECT_REQUEST_COMMANDS.GET_SHARED_SESSION_PREVIEW,
    {code},
  );
  if (!response?.sessionPreview) {
    throw new Error('Session preview missing from the response');
  }
  return response.sessionPreview;
}

/**
 * Join the live session behind `code`. Resolves with the session's id, which
 * the joiner never held; the whole session and the joiner's own slice are
 * already in Onyx by then. Rejects with an `HttpsError`: map it with
 * `getSharedSessionErrorKind`. A `needs_friendship` rejection (428) wrote
 * nothing: show the confirmation, then call again with `confirmFriendship`.
 */
async function joinSharedSession(
  code: string,
  options: JoinSharedSessionOptions = {},
): Promise<DrinkingSessionId> {
  // eslint-disable-next-line rulesdir/no-api-side-effects-method
  const response = await API.makeRequestWithSideEffects(
    SIDE_EFFECT_REQUEST_COMMANDS.JOIN_SHARED_SESSION,
    {code, ...options},
  );
  if (!response?.sessionId) {
    throw new Error('Session id missing from the join response');
  }
  return response.sessionId;
}

/**
 * Read the whole shared session into `sharedSessions_<sessionId>`, for a
 * member whose device missed it (a push, a reconnect, a cold start on the live
 * screen). From then on the per-user update stream keeps it current. A 404
 * (not a member) is logged and swallowed like any read.
 *
 * Does nothing while shared sessions are off, so a stray call from an old
 * deep link or a stale caller never reaches a route the server may not serve.
 */
function openSharedSession(sessionId: DrinkingSessionId): void {
  if (!isSharedSessionsEnabled()) {
    Log.info('[SharedSession] Not reading, shared sessions are off', false, {
      sessionId,
    });
    return;
  }
  API.read(READ_COMMANDS.OPEN_SHARED_SESSION, {sessionId});
}

/**
 * The session's join code, created on first use. For a session that is still
 * solo this is the moment it is shared: the server promotes it first, so a
 * live schema 2 session works, an ended one is a 409 and one the caller may
 * not invite to is a 403. Resolves with the code.
 */
async function fetchSessionJoinCode(
  sessionId: DrinkingSessionId,
): Promise<string> {
  // eslint-disable-next-line rulesdir/no-api-side-effects-method
  const response = await API.makeRequestWithSideEffects(
    SIDE_EFFECT_REQUEST_COMMANDS.GET_SESSION_JOIN_CODE,
    {sessionId},
  );
  if (!response?.joinCode) {
    throw new Error('Join code missing from the response');
  }
  return response.joinCode;
}

/**
 * Replace the session's join code, admin only. The old link, QR code and typed
 * code stop working at once. Resolves with the new code.
 */
async function resetSessionJoinCode(
  sessionId: DrinkingSessionId,
): Promise<string> {
  // eslint-disable-next-line rulesdir/no-api-side-effects-method
  const response = await API.makeRequestWithSideEffects(
    SIDE_EFFECT_REQUEST_COMMANDS.RESET_SESSION_JOIN_CODE,
    {sessionId},
  );
  if (!response?.joinCode) {
    throw new Error('Join code missing from the response');
  }
  return response.joinCode;
}

/**
 * Invite friends to a live session, one to `CONST.SHARED_SESSION.MAX_MEMBERS`
 * of them per call. Shares a session that is still solo, like fetching its
 * code. Resolves with what happened to each person: `unable` is one word for
 * every reason that is not the caller's to know (not a friend, a block, banned).
 * A full or closed session refuses the whole call with a 409.
 */
async function inviteFriendsToSession(
  sessionId: DrinkingSessionId,
  userIds: UserID[],
): Promise<Record<UserID, SessionInviteOutcome>> {
  // eslint-disable-next-line rulesdir/no-api-side-effects-method
  const response = await API.makeRequestWithSideEffects(
    SIDE_EFFECT_REQUEST_COMMANDS.INVITE_TO_SHARED_SESSION,
    {sessionId, userIds: [...new Set(userIds)]},
  );
  return response?.invites ?? {};
}

/**
 * Answer the caller's pending invite. Accepting is a join: it carries the same
 * guardrails and the same 428 (nothing written until `confirmFriendship`), and
 * the whole session and the caller's slice are in Onyx when it resolves.
 * Declining drops the invite. Without a pending invite the answer is a 404.
 * Resolves with the session's id.
 */
async function respondToSessionInvite(
  sessionId: DrinkingSessionId,
  options: RespondToSessionInviteOptions,
): Promise<DrinkingSessionId> {
  // eslint-disable-next-line rulesdir/no-api-side-effects-method
  const response = await API.makeRequestWithSideEffects(
    SIDE_EFFECT_REQUEST_COMMANDS.RESPOND_SHARED_SESSION_INVITE,
    {sessionId, ...options},
  );
  return response?.sessionId ?? sessionId;
}

export {
  fetchSessionJoinCode,
  getSharedSessionErrorKind,
  getSharedSessionPreview,
  inviteFriendsToSession,
  joinSharedSession,
  openSharedSession,
  resetSessionJoinCode,
  respondToSessionInvite,
};
export type {
  JoinSharedSessionOptions,
  RespondToSessionInviteOptions,
  SharedSessionErrorKind,
};
