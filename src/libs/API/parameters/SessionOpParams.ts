import type {ValueOf} from 'type-fest';
import type CONST from '@src/CONST';
import type {JoinedSessionId} from '@src/types/onyx/JoinedSession';
import type {
  SessionEntry,
  SessionEntryId,
  SessionEntryTarget,
} from '@src/types/onyx/SessionEntries';

/** A session op type (Sessions v2 RFC §5.1). */
type SessionOpType = ValueOf<typeof CONST.SESSION_OP.TYPE>;

/** Per-type op fields, for example `entryId` on the entry ops. */
type SessionOpPayload = Record<string, unknown>;

/**
 * What an `add_entry` op may carry beyond the entry fields. `target_uid` is for
 * shared sessions: whose drink it is, the caller (the default) or `'unclaimed'`
 * (a drink for someone who has not joined, W6b UI). On a solo session it is
 * left out, and the server stamps the owner.
 */
type AddEntryOpPayload = SessionOpPayload & {
  /** Whose drink it is. Absent means the caller. */
  target_uid?: SessionEntryTarget;
};

/**
 * What an `add_round` op carries: one drink for each person named, all under
 * one `round_id`. `entries` maps the id of each drink to whose it is, 1 to
 * `CONST.SHARED_SESSION.MAX_MEMBERS` of them.
 */
type AddRoundOpPayload = SessionOpPayload &
  Pick<
    SessionEntry,
    'ts' | 'key' | 'count' | 'source' | 'volume_ml' | 'abv'
  > & {
    /** Ties the round's drinks together. */
    round_id: string;

    /** Whose each drink is, by the drink's id. */
    entries: Record<SessionEntryId, SessionEntryTarget>;

    /**
     * The link the round was logged in, on a joined session. It goes to the
     * people in that one, even when the caller has joined others since, and
     * the caller's own drink is logged whatever became of it.
     */
    joined_id?: JoinedSessionId;
  };

/**
 * What a `remove_round` op carries: the caller's own drink of a round they
 * poured in a joined session. The server knows the others by it.
 */
type RemoveRoundOpPayload = SessionOpPayload & {
  /** The caller's own drink of the round. */
  entryId: SessionEntryId;
};

/** The session op envelope, sent to `POST /v1/sessions/ops`. */
type SessionOpParams = {
  /** Client-generated op id. Also the request's idempotency key. */
  opId: string;

  /** The session the op applies to. */
  sessionId: string;

  /** What the op does. */
  type: SessionOpType;

  /** Per-type fields. */
  payload: SessionOpPayload;

  /** The client's server-time-corrected clock when the op was made (ms). */
  client_ts: number;

  /**
   * Pins the request's idempotency key to `opId`; the server requires them to
   * match. Sent as the `Idempotency-Key` header, not in the body.
   */
  idempotencyKey: string;
};

export default SessionOpParams;
export type {
  AddEntryOpPayload,
  AddRoundOpPayload,
  RemoveRoundOpPayload,
  SessionOpPayload,
  SessionOpType,
};
