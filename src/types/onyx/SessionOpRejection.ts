import type {ValueOf} from 'type-fest';
import type CONST from '@src/CONST';
import type {DrinkingSessionId} from './DrinkingSession';
import type {Timestamp, UserID} from './OnyxCommon';
import type {SessionEntry} from './SessionEntries';

/** A session op's id, which is also its idempotency key */
type SessionOpId = string;

/** Why the server refused an op, when it says so in a `code` */
type SessionOpErrorCode = ValueOf<typeof CONST.SHARED_SESSION.OP_ERROR_CODE>;

/** The times a drink may have in a session that has ended (ms, inclusive) */
type SessionLateWindow = {
  /** The session's start */
  start: Timestamp;

  /** 12 hours after the session was closed */
  end: Timestamp;
};

/** What is known of a drink the session no longer took */
type LateDrink = Pick<
  SessionEntry,
  'ts' | 'key' | 'count' | 'source' | 'volume_ml' | 'abv'
>;

/**
 * A session op the server refused. The change is already rolled back on this
 * device; this is what is left to tell the user, once.
 */
type SessionOpRejection = {
  /** The session the op was for */
  sessionId: DrinkingSessionId;

  /** What the op would have done */
  type: ValueOf<typeof CONST.SESSION_OP.TYPE>;

  /** The refusal's HTTP status */
  status: 409 | 422 | 460;

  /** The refusal's reason. Absent when the server gave none. */
  code?: SessionOpErrorCode;

  /** The server's own words, for the logs. Never shown. */
  message: string;

  /** Who has the drink, with `already_claimed` */
  claimed_by?: UserID;

  /** The times the session still takes, with `outside_window` */
  window?: SessionLateWindow;

  /** What the op carried */
  payload?: Record<string, unknown>;

  /**
   * The user's own drinks in an add refused with `outside_window`, by entry id,
   * as this device had them then. This is the only copy left, so the record
   * stays until the user has decided about them (RFC §6).
   */
  late_drinks?: Record<string, LateDrink>;

  /** Whether the user was told of the late drinks, which stay on record */
  is_told?: boolean;

  /** When the refusal arrived (ms, on the server's clock) */
  at: Timestamp;
};

/** The refusals the user hasn't seen yet, by op id */
type SessionOpRejectionList = Record<SessionOpId, SessionOpRejection>;

export default SessionOpRejection;
export type {
  LateDrink,
  SessionLateWindow,
  SessionOpErrorCode,
  SessionOpId,
  SessionOpRejectionList,
};
