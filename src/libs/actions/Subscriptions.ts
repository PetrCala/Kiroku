import {Platform} from 'react-native';
import Onyx from 'react-native-onyx';
import Purchases from 'react-native-purchases';
import type {
  CustomerInfo,
  PurchasesEntitlementInfo,
  PurchasesOffering,
  PurchasesPackage,
  PurchasesStoreProduct,
} from 'react-native-purchases';
import CONFIG from '@src/CONFIG';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import asyncOpenURL from '@libs/asyncOpenURL';
import Log from '@libs/Log';
import {
  getManageURL,
  getPlusOffering,
  getPlusStoreState,
  hasActivePlus,
  PLUS_ENTITLEMENT_IDS,
  PLUS_OFFERING_ID,
} from '@libs/Plus/store';
import type {
  PlusOffering,
  PlusPurchaseResult,
  PlusRestoreResult,
} from '@libs/Plus/store';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type {SupporterStatus, UserPrivateData} from '@src/types/onyx/UserData';
import * as PlusFakeStore from './PlusFakeStore';

/**
 * RevenueCat entitlement identifier. Configured in the RevenueCat dashboard
 * (issue #364) and shared by iOS and Android.
 */
const SUPPORTER_ENTITLEMENT_ID = 'supporter';

let isConfigured = false;

/** Whom the app asked RevenueCat to sign in, and who it says is signed in. */
let requestedUserID: UserID | undefined;
let identifiedUserID: UserID | undefined;

function getPlatformApiKey(): string {
  if (Platform.OS === 'ios') {
    return CONFIG.REVENUECAT.IOS_API_KEY;
  }
  if (Platform.OS === 'android') {
    return CONFIG.REVENUECAT.ANDROID_API_KEY;
  }
  return '';
}

function deriveStatus(
  willRenew: boolean,
  hasBillingIssue: boolean,
  expiresAtMs: number | null,
): SupporterStatus {
  if (hasBillingIssue) {
    return 'grace_period';
  }
  if (expiresAtMs !== null && expiresAtMs < Date.now()) {
    return 'expired';
  }
  return willRenew ? 'active' : 'cancelled';
}

/**
 * What makes somebody a supporter, coin included: the old supporter tier, or
 * Kiroku Plus, which counts as the same thing. The old one's details go first
 * for whoever has both.
 */
function getSupporterEntitlement({
  entitlements: {active},
}: CustomerInfo): PurchasesEntitlementInfo | undefined {
  const id = [SUPPORTER_ENTITLEMENT_ID, ...PLUS_ENTITLEMENT_IDS].find(
    known => !!active[known],
  );
  return id === undefined ? undefined : active[id];
}

/**
 * Maps the RevenueCat `CustomerInfo` payload to the private supporter fields
 * stored on `USER_PRIVATE_DATA`. The public mirror on `USER_DATA` is written
 * server-side by the webhook handler (issue #368) and is intentionally not
 * touched here.
 */
function buildPrivateDataFromCustomerInfo(
  info: CustomerInfo,
): Partial<UserPrivateData> {
  const entitlement = getSupporterEntitlement(info);
  if (!entitlement) {
    return {
      is_supporter: false,
      supporter_since: null,
      supporter_tier: null,
      supporter_expires_at: null,
      supporter_status: null,
    };
  }
  const expiresAtMs = entitlement.expirationDateMillis;
  return {
    is_supporter: true,
    supporter_since: entitlement.originalPurchaseDate,
    supporter_tier: entitlement.productIdentifier,
    supporter_expires_at: entitlement.expirationDate,
    supporter_status: deriveStatus(
      entitlement.willRenew,
      entitlement.billingIssueDetectedAt !== null,
      expiresAtMs,
    ),
  };
}

function syncSupporterStatusFromCustomerInfo(info: CustomerInfo) {
  Onyx.merge(
    ONYXKEYS.USER_PRIVATE_DATA,
    buildPrivateDataFromCustomerInfo(info),
  );
}

/**
 * Keep what the store says about Plus, with the account it's about
 * (docs/premium.md, 6.2). An answer that comes before RevenueCat has signed
 * anybody in is about nobody, and is dropped.
 */
function syncPlusFromCustomerInfo(info: CustomerInfo) {
  if (!identifiedUserID || PlusFakeStore.isOn()) {
    return;
  }
  Onyx.set(
    ONYXKEYS.PLUS_STORE_STATE,
    getPlusStoreState(info, identifiedUserID, Date.now()),
  );
}

