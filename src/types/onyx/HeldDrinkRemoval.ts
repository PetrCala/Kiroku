import type {DrinkingSessionId} from './DrinkingSession';
import type {UserID} from './OnyxCommon';
import type {SessionEntryId} from './SessionEntries';

/**
 * Drinks the user removed from a live shared session, while the removal can
 * still be undone: a whole round, or their own drink in one. Or the one drink
 * of a round from their own session, when that is joined with others'.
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
   * Set for a round's drink in the user's own session (`actions/JoinedRounds`):
   * whether it's removed from there alone, or taken back from everybody.
   */
  joinedRemoval?: 'own' | 'round';

  /**
   * When they removed it (ms), with `joinedRemoval`: a removal whose drink never
   * turns up again is given up on in the end.
   */
  removedAt?: number;

  /**
   * Which run of the app is holding it. One that belongs to an earlier run was
   * left behind when the app closed, and is sent without another offer.
   */
  runID: string;
};

export default HeldDrinkRemoval;
