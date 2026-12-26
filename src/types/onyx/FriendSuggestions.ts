import type {Timestamp, UserID} from './OnyxCommon';

/** Somebody the user may know, and why. */
type FriendSuggestion = {
  /** Their place in the row. 0 is the best guess */
  rank: number;

  /** How many friends the two share, at least one */
  mutual_friend_count: number;

  /** Up to three of those friends, the strongest link first */
  mutual_friend_ids: UserID[];

  /**
   * The user has asked them from the row, which keeps them in it. Only on this
   * device, and only until the next answer.
   */
  is_asked?: boolean;
};

/** The server's last answer to who the user may know. */
type FriendSuggestions = {
  /** The suggested people. A map, so its order is in their `rank` */
  items?: Record<UserID, FriendSuggestion>;

  /** When the server put the answer together (ms) */
  fetched_at?: Timestamp;

  /** The user has hidden the row until then (ms). There are no items meanwhile */
  snoozed_until?: Timestamp;

  /** The user has switched suggestions off. There are no items meanwhile */
  is_off?: boolean;
};

/** How often the row was on screen with nobody touching it. */
type FriendSuggestionsPacing = {
  /** The days since the last use on which it was on screen, each counted once */
  untouched_days?: number;

  /** The last day that was counted or on which the row was used, `yyyy-MM-dd` */
  last_day?: string;
};

export default FriendSuggestions;
export type {FriendSuggestion, FriendSuggestionsPacing};
