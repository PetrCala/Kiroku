import type {Timestamp, UserID} from '@src/types/onyx/OnyxCommon';
import type {PlusLabIdentity} from '@src/types/onyx/PlusLab';
import type {PlusRecordStatus} from '@src/types/onyx/PlusRecord';
import type {PlusStoreStatus} from '@src/types/onyx/PlusStoreState';
import asRecord from './asRecord';

/**
 * Who has Plus (docs/premium.md, 6). Pure, and tolerant of anything: what comes
 * in was sent by a server or stored by another version of the app.
 */

const DAY = 24 * 60 * 60 * 1000;

/**
 * How long somebody keeps Plus past the end we know of. For a renewal we
 * haven't heard about yet: a lost message must not lock out a person who paid.
 */
const LATE_RENEWAL_MS = 3 * DAY;

/** Two ends this close are the same subscription, heard of from two sides. */
const SAME_END_MS = DAY;

/** How a subscription stands, for the screens. */
type PlusStatus =
  /** Never had it, as far as we know. */
  | 'none'
  /** In the free days at the start. Only this phone's store tells. */
  | 'trial'
  | PlusRecordStatus;

type PlusState = {
  /**
   * Whether the app knows. Until it does, `hasPlus` is false and may be about
   * to change, so nothing may be sold on the strength of it.
   */
  isKnown: boolean;

  /** Whether they have Plus: the server or this phone's store says so. */
  hasPlus: boolean;

  /**
   * Whether the server's record says so, which the limits go by. When `hasPlus`
   * is true and this isn't, they've just paid and it's on its way.
   */
  hasServerPlus: boolean;

  /** How it stands. */
  status: PlusStatus;

  /** When it renews, or ended, or ends. Absent when it never ends. */
  endsAt?: Timestamp;

  /** A gift for good. */
  neverEnds: boolean;

  /** Whether the store will charge again. */
  willRenew: boolean;

  /**
   * Where it was bought, in RevenueCat's words (`APP_STORE`, `PLAY_STORE`,
   * `PROMOTIONAL`), or `KIROKU` for our own gift. For `openManagePlus`.
   */
  store?: string;

  /**
   * The store that may still charge for it, in the same words. There for as
   * long as the subscription isn't called over, whether or not it gives Plus
   * now. Absent when nobody pays: for a gift, and after the end.
   */
  paidIn?: string;
};

/** What the two sides have in common, once checked. */
type Entitlement = Omit<
  PlusState,
  'isKnown' | 'hasPlus' | 'hasServerPlus' | 'paidIn'
>;

type PlusStateInput = {
  /** `USER_PRIVATE_DATA.plus` */
  serverRecord: unknown;

  /** `PLUS_STORE_STATE` */
  storeState: unknown;

  /** Who a tester plays (`PLUS_LAB`). Wins over both */
  override?: PlusLabIdentity;

  now: Timestamp;

  /** The signed-in account */
  accountID: UserID | null | undefined;

  /** Whether the server has answered since the app was opened */
  isLoaded: boolean;
};

const RECORD_STATUSES: readonly PlusRecordStatus[] = [
  'active',
  'cancelled',
  'grace_period',
  'paused',
  'expired',
];

const STORE_STATUSES: readonly PlusStoreStatus[] = [
  'active',
  'trial',
  'cancelled',
  'grace_period',
];

/**
 * A subscription that stands like this can come back by itself, also once it
 * gives nothing any more: the store tries the card again, or the pause ends. A
 * cancelled one can't. Past its end it's over, and they can buy it again.
 */
const HELD_STATUSES: readonly PlusStatus[] = ['grace_period', 'paused'];

/** For a subscription that doesn't say where it was bought. */
const UNKNOWN_STORE = 'UNKNOWN_STORE';

const NO_ENTITLEMENT: Entitlement = {
  status: 'none',
  neverEnds: false,
  willRenew: false,
};

function readTime(value: unknown): Timestamp | undefined {
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : undefined;
}

function readText(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined;
}

/** Whether nobody pays for it: our own gift, or one made in RevenueCat. */
function isGift({store}: Pick<PlusState, 'store'>): boolean {
  return store === 'KIROKU' || store === 'PROMOTIONAL';
}

/** Whether something that isn't over yet still counts at `now`. */
function isRunning({neverEnds, endsAt}: Entitlement, now: Timestamp): boolean {
  return neverEnds || (endsAt !== undefined && now < endsAt + LATE_RENEWAL_MS);
}

/** The server's record, checked. `undefined` when there's nothing to go by. */
function readRecord(record: unknown): Entitlement | undefined {
  const {status, never_ends, expires_at, will_renew, store} = asRecord(record);
  if (typeof status !== 'string') {
    return undefined;
  }
  return {
    // A word this version doesn't know isn't "expired", and that's the only one
    // that takes anything away.
    status: RECORD_STATUSES.find(known => known === status) ?? 'active',
    endsAt: never_ends === true ? undefined : readTime(expires_at),
    neverEnds: never_ends === true,
    willRenew: will_renew === true,
    store: readText(store),
  };
}

