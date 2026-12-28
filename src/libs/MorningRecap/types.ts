import type {SessionEntryWithId} from '@libs/SessionEntries';
import type {
  DrinkingSession,
  DrinkingSessionId,
  DrinkingSessionList,
  RecapDrink,
  RecapQuestion,
} from '@src/types/onyx';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';
import type {SelectedTimezone} from '@src/types/onyx/UserData';

/** What time it is, as the rules need it. `getRecapNow` reads it. */
type RecapNow = {
  /** Server time (ms), which is what drinks are stamped with */
  time: Timestamp;

  /** Where the device is now, for "06:00 has passed" */
  deviceTimezone: SelectedTimezone;
};

/** The two copies of the user's sessions this device has. */
type RecapSessions = {
  /** The user's own stored sessions (`CACHED_DRINKING_SESSIONS[userID]`) */
  stored: DrinkingSessionList | undefined;

  /** The live session (`ONGOING_SESSION_DATA`) */
  live: DrinkingSession | undefined;
};

/**
 * One session with every drink either copy knows (`getRecapNight`). A session
 * from anywhere else fits too, as long as it has its id.
 */
type RecapNight = DrinkingSession & {id: DrinkingSessionId};

/** Drinks logged close together: one mark on the line, one step of the replay. */
type RecapGroup = {
  /** Its first drink (ms), the time it's shown at */
  from: Timestamp;

  /** Its last drink (ms) */
  to: Timestamp;

  /** Its entries, by time */
  entries: SessionEntryWithId[];

  /** How many drinks they stand for */
  drinkCount: number;
};

/** A whole hour on the line of the night. */
type RecapHour = {
  ts: Timestamp;

  /** Whether the line names it. A long one names every second hour. */
  isNamed: boolean;
};

/** What the recap shows and asks about one night. */
type RecapPlan = {
  sessionId: DrinkingSessionId;

  /** The session's timezone. Every time of the night is read in it. */
  timezone: SelectedTimezone;

  /** When the session started (ms). It can't end before. */
  startTime: Timestamp;

  /** The last logged drink (ms) */
  lastDrinkTime: Timestamp;

  /** The logged drinks, by time. There is always at least one. */
  groups: RecapGroup[];

  /** How many drinks were logged */
  drinkCount: number;

  /** What to ask, in the order of the night. The last one is always `after`. */
  questions: RecapQuestion[];

  /** The time from one added drink to the next (ms) */
  pace: number;

  /** The line of the night, from its first whole hour to its last */
  line: {from: Timestamp; to: Timestamp; hours: RecapHour[]};
};

/** An added drink with its rough time. */
type PlacedRecapDrink = RecapDrink & {ts: Timestamp};

/** When the session is going to end. */
type RecapEnd = {
  ts: Timestamp;

  /** Whether an added drink is the last one, so it's said as "about" */
  isAbout: boolean;
};

/**
 * Whether one more drink fits:
 * - `ok`: it does.
 * - `full`: the session would pass `CONST.MAX_ALLOWED_UNITS`.
 * - `no-units`: the user counts this drink type as 0 units, which the app
 *   can't log.
 */
type RecapDrinkCheck = 'ok' | 'full' | 'no-units';

/** What became of a save, or of leaving with the cross (`finishRecap`). */
type RecapResult =
  /** The drinks are in the session, and it ended at `end` */
  | {status: 'ended'; end: RecapEnd}
  /** The drinks are in the session, and it's still running */
  | {status: 'left'}
  /**
   * It's no longer running: ended, closed or deleted elsewhere. This recap
   * hasn't ended it. As a rule nothing was written, but the drinks can be in it
   * when that happened right during the save. `canOpen` is whether there's still
   * a session to open.
   */
  | {status: 'not-running'; canOpen: boolean}
  /**
   * The session hasn't ended, and the draft is as it was.
   * - `full`, `no-units`: the app wouldn't take one of the drinks.
   * - `unconfirmed`: the server didn't answer, so the session may have ended on
   *   another device, and this phone doesn't know.
   * - `unavailable`: it can't write at all right now.
   */
  | {
      status: 'refused';
      reason: Exclude<RecapDrinkCheck, 'ok'> | 'unconfirmed' | 'unavailable';
    };

export type {
  PlacedRecapDrink,
  RecapDrinkCheck,
  RecapEnd,
  RecapGroup,
  RecapHour,
  RecapNight,
  RecapNow,
  RecapPlan,
  RecapResult,
  RecapSessions,
};
