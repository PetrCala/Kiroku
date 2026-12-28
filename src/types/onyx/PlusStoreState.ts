import type {Timestamp, UserID} from './OnyxCommon';

/** How a subscription that's running stands, as the phone's store sees it */
type PlusStoreStatus = 'active' | 'trial' | 'cancelled' | 'grace_period';

/**
 * What the store on this phone last said about Plus (docs/premium.md, 6.2). It
 * can add to the server's record, never take away from it. Read it only through
 * `libs/Plus/entitlement`.
 */
type PlusStoreState = {
  /** The account it's about. Ignored for any other */
  accountID: UserID;

  /** Whether the store counts them as having Plus */
  isActive: boolean;

  /** How it stands. Absent when it isn't active */
  status?: PlusStoreStatus;

  /** Paid until. Absent when it never ends */
  expiresAt?: Timestamp;

  /** It never ends */
  neverEnds?: boolean;

  /** Whether the store will charge again */
  willRenew?: boolean;

  /** The store's product */
  productID?: string;

  /** Where it was bought, in RevenueCat's words */
  store?: string;

  /** When the store said it */
  updatedAt: Timestamp;
};

export default PlusStoreState;
export type {PlusStoreStatus};
