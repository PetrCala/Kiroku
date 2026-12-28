import type {CustomerInfo, PurchasesPackage} from 'react-native-purchases';
import type {PlusStoreState} from '@src/types/onyx';
import type {Timestamp, UserID} from '@src/types/onyx/OnyxCommon';
import type {PlusStoreStatus} from '@src/types/onyx/PlusStoreState';

/**
 * What RevenueCat and the two stores say, in our own words. Types and pure
 * mapping only, so that the web and the pretend store can use it too: the
 * imports from the SDK are types, and go away when the app is built.
 */

/** RevenueCat's entitlements that give Plus. A supporter keeps what they had. */
const PLUS_ENTITLEMENT_IDS = ['plus', 'supporter'] as const;

/** RevenueCat's offering that Plus is sold from. */
const PLUS_OFFERING_ID = 'plus';

type PlusPeriodUnit = 'day' | 'week' | 'month' | 'year';

/** A stretch of time, as in "7 days" or "1 month". */
type PlusPeriod = {unit: PlusPeriodUnit; count: number};

/** What the store on this phone sells Plus for. */
type PlusOffering = {
  /** The price as the store writes it, in its currency */
  price: string;

  /** What it buys, and how often it's paid again */
  period: PlusPeriod;

  /**
   * How long it's free at the start. Only there when the store will really give
   * it to this person
   */
  freeTrial?: PlusPeriod;
};

/**
 * How a purchase ended. `cancelled` isn't an error: they closed the store's
 * sheet. `pending` is a payment somebody has to approve first. `processing` is
 * one that went through, while Plus itself hasn't arrived yet. `already_owned`:
 * this store account has it already, maybe with another Kiroku account, and
 * restoring is the way.
 */
type PlusPurchaseResult =
  | 'success'
  | 'processing'
  | 'cancelled'
  | 'pending'
  | 'already_owned'
  | 'unavailable'
  | 'error';

/**
 * How a restore ended. `other_account`: the subscription belongs to another
 * Kiroku account and works only there.
 */
type PlusRestoreResult =
  'success' | 'nothing_to_restore' | 'other_account' | 'unavailable' | 'error';

type StoreEntitlement = CustomerInfo['entitlements']['active'][string];

/** The stores' own pages where a subscription is ended. */
const MANAGE_URLS: Partial<Record<string, string>> = {
  APP_STORE: 'https://apps.apple.com/account/subscriptions',
  PLAY_STORE: 'https://play.google.com/store/account/subscriptions',
};

/** Where a subscription bought in this store is ended, if there is such a page. */
function getManageURL(store: string | undefined): string | undefined {
  return store ? MANAGE_URLS[store] : undefined;
}

function getStoreStatus(entitlement: StoreEntitlement): PlusStoreStatus {
  if (entitlement.billingIssueDetectedAt !== null) {
    return 'grace_period';
  }
  const canRenew =
    entitlement.expirationDateMillis !== null &&
    entitlement.store !== 'PROMOTIONAL';
  if (canRenew && !entitlement.willRenew) {
    return 'cancelled';
  }
  return entitlement.periodType === 'TRIAL' ? 'trial' : 'active';
}

/** Whether an answer of the SDK gives Plus. */
function hasActivePlus({entitlements: {active}}: CustomerInfo): boolean {
  return PLUS_ENTITLEMENT_IDS.some(id => !!active[id]);
}

/** What to keep of what the SDK says about an account (`PLUS_STORE_STATE`). */
function getPlusStoreState(
  info: CustomerInfo,
  accountID: UserID,
  now: Timestamp,
): PlusStoreState {
  const getEnd = ({expirationDateMillis}: StoreEntitlement) =>
    expirationDateMillis ?? Number.POSITIVE_INFINITY;
  // Somebody can have both. The one that lasts longer counts.
  const entitlement = PLUS_ENTITLEMENT_IDS.map(
    id => info.entitlements.active[id] as StoreEntitlement | undefined,
  )
    .filter(found => found !== undefined)
    .sort((a, b) => (getEnd(b) > getEnd(a) ? 1 : -1))
    .at(0);
  if (!entitlement) {
    return {accountID, isActive: false, updatedAt: now};
  }
  return {
    accountID,
    isActive: true,
    status: getStoreStatus(entitlement),
    ...(entitlement.expirationDateMillis === null
      ? {neverEnds: true}
      : {expiresAt: entitlement.expirationDateMillis}),
    willRenew: entitlement.willRenew,
    productID: entitlement.productIdentifier,
    store: entitlement.store,
    updatedAt: now,
  };
}

const PERIOD_UNITS: Partial<Record<string, PlusPeriodUnit>> = {
  D: 'day',
  W: 'week',
  M: 'month',
  Y: 'year',
};

/** An ISO 8601 stretch of one unit, like `P1M` or `P7D`. */
function parsePeriod(iso: string | null | undefined): PlusPeriod | undefined {
  const [, count, letter] = /^P(\d+)([DWMY])$/.exec(iso ?? '') ?? [];
  const unit = letter ? PERIOD_UNITS[letter] : undefined;
  return unit && Number(count) > 0 ? {unit, count: Number(count)} : undefined;
}

/** The free days at the start of an App Store product. */
function getAppStoreTrial({
  product: {introPrice},
}: PurchasesPackage): PlusPeriod | undefined {
  // The same place holds a lower price at the start, which the app doesn't show.
  const unit =
    introPrice?.price === 0
      ? PERIOD_UNITS[introPrice.periodUnit.slice(0, 1)]
      : undefined;
  return introPrice && unit
    ? {unit, count: introPrice.periodNumberOfUnits * introPrice.cycles}
    : undefined;
}

/**
 * The offer in our own words.
 *
 * @param isTrialEligible - whether the App Store would give this person the
 *   free days. Without it the app stays quiet about them: a promise the store
 *   doesn't keep is worse than none. Google Play only names what this person
 *   can have.
 */
function getPlusOffering(
  pkg: PurchasesPackage,
  isTrialEligible: boolean,
): PlusOffering {
  const {priceString, subscriptionPeriod, defaultOption} = pkg.product;
  const appStoreTrial = isTrialEligible ? getAppStoreTrial(pkg) : undefined;
  const freeTrial = defaultOption
    ? parsePeriod(defaultOption.freePhase?.billingPeriod.iso8601)
    : appStoreTrial;
  return {
    price: priceString,
    period: parsePeriod(subscriptionPeriod) ?? {unit: 'month', count: 1},
    ...(freeTrial && {freeTrial}),
  };
}

export {
  getManageURL,
  getPlusOffering,
  getPlusStoreState,
  hasActivePlus,
  PLUS_ENTITLEMENT_IDS,
  PLUS_OFFERING_ID,
};
export type {
  PlusOffering,
  PlusPeriod,
  PlusPeriodUnit,
  PlusPurchaseResult,
  PlusRestoreResult,
};