/**
 * Boot the RevenueCat SDK. No-op on web and when API keys are absent — the
 * latter is the intentional state shipped in the bootstrap PR, so the
 * internal-track AAB carries the BILLING permission without firing any
 * RevenueCat traffic. Once dashboard setup (#364) lands and keys are
 * populated, this will start configuring on each cold start.
 */
function initialize() {
  if (isConfigured) {
    return;
  }
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') {
    return;
  }
  const apiKey = getPlatformApiKey();
  if (!apiKey) {
    Log.info('[Subscriptions] RevenueCat API key missing — SDK disabled');
    return;
  }
  Purchases.configure({apiKey});
  Purchases.addCustomerInfoUpdateListener(syncSupporterStatusFromCustomerInfo);
  Purchases.addCustomerInfoUpdateListener(syncPlusFromCustomerInfo);
  isConfigured = true;
}

function logIn(userId: string): Promise<void> {
  // Reconcile supporter status from the authoritative CustomerInfo on every
  // login / cold start. The change-listener only fires on *changes*, so
  // without this an entitlement that lapsed while the app was closed (e.g. a
  // sandbox subscription expiring) would leave a stale `is_supporter: true`
  // in Onyx. `entitlements.active` excludes expired entitlements, so this
  // correctly flips the flag back to false when the subscription is gone.
  return Purchases.logIn(userId)
    .then(({customerInfo}) => {
      syncSupporterStatusFromCustomerInfo(customerInfo);
      // Somebody else may have signed in while this was on its way.
      if (requestedUserID === userId) {
        identifiedUserID = userId;
        syncPlusFromCustomerInfo(customerInfo);
      }
    })
    .catch((error: unknown) => {
      Log.warn('[Subscriptions] logIn failed', {error});
    });
}

function identify(userId: string) {
  if (!isConfigured) {
    return;
  }
  requestedUserID = userId;
  logIn(userId);
}

function forget() {
  requestedUserID = undefined;
  identifiedUserID = undefined;
  if (!isConfigured) {
    return;
  }
  Purchases.logOut().catch((error: unknown) => {
    Log.warn('[Subscriptions] logOut failed', {error});
  });
}

/**
 * Result of a paywall purchase attempt. `cancelled` is its own outcome —
 * the user pressing "no thanks" in the store sheet is not an error and the
 * UI should treat it as a silent dismissal.
 */
type PurchaseOutcome =
  | {status: 'success'; customerInfo: CustomerInfo}
  | {status: 'cancelled'}
  | {status: 'error'; message: string};

/**
 * Result of a "Restore Purchases" attempt. `granted` reflects whether the
 * supporter entitlement is now active after restore — the button shouldn't
 * silently succeed when there is nothing to restore.
 */
type RestoreOutcome =
  | {status: 'success'; granted: boolean; customerInfo: CustomerInfo}
  | {status: 'error'; message: string};

function hasSupporterEntitlement(info: CustomerInfo): boolean {
  return !!getSupporterEntitlement(info);
}

/**
 * Fetches the RevenueCat "current" offering. Returns `null` if the SDK is
 * not configured (web, missing keys) or no offering is published — the
 * paywall should render its unavailable state in that case.
 */
async function fetchCurrentOffering(): Promise<PurchasesOffering | null> {
  if (!isConfigured) {
    return null;
  }
  try {
    const offerings = await Purchases.getOfferings();
    return offerings.current ?? null;
  } catch (error) {
    Log.warn('[Subscriptions] getOfferings failed', {error});
    return null;
  }
}

async function purchaseSupporterPackage(
  pkg: PurchasesPackage,
): Promise<PurchaseOutcome> {
  if (!isConfigured) {
    return {status: 'error', message: 'SDK not configured'};
  }
  try {
    const result = await Purchases.purchasePackage(pkg);
    return {status: 'success', customerInfo: result.customerInfo};
  } catch (error) {
    const rcError = error as {userCancelled?: boolean; message?: string};
    if (rcError?.userCancelled) {
      return {status: 'cancelled'};
    }
    Log.warn('[Subscriptions] purchasePackage failed', {error});
    return {
      status: 'error',
      message: rcError?.message ?? 'Unknown error',
    };
  }
}

/**
 * Fetches the tip-jar consumable products from the store. Empty when the SDK
 * is not configured (web, missing keys), the store is unreachable, or the
 * products are not yet approved in App Store Connect. All of those are normal
 * states, not errors: the tip jar renders its unavailable state.
 */
