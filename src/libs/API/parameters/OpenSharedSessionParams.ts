import type {DrinkingSessionId} from '@src/types/onyx';

/**
 * Params for `GET /v1/shared-sessions/:sessionId`: the whole shared session, for
 * one of its active members. Anyone else gets a 404.
 */
type OpenSharedSessionParams = {
  /** The shared session to read. */
  sessionId: DrinkingSessionId;
};

export default OpenSharedSessionParams;
