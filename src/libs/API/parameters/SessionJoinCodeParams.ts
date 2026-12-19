import type {DrinkingSessionId} from '@src/types/onyx';

/**
 * Params for fetching a session's join code
 * (`POST /v1/shared-sessions/:sessionId/join-code`) and for resetting it
 * (`.../join-code/reset`, admin only).
 */
type SessionJoinCodeParams = {
  /** The live session whose code to fetch or reset. */
  sessionId: DrinkingSessionId;
};

export default SessionJoinCodeParams;