async function fetchTipProducts(): Promise<PurchasesStoreProduct[]> {
  if (!isConfigured) {
    return [];
  }
  try {
    return await Purchases.getProducts(
      [...CONST.TIPS.PRODUCT_IDS],
      Purchases.PRODUCT_CATEGORY.NON_SUBSCRIPTION,
    );
  } catch (error) {
    Log.warn('[Subscriptions] getProducts failed', {error});
    return [];
  }
}

/**
 * Buys one tip. Consumable and entitlement-free: RevenueCat finishes the
 * transaction itself and no supporter status changes. The only side effect is
 * the device-local thank-you counter, which the caller bumps on success.
 */
async function purchaseTip(
  product: PurchasesStoreProduct,
): Promise<PurchaseOutcome> {
  if (!isConfigured) {
    return {status: 'error', message: 'SDK not configured'};
  }
  try {
    const result = await Purchases.purchaseStoreProduct(product);
    return {status: 'success', customerInfo: result.customerInfo};
  } catch (error) {
    const rcError = error as {userCancelled?: boolean; message?: string};
    if (rcError?.userCancelled) {
      return {status: 'cancelled'};
    }
    Log.warn('[Subscriptions] purchaseStoreProduct failed', {error});
    return {
      status: 'error',
      message: rcError?.message ?? 'Unknown error',
    };
  }
}

async function restoreSupporterPurchases(): Promise<RestoreOutcome> {
  if (!isConfigured) {
    return {status: 'error', message: 'SDK not configured'};
  }
  try {
    const customerInfo = await Purchases.restorePurchases();
    return {
      status: 'success',
      granted: hasSupporterEntitlement(customerInfo),
      customerInfo,
    };
  } catch (error) {
    const rcError = error as {message?: string};
    Log.warn('[Subscriptions] restorePurchases failed', {error});
    return {
      status: 'error',
      message: rcError?.message ?? 'Unknown error',
    };
  }
}

/**
 * Whether RevenueCat knows who is buying. Signing in to it can have failed at
 * launch, without a connection for one. A purchase made then would belong to
 * nobody, so it's tried again first.
 */
async function isBuyerKnown(): Promise<boolean> {
  if (!identifiedUserID && requestedUserID) {
    await logIn(requestedUserID);
  }
  return !!identifiedUserID;
}

/** The one package Plus is sold as. `undefined` when there's none to sell. */
async function getPlusPackage(): Promise<PurchasesPackage | undefined> {
  const offering = (await Purchases.getOfferings()).all[PLUS_OFFERING_ID] as
    PurchasesOffering | undefined;
  return offering?.monthly ?? offering?.availablePackages.at(0);
}

/** Whether the App Store would give them the free days at the start. */
async function isEligibleForTrial(productID: string): Promise<boolean> {
  if (Platform.OS !== 'ios') {
    return false;
  }
  const eligibility = await Purchases.checkTrialOrIntroductoryPriceEligibility([
    productID,
  ]);
  return (
    eligibility[productID]?.status ===
    Purchases.INTRO_ELIGIBILITY_STATUS.INTRO_ELIGIBILITY_STATUS_ELIGIBLE
  );
}

/**
 * What Plus costs here. `null` when it can't be bought right now: no
 * connection, no product, or a build without the store's keys.
 */
async function fetchPlusOffering(): Promise<PlusOffering | null> {
  if (PlusFakeStore.isOn()) {
    return PlusFakeStore.fetchOffering();
  }
  if (!isConfigured) {
    return null;
  }
  try {
    const pkg = await getPlusPackage();
    if (!pkg) {
      return null;
    }
    // Not knowing counts as no. The price is still right without it.
    const isTrialEligible =
      pkg.product.introPrice?.price === 0 &&
      (await isEligibleForTrial(pkg.product.identifier).catch(() => false));
    return getPlusOffering(pkg, isTrialEligible);
  } catch (error) {
    Log.warn('[Subscriptions] fetching the Plus offering failed', {error});
    return null;
  }
}

/** What went wrong in the store, as the screen has to know it. */
function getPlusFailure(
  error: unknown,
): Exclude<PlusPurchaseResult, 'success' | 'processing'> {
  const codes = Purchases.PURCHASES_ERROR_CODE;
  const {code, userCancelled} = (error ?? {}) as {
    code?: unknown;
    userCancelled?: unknown;
  };
  if (userCancelled === true) {
    return 'cancelled';
  }
  switch (code) {
    case codes.PURCHASE_CANCELLED_ERROR:
      return 'cancelled';
    case codes.PAYMENT_PENDING_ERROR:
      return 'pending';
    case codes.PRODUCT_ALREADY_PURCHASED_ERROR:
    case codes.RECEIPT_ALREADY_IN_USE_ERROR:
    case codes.RECEIPT_IN_USE_BY_OTHER_SUBSCRIBER_ERROR:
      return 'already_owned';
    case codes.PURCHASE_NOT_ALLOWED_ERROR:
    case codes.PRODUCT_NOT_AVAILABLE_FOR_PURCHASE_ERROR:
    case codes.PRODUCT_REQUEST_TIMED_OUT_ERROR:
    case codes.NETWORK_ERROR:
    case codes.OFFLINE_CONNECTION_ERROR:
    case codes.CONFIGURATION_ERROR:
      return 'unavailable';
    default:
      return 'error';
  }
}

