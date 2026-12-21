import type {UserID} from './OnyxCommon';

/**
 * What this device vouches for about one user's session history: that it
 * rebuilt it from the server itself, when, as of which server update, and how
 * far back. One user at a time, so a history left behind by someone else who
 * used the device never counts.
 *
 * It is the last thing written and the first withdrawn. A rebuild replaces it
 * with an empty one before the sessions are replaced and fills it in only once
 * they are stored, so a record with every field in place always has its data
 * behind it. Every field is optional because a record that is only part way
 * there vouches for nothing. See `SessionHistory`.
 */
type SessionsHistoryBaseline = {
  /**
   * Names the rebuild the record belongs to. Only that rebuild fills it in,
   * and a claim made on one record is not carried over to the next.
   */
  rebuild?: string;

  /** Whose history it is */
  userID?: UserID;

  /** When the rebuild was decided, on the device clock (ms) */
  at?: number;

  /**
   * The server update (`lastUpdateID`) the history is known to be current as
   * of: the one the rebuild's snapshot was taken at, moved forward by each
   * later snapshot that found the data of every update in between stored here.
   */
  updateID?: number;

  /**
   * Where the window of the rebuild's snapshot started (its `sessionsFrom`).
   * The older sessions are kept only under a snapshot with that same window,
   * so none of them ever comes from an app-open answer.
   */
  windowFrom?: number;

  /**
   * The `start_time` down to which the history is known to be stored. Follows
   * `SESSIONS_LOADED_FROM` down, one step behind: it is lowered only after the
   * sessions that justify it are in storage.
   */
  floor?: number;

  /**
   * Something that may not match the server was written over the history (a
   * read an update overtook, an update applied out of order, the rollback of
   * a refused write). Stays until the next rebuild.
   */
  suspect?: boolean;
};

export default SessionsHistoryBaseline;
