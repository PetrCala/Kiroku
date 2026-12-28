import type {DrinkKey} from './Drinks';
import type {DrinkingSessionId} from './DrinkingSession';
import type {Timestamp} from './OnyxCommon';
import type {SessionEntryId} from './SessionEntries';

/**
 * A stretch of last night the recap asks about: between two logged drinks far
 * apart, or after the last one. No two stretches of a night have the same
 * `from`, so that tells them apart.
 */
type RecapQuestion =
  | {
      /** Between two logged drinks */
      type: 'gap';

      /** The logged drink before the stretch (ms) */
      from: Timestamp;

      /** The logged drink after it (ms) */
      to: Timestamp;
    }
  | {
      /** After the last logged drink */
      type: 'after';

      /** The last logged drink (ms) */
      from: Timestamp;
    };

/** A drink the user remembered in the recap. One tap is one drink. */
type RecapDrink = {
  /** The id its entry gets in the session, kept from the first tap on */
  id: SessionEntryId;

  /** The drink type */
  key: DrinkKey;

  /** Volume in millilitres; falls back to `CONST.DRINK_DEFAULTS` */
  volume_ml?: number;

  /** Strength as a fraction (0..1); falls back to `CONST.DRINK_DEFAULTS` */
  abv?: number;

  /**
   * The stretch it was added in. It has no time of its own: rough times shift
   * with every tap (`placeAdded`).
   */
  question: RecapQuestion;
};

/**
 * A morning recap in progress (docs/morning-recap.md). Never sent: the drinks
 * reach the session only when the user saves or leaves (`finishRecap`).
 */
type RecapDraft = {
  /** The session the recap is about */
  sessionId: DrinkingSessionId;

  /** The drinks added so far, in the order they were tapped */
  added: RecapDrink[];

  /**
   * Ids of drinks that were added and taken back. One of them may be in the
   * session already, if the app was closed halfway through a save.
   */
  takenBack: SessionEntryId[];

  /**
   * Where the user is: 0 is the first screen, then one step per question, and
   * the summary after the last one
   */
  step: number;
};

/**
 * When each session's recap was saved or left on this device (ms). It isn't
 * offered again.
 */
type RecapDoneList = Record<DrinkingSessionId, Timestamp>;

/** The night a recap has just ended, for the bar on Home */
type RecapEndedNight = {
  /** The session that was ended */
  sessionId: DrinkingSessionId;

  /** Its end (ms) */
  end_time: Timestamp;

  /** Whether the end is a rough one, said as "about" */
  isAbout: boolean;

  /** When it was saved (ms, on this device's clock) */
  saved_at: Timestamp;
};

export type {
  RecapDoneList,
  RecapDraft,
  RecapDrink,
  RecapEndedNight,
  RecapQuestion,
};
