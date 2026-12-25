import type {Timestamp} from './OnyxCommon';

/** How a subscription stands, in the server's words */
type PlusRecordStatus =
  'active' | 'cancelled' | 'grace_period' | 'paused' | 'expired';

/**
 * Who has Plus, as the server keeps it from what RevenueCat tells it
 * (docs/premium.md, 6.1). Read it only through `libs/Plus/entitlement`, which
 * checks it field by field.
 */
type PlusRecord = {
  /** How the subscription stands */
  status: PlusRecordStatus;

  /** When they first had it */
  since: Timestamp;

  /** Paid until. Absent when it never ends, and when it isn't known */
  expires_at?: Timestamp;

  /** A gift for good. Said out loud, because a `null` end would be dropped */
  never_ends?: true;

  /** Whether the store will charge again */
  will_renew: boolean;

  /** The store's product */
  product_id?: string;

  /** Where it was bought, in RevenueCat's words, or `KIROKU` for our own gift */
  store?: string;

  /** Whether it was bought with real money */
  environment?: 'PRODUCTION' | 'SANDBOX';

  /** When the server last heard about it */
  updated_at: Timestamp;
};

export default PlusRecord;
export type {PlusRecordStatus};
