/** What opened the Friends tab. */
type FriendsOpenSource = 'tab' | 'notification' | 'deeplink';

/**
 * The points of one open the screen reports. Each one is stamped with the time
 * since `start`; a mark that never comes leaves its metric out of the trace.
 */
type FriendsOpenMark =
  /** Placeholders on screen (none when the saved list paints at once). */
  | 'skeleton_committed'
  /** The first real rows on screen, saved or fresh. */
  | 'rows_committed'
  /** A batch read starts. Their count is `batch_reads`. */
  | 'request_start'
  /**
   * A batch read settles. Ignored when no read of this open is still waiting,
   * so a read left over from the previous open can't skew this one.
   */
  | 'request_end'
  /**
   * The first screenful of avatars reported loaded. Ends the open, on the next
   * tick so the same commit's other effects are stamped first. Counts only
   * after `rows_committed`: avatars have nothing to be measured from before.
   */
  | 'avatars_loaded';

/** What let the list out of its loading state. */
type FriendsOpenReleasedBy =
  | 'saved_list'
  | 'fetch'
  | 'timeout'
  | 'offline'
  | 'none';

/** First open of the tab in this app run, or a later one. */
type FriendsOpenKind = 'first_in_run' | 'repeat';

/** Whether the open had a saved friends list to paint. */
type FriendsOpenSavedList = 'none' | 'yes';

/**
 * What a screen may tell the open about itself. `open`, `saved_list` and
 * `released_by` become trace attributes. `friends` (rows in the list) and
 * `saved_list_age_min` (age of the saved list, in minutes) become metrics. The
 * module has no other way to learn them, so they ride along here. Nothing
 * sends `saved_list_age_min` yet: the cache does not record when a status was
 * saved.
 *
 * `open` is optional because the module decides it itself: the first `start` of
 * a JS run is `first_in_run`, every later one `repeat`.
 */
type FriendsOpenDetails = {
  open?: FriendsOpenKind;
  saved_list?: FriendsOpenSavedList;
  released_by?: FriendsOpenReleasedBy;
  friends?: number;
  saved_list_age_min?: number;
};

type FriendsOpenMetrics = {
  /**
   * Begin an open, from the tap (or the arrival) to the screen being usable.
   * Ignored while an open is already running, so a tap and the focus it causes
   * start one open, not two.
   */
  start: (source: FriendsOpenSource) => void;
  /** Stamp a point of the running open. Ignored when none is running. */
  mark: (name: FriendsOpenMark) => void;
  /**
   * Add what the screen knows about the running open. A later call wins,
   * except for `released_by`: the first release is the answer, so the first
   * value stays.
   */
  setAttributes: (details: FriendsOpenDetails) => void;
  /**
   * Record the running open as one `friends_open` Firebase Performance trace.
   * Once per open: the open also ends by itself on `avatars_loaded` and after a
   * cap, so a trace goes out for every open that showed placeholders or rows.
   * One that showed neither is dropped. A web no-op. Never throws.
   */
  end: () => void;
};

export type {
  FriendsOpenSource,
  FriendsOpenMark,
  FriendsOpenReleasedBy,
  FriendsOpenKind,
  FriendsOpenSavedList,
  FriendsOpenDetails,
};
export default FriendsOpenMetrics;
