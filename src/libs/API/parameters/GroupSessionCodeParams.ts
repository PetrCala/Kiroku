import type {DrinkingSessionId, GroupID} from '@src/types/onyx';

/** Params for `GET /v1/groups/:id/sessions/:sessionId/code`. */
type GroupSessionCodeParams = {
  /** The group. Goes into the path. */
  groupID: GroupID;

  /** The session shown on its page. Goes into the path. */
  sessionID: DrinkingSessionId;
};

export default GroupSessionCodeParams;