/** Whether a purchase can't be restored because another account has it. */
function isOfAnotherAccount(error: unknown): boolean {
  const codes = Purchases.PURCHASES_ERROR_CODE;
  const {code} = (error ?? {}) as {code?: unknown};
  return (
    code === codes.RECEIPT_IN_USE_BY_OTHER_SUBSCRIBER_ERROR ||
    code === codes.RECEIPT_ALREADY_IN_USE_ERROR
  );
}

/**
 * Buy Plus. After a `success` this phone knows at once (`usePlus`), and the
 * server a moment later. A payment that went through isn't one yet: only what
 * comes with it says whether they have Plus.
 */
async function purchasePlus(): Promise<PlusPurchaseResult> {
  if (PlusFakeStore.isOn()) {
    return PlusFakeStore.purchase();
  }
  if (!isConfigured || !(await isBuyerKnown())) {
    return 'unavailable';
  }
  try {
    const pkg = await getPlusPackage();
    if (!pkg) {
      return 'unavailable';
    }
    const {customerInfo} = await Purchases.purchasePackage(pkg);
    syncPlusFromCustomerInfo(customerInfo);
    return hasActivePlus(customerInfo) ? 'success' : 'processing';
  } catch (error) {
    const failure = getPlusFailure(error);
    if (failure !== 'cancelled' && failure !== 'pending') {
      Log.warn('[Subscriptions] buying Plus failed', {error});
    }
    return failure;
  }
}

/** Bring back a purchase made on another phone or with another account. */
async function restorePlus(): Promise<PlusRestoreResult> {
  if (PlusFakeStore.isOn()) {
    return PlusFakeStore.restore();
  }
  if (!isConfigured || !(await isBuyerKnown())) {
    return 'unavailable';
  }
  try {
    const info = await Purchases.restorePurchases();
    syncPlusFromCustomerInfo(info);
    return hasActivePlus(info) ? 'success' : 'nothing_to_restore';
  } catch (error) {
    if (isOfAnotherAccount(error)) {
      return 'other_account';
    }
    Log.warn('[Subscriptions] restoring Plus failed', {error});
    return getPlusFailure(error) === 'unavailable' ? 'unavailable' : 'error';
  }
}

/** Where RevenueCat says it's managed, for a store the app has no page for. */
async function getManagementURL(): Promise<string | undefined> {
  if (!isConfigured) {
    return undefined;
  }
  try {
    return (await Purchases.getCustomerInfo()).managementURL ?? undefined;
  } catch {
    return undefined;
  }
}

/**
 * Whether the store on this phone says who has Plus. Not on the web, without
 * the keys, or while a tester pretends that there's a store.
 */
function isStoreAsked(): boolean {
  return isConfigured && !PlusFakeStore.isOn();
}

/**
 * Open the place where the subscription is changed or ended, which is always
 * the store it was bought in.
 *
 * @param store - `usePlus().state.store`
 * @returns whether there was such a place: a gift has none
 */
async function openManagePlus(store: string | undefined): Promise<boolean> {
  // The App Store has a sheet for it that comes up over the app.
  if (isConfigured && Platform.OS === 'ios' && store === 'APP_STORE') {
    try {
      await Purchases.showManageSubscriptions();
      return true;
    } catch (error) {
      Log.warn('[Subscriptions] showManageSubscriptions failed', {error});
    }
  }
  const url = getManageURL(store) ?? (await getManagementURL());
  if (!url) {
    return false;
  }
  asyncOpenURL(Promise.resolve(), url);
  return true;
}

export {
  fetchCurrentOffering,
  fetchPlusOffering,
  fetchTipProducts,
  forget,
  identify,
  initialize,
  isStoreAsked,
  openManagePlus,
  purchasePlus,
  purchaseSupporterPackage,
  purchaseTip,
  restorePlus,
  restoreSupporterPurchases,
  syncSupporterStatusFromCustomerInfo,
  SUPPORTER_ENTITLEMENT_ID,
};
export type {PurchaseOutcome, RestoreOutcome};
