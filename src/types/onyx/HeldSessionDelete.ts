import type {DrinkingSessionId} from './DrinkingSession';
import type {UserID} from './OnyxCommon';

/** A session the user deleted, while the delete can still be undone */
type HeldSessionDelete = {
  /** Whose session it is. The delete is never sent under another account. */
  userID: UserID;

  /** The deleted session */
  sessionId: DrinkingSessionId;

  /** What the session was called, for the line that offers the undo */
  sessionName: string;

  /**
   * Which run of the app is holding it. One that belongs to an earlier run was
   * left behind when the app closed, and is sent without another offer.
   */
  runID: string;
};

export default HeldSessionDelete;
