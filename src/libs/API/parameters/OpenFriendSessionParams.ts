import type {DrinkingSessionId} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

/**
 * Params for one session of a friend, or of the caller
 * (`GET /v1/users/:uid/sessions/:sessionId`), for their session page.
 */
type OpenFriendSessionParams = {
  /** Whose session it is. */
  userID: UserID;

  /** The session to read. */
  sessionId: DrinkingSessionId;
};

export default OpenFriendSessionParams;
