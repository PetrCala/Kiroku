import type {DrinkingSessionId} from './DrinkingSession';
import type {UserID} from './OnyxCommon';
import type {SessionEntryId} from './SessionEntries';

/**
 * Drinks the user removed from a live shared session, while the removal can
 * still be undone: a whole round, or their own drink in one
 */
type HeldDrinkRemoval = {
  /** The round, or the one drink. The offer to undo has the same id. */
  id: string;

  /** Who removed them. The removal is never sent under another account. */
  userID: UserID;

  /** The session the drinks are in */
  sessionId: DrinkingSessionId;

  /** The drinks to remove */
  entryIds: SessionEntryId[];

  /**
   * Which run of the app is holding it. One that belongs to an earlier run was
   * left behind when the app closed, and is sent without another offer.
   */
  runID: string;
};

export default HeldDrinkRemoval;