/** What the store said, checked. `undefined` unless it's a yes for this account. */
function readStoreState(
  state: unknown,
  accountID: UserID | null | undefined,
): Entitlement | undefined {
  const {accountID: owner, isActive, status, ...rest} = asRecord(state);
  if (!accountID || owner !== accountID || isActive !== true) {
    return undefined;
  }
  return {
    status: STORE_STATUSES.find(known => known === status) ?? 'active',
    endsAt: rest.neverEnds === true ? undefined : readTime(rest.expiresAt),
    neverEnds: rest.neverEnds === true,
    willRenew: rest.willRenew === true,
    store: readText(rest.store),
  };
}

/**
 * Whether the server's record gives Plus: it isn't `expired`, and either never
 * ends or ended less than three days ago. A record that says neither gives
 * nothing. The same rule as in kiroku-api.
 */
function hasPlus(record: unknown, now: Timestamp): boolean {
  const entitlement = readRecord(record);
  return (
    !!entitlement &&
    entitlement.status !== 'expired' &&
    isRunning(entitlement, now)
  );
}

/** Which of two that both give Plus to show. */
function pickEntitlement(server: Entitlement, store: Entitlement): Entitlement {
  if (server.neverEnds) {
    return server;
  }
  if (store.neverEnds) {
    return store;
  }
  const lead = (store.endsAt ?? 0) - (server.endsAt ?? 0);
  // The same subscription: the phone hears first that it was cancelled or that
  // a payment failed.
  return lead >= -SAME_END_MS ? store : server;
}

/** Somebody made up, for the lab. */
function getLabState(
  identity: PlusLabIdentity,
  now: Timestamp,
): Omit<PlusState, 'isKnown'> {
  switch (identity) {
    case 'plus':
      return {
        hasPlus: true,
        hasServerPlus: true,
        status: 'active',
        endsAt: now + 30 * DAY,
        neverEnds: false,
        willRenew: true,
        store: 'APP_STORE',
        paidIn: 'APP_STORE',
      };
    case 'grace_period':
      return {
        hasPlus: true,
        hasServerPlus: true,
        status: 'grace_period',
        endsAt: now + 2 * DAY,
        neverEnds: false,
        willRenew: true,
        store: 'APP_STORE',
        paidIn: 'APP_STORE',
      };
    case 'expired':
      return {
        ...NO_ENTITLEMENT,
        hasPlus: false,
        hasServerPlus: false,
        status: 'expired',
        endsAt: now - 5 * DAY,
        store: 'APP_STORE',
      };
    case 'free':
    default:
      return {...NO_ENTITLEMENT, hasPlus: false, hasServerPlus: false};
  }
}

/**
 * Where somebody stands with Plus. They have it when either the server's record
 * or this phone's store says so: the store knows of a purchase a moment
 * earlier, and it never takes anything away.
 */
function getPlusState({
  serverRecord,
  storeState,
  override,
  now,
  accountID,
  isLoaded,
}: PlusStateInput): PlusState {
  if (override) {
    return {...getLabState(override, now), isKnown: true};
  }

  const record = readRecord(serverRecord);
  const store = readStoreState(storeState, accountID);
  const hasServerPlus = hasPlus(serverRecord, now);
  const hasStorePlus = !!store && isRunning(store, now);
  // Also under a gift, which is what the page then shows.
  const paid = [record, hasStorePlus ? store : undefined].find(
    one =>
      one &&
      !isGift(one) &&
      one.status !== 'expired' &&
      (one.status !== 'cancelled' || isRunning(one, now)),
  );
  const known = {
    // A yes needs no waiting for.
    isKnown: isLoaded || hasServerPlus || hasStorePlus,
    hasPlus: hasServerPlus || hasStorePlus,
    hasServerPlus,
    ...(paid && {paidIn: paid.store ?? UNKNOWN_STORE}),
  };

  if (record && hasServerPlus) {
    return {
      ...known,
      ...(store && hasStorePlus ? pickEntitlement(record, store) : record),
    };
  }
  if (store && hasStorePlus) {
    return {...known, ...store};
  }
  if (record) {
    const isHeld = HELD_STATUSES.includes(record.status) && !isGift(record);
    return {
      ...known,
      ...record,
      // It can still say something else when the news of its end got lost.
      status: isHeld ? record.status : 'expired',
      willRenew: false,
    };
  }
  return {...known, ...NO_ENTITLEMENT};
}

/**
 * Whether there's a subscription to see and to end. Without Plus as well, for
 * as long as the store may bring it back. It says nothing about what they can
 * use: that's `hasPlus`.
 */
function hasSubscription(state: PlusState): boolean {
  return state.hasPlus || HELD_STATUSES.includes(state.status);
}

/**
 * Whether a screen can go by `hasPlus` now. Without a connection no answer is
 * coming, so a screen that isn't told of a yes takes it for a no, and doesn't
 * wait for ever. The ads do wait: they go by `isKnown`.
 */
function isSettled({isKnown}: PlusState, isOffline: boolean): boolean {
  return isKnown || isOffline;
}

export {
  getPlusState,
  hasPlus,
  hasSubscription,
  isGift,
  isSettled,
  LATE_RENEWAL_MS,
};
export type {PlusState, PlusStateInput, PlusStatus};
