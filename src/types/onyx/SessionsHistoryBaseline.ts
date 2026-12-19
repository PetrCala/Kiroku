import type {UserID} from './OnyxCommon';

/**
 * The last time this device rebuilt a user's session history from the server:
 * a full sessions snapshot applied as a clean replace, with the older sessions
 * read behind it. One user at a time, so a history left behind by someone else
 * who used the device never counts. See `SessionWindow`.
 */
type SessionsHistoryBaseline = {
  /** Whose history it is */
  userID: UserID;

  /** When the snapshot was applied, on the device clock (ms) */
  at: number;

  /**
   * The server update (`lastUpdateID`) the history is known to be current as
   * of: the one that snapshot was taken at, moved forward by each later
   * snapshot that found the data of every update in between stored here.
   */
  updateID: number;
};

export default SessionsHistoryBaseline;
