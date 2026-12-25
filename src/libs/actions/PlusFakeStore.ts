import Onyx from 'react-native-onyx';
import {getAccountID} from '@libs/FeatureFlags';
import {getActiveLab} from '@libs/Plus/lab';
import type {
  PlusOffering,
  PlusPurchaseResult,
  PlusRestoreResult,
} from '@libs/Plus/store';
import ONYXKEYS from '@src/ONYXKEYS';
import type {PlusStoreState} from '@src/types/onyx';
import type {PlusLabStore} from '@src/types/onyx/PlusLab';

/**
 * The pretend store of the Plus lab (docs/premium.md, 9.3). It stands behind
 * the same functions as the real one (`@userActions/Subscriptions`), on the web
 * too, so a purchase can be tried without paying and without a store.
 *
 * What's bought here is only known on this phone: the limits stay as they were,
 * until the tester plays somebody with Plus.
 */

const DAY = 24 * 60 * 60 * 1000;
const DEFAULT_PRICE = '99 Kč';
/** Long enough to see the button work. */
const ANSWER_MS = 1200;

let store: PlusLabStore | undefined;
let dayOffset = 0;
Onyx.connectWithoutView({
  key: ONYXKEYS.PLUS_LAB,
  callback: value => {
    const lab = getActiveLab(value);
    store = lab?.store;
    dayOffset = lab?.dayOffset ?? 0;
  },
});

let storeState: PlusStoreState | undefined;
Onyx.connectWithoutView({
  key: ONYXKEYS.PLUS_STORE_STATE,
  callback: value => {
    storeState = value ?? undefined;
  },
});

/** Whether it stands in for the real store. Never in production. */
function isOn(): boolean {
  return store?.isOn === true;
}

function wait(): Promise<void> {
  return new Promise(resolve => {
    setTimeout(resolve, ANSWER_MS);
  });
}

async function fetchOffering(): Promise<PlusOffering | null> {
  await wait();
  if (store?.outcome === 'unavailable') {
    return null;
  }
  const trialDays = store?.trialDays ?? 0;
  return {
    price: store?.price ?? DEFAULT_PRICE,
    period: {unit: 'month', count: 1},
    ...(trialDays > 0 && {freeTrial: {unit: 'day', count: trialDays}}),
  };
}

async function purchase(): Promise<PlusPurchaseResult> {
  await wait();
  const outcome = store?.outcome ?? 'success';
  if (outcome === 'other_account') {
    return 'already_owned';
  }
  const accountID = getAccountID();
  if (outcome !== 'success' || !accountID) {
    return outcome === 'success' ? 'error' : outcome;
  }
  const now = Date.now() + dayOffset * DAY;
  const trialDays = store?.trialDays ?? 0;
  Onyx.set(ONYXKEYS.PLUS_STORE_STATE, {
    accountID,
    isActive: true,
    status: trialDays > 0 ? 'trial' : 'active',
    expiresAt: now + (trialDays || 30) * DAY,
    willRenew: true,
    productID: 'kiroku.plus.monthly',
    store: 'TEST_STORE',
    updatedAt: now,
  });
  // Whoever they played before, they've just bought it.
  Onyx.merge(ONYXKEYS.PLUS_LAB, {identity: null});
  return 'success';
}

async function restore(): Promise<PlusRestoreResult> {
  await wait();
  const outcome = store?.outcome;
  if (
    outcome === 'unavailable' ||
    outcome === 'error' ||
    outcome === 'other_account'
  ) {
    return outcome;
  }
  return storeState?.isActive && storeState.accountID === getAccountID()
    ? 'success'
    : 'nothing_to_restore';
}

export {fetchOffering, isOn, purchase, restore};
