/* eslint-disable @typescript-eslint/naming-convention -- mock factory keys and RevenueCat's names */

/**
 * Buying, restoring and ending Kiroku Plus, with the store's SDK mocked. What
 * this pins down: what the SDK says is kept with the right account, nobody buys
 * before RevenueCat knows who they are, each way a purchase ends has its own
 * answer, and the pretend store stands in only where there's a lab.
 */
import type * as SubscriptionsModule from '@userActions/Subscriptions';
import ONYXKEYS from '@src/ONYXKEYS';

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date(2026, 5, 15, 12).getTime();
const ME = 'account-a';

const CODES = {
  PURCHASE_CANCELLED_ERROR: '1',
  PURCHASE_NOT_ALLOWED_ERROR: '3',
  PRODUCT_NOT_AVAILABLE_FOR_PURCHASE_ERROR: '5',
  PRODUCT_ALREADY_PURCHASED_ERROR: '6',
  RECEIPT_ALREADY_IN_USE_ERROR: '7',
  NETWORK_ERROR: '10',
  RECEIPT_IN_USE_BY_OTHER_SUBSCRIBER_ERROR: '13',
  PAYMENT_PENDING_ERROR: '20',
  CONFIGURATION_ERROR: '23',
  PRODUCT_REQUEST_TIMED_OUT_ERROR: '32',
  OFFLINE_CONNECTION_ERROR: '35',
};

const mockSet = jest.fn();
const mockMerge = jest.fn();
const mockCallbacks: Record<string, (value: unknown) => void> = {};
const mockPurchases = {
  configure: jest.fn(),
  addCustomerInfoUpdateListener: jest.fn(),
  logIn: jest.fn(),
  logOut: jest.fn(() => Promise.resolve()),
  getOfferings: jest.fn(),
  purchasePackage: jest.fn(),
  restorePurchases: jest.fn(),
  getCustomerInfo: jest.fn(),
  showManageSubscriptions: jest.fn(),
  checkTrialOrIntroductoryPriceEligibility: jest.fn(),
  INTRO_ELIGIBILITY_STATUS: {INTRO_ELIGIBILITY_STATUS_ELIGIBLE: 2},
  PURCHASES_ERROR_CODE: CODES,
};
const mockOpenURL = jest.fn();
const mockPlatform = {OS: 'ios'};
const mockConfig = {
  IS_IN_PRODUCTION: false,
  IS_IN_ADHOC: false,
  REVENUECAT: {IOS_API_KEY: 'test-ios', ANDROID_API_KEY: 'test-android'},
};

jest.mock('react-native', () => ({Platform: mockPlatform}));
jest.mock('react-native-purchases', () => ({
  __esModule: true,
  default: mockPurchases,
}));
jest.mock('react-native-onyx', () => ({
  __esModule: true,
  default: {
    connectWithoutView: ({
      key,
      callback,
    }: {
      key: string;
      callback: (value: unknown) => void;
    }) => {
      mockCallbacks[key] = callback;
    },
    set: (...args: unknown[]) => {
      mockSet(...args);
    },
    merge: (...args: unknown[]) => {
      mockMerge(...args);
    },
  },
}));
jest.mock('@src/CONFIG', () => ({__esModule: true, default: mockConfig}));
jest.mock('@libs/Log', () => ({
  __esModule: true,
  default: {info: jest.fn(), warn: jest.fn()},
}));
jest.mock('@libs/asyncOpenURL', () => ({
  __esModule: true,
  default: (_promise: Promise<void>, url: string) => {
    mockOpenURL(url);
  },
}));
jest.mock('@libs/FeatureFlags', () => ({getAccountID: () => 'account-a'}));

const entitlement = {
  willRenew: true,
  periodType: 'NORMAL',
  expirationDate: '2026-07-05T00:00:00Z',
  expirationDateMillis: NOW + 20 * DAY,
  originalPurchaseDate: '2026-06-05T00:00:00Z',
  store: 'APP_STORE',
  productIdentifier: 'kiroku.plus.monthly',
  billingIssueDetectedAt: null,
};
const NOTHING = {entitlements: {active: {}}, managementURL: null};
const WITH_PLUS = {
  entitlements: {active: {plus: entitlement}},
  managementURL: null,
};
const monthly = {
  product: {
    identifier: 'kiroku.plus.monthly',
    priceString: '99,00 Kč',
    subscriptionPeriod: 'P1M',
    introPrice: {
      price: 0,
      priceString: '0',
      cycles: 1,
      periodUnit: 'DAY',
      periodNumberOfUnits: 7,
    },
    defaultOption: null,
  },
};

let Subscriptions: typeof SubscriptionsModule;

/** Let every settled promise run its callbacks. */
async function flush() {
  for (let i = 0; i < 10; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await Promise.resolve();
  }
}

const storeStates = () =>
  mockSet.mock.calls
    .filter(([key]) => key === ONYXKEYS.PLUS_STORE_STATE)
    .map(([, value]) => value as Record<string, unknown>);

beforeEach(() => {
  jest.clearAllMocks();
  jest.resetModules();
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
  mockPlatform.OS = 'ios';
  mockConfig.IS_IN_PRODUCTION = false;
  mockPurchases.logIn.mockResolvedValue({customerInfo: NOTHING});
  mockPurchases.getOfferings.mockResolvedValue({all: {plus: {monthly}}});
  mockPurchases.purchasePackage.mockResolvedValue({customerInfo: WITH_PLUS});
  mockPurchases.restorePurchases.mockResolvedValue(NOTHING);
  mockPurchases.getCustomerInfo.mockResolvedValue(NOTHING);
  mockPurchases.showManageSubscriptions.mockResolvedValue(undefined);
  mockPurchases.checkTrialOrIntroductoryPriceEligibility.mockResolvedValue({
    'kiroku.plus.monthly': {status: 2},
  });
  Subscriptions = require<
    typeof SubscriptionsModule
  >('@userActions/Subscriptions');
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

async function signIn(userID = ME) {
  Subscriptions.initialize();
  Subscriptions.identify(userID);
  await flush();
}

describe('the coin', () => {
  const supporterUpdates = () =>
    mockMerge.mock.calls
      .filter(([key]) => key === ONYXKEYS.USER_PRIVATE_DATA)
      .map(([, value]) => value as Record<string, unknown>);
  const signInWith = async (active: Record<string, unknown>) => {
    mockPurchases.logIn.mockResolvedValue({
      customerInfo: {entitlements: {active}, managementURL: null},
    });
    await signIn();
    return supporterUpdates().at(-1);
  };

  it('stays with whoever bought Plus', async () => {
    expect(await signInWith({plus: entitlement})).toEqual({
      is_supporter: true,
      supporter_since: '2026-06-05T00:00:00Z',
      supporter_tier: 'kiroku.plus.monthly',
      supporter_expires_at: '2026-07-05T00:00:00Z',
      supporter_status: 'active',
    });
  });

  it("goes by the old tier's details for whoever has that", async () => {
    const supporter = {...entitlement, productIdentifier: 'old_tier'};
    const old = {is_supporter: true, supporter_tier: 'old_tier'};
    expect(await signInWith({supporter})).toMatchObject(old);
    expect(await signInWith({plus: entitlement, supporter})).toMatchObject(old);
  });

  it('goes with neither', async () => {
    expect(await signInWith({other: entitlement})).toEqual({
      is_supporter: false,
      supporter_since: null,
      supporter_tier: null,
      supporter_expires_at: null,
      supporter_status: null,
    });
  });

  it('is what restoring on the old screen brings back, too', async () => {
    await signIn();
    mockPurchases.restorePurchases.mockResolvedValue(WITH_PLUS);
    expect(await Subscriptions.restoreSupporterPurchases()).toMatchObject({
      granted: true,
    });
    mockPurchases.restorePurchases.mockResolvedValue(NOTHING);
    expect(await Subscriptions.restoreSupporterPurchases()).toMatchObject({
      granted: false,
    });
  });
});

describe('what the store says about Plus', () => {
  it('is kept with the account it is about', async () => {
    mockPurchases.logIn.mockResolvedValue({customerInfo: WITH_PLUS});
    await signIn();
    expect(storeStates()).toEqual([
      expect.objectContaining({accountID: ME, isActive: true}),
    ]);
  });

  it('is dropped when somebody else signed in meanwhile', async () => {
    let answerFirst: (value: unknown) => void = () => {};
    mockPurchases.logIn.mockReturnValueOnce(
      new Promise(resolve => {
        answerFirst = resolve;
      }),
    );
    Subscriptions.initialize();
    Subscriptions.identify(ME);
    Subscriptions.forget();
    Subscriptions.identify('account-b');
    await flush();
    answerFirst({customerInfo: WITH_PLUS});
    await flush();
    expect(storeStates()).toEqual([
      expect.objectContaining({accountID: 'account-b', isActive: false}),
    ]);
  });

  it('is about nobody before anybody is signed in', () => {
    Subscriptions.initialize();
    mockPurchases.addCustomerInfoUpdateListener.mock.calls.forEach(
      ([listener]) => (listener as (info: unknown) => void)(WITH_PLUS),
    );
    expect(storeStates()).toEqual([]);
  });
});

describe('fetchPlusOffering', () => {
  it('is the price, with the free days they would get', async () => {
    await signIn();
    await expect(Subscriptions.fetchPlusOffering()).resolves.toEqual({
      price: '99,00 Kč',
      period: {unit: 'month', count: 1},
      freeTrial: {unit: 'day', count: 7},
    });
  });

  it('asks about free days only when there are some', async () => {
    await signIn();
    const introPrice = {...monthly.product.introPrice, price: 49};
    mockPurchases.getOfferings.mockResolvedValue({
      all: {plus: {monthly: {product: {...monthly.product, introPrice}}}},
    });
    await expect(Subscriptions.fetchPlusOffering()).resolves.toEqual({
      price: '99,00 Kč',
      period: {unit: 'month', count: 1},
    });
    expect(
      mockPurchases.checkTrialOrIntroductoryPriceEligibility,
    ).not.toHaveBeenCalled();
  });

  it('promises nothing when the store cannot say', async () => {
    await signIn();
    mockPurchases.checkTrialOrIntroductoryPriceEligibility.mockRejectedValue(
      new Error('no'),
    );
    await expect(Subscriptions.fetchPlusOffering()).resolves.not.toHaveProperty(
      'freeTrial',
    );
  });

  it('is nothing without a product, a connection or the keys', async () => {
    await expect(Subscriptions.fetchPlusOffering()).resolves.toBeNull();
    await signIn();
    mockPurchases.getOfferings.mockResolvedValue({all: {}});
    await expect(Subscriptions.fetchPlusOffering()).resolves.toBeNull();
    mockPurchases.getOfferings.mockRejectedValue(new Error('offline'));
    await expect(Subscriptions.fetchPlusOffering()).resolves.toBeNull();
  });
});

describe('purchasePlus', () => {
  it('buys the monthly package, and this phone knows at once', async () => {
    await signIn();
    await expect(Subscriptions.purchasePlus()).resolves.toBe('success');
    expect(mockPurchases.purchasePackage).toHaveBeenCalledWith(monthly);
    expect(storeStates().at(-1)).toMatchObject({accountID: ME, isActive: true});
  });

  it.each([
    ['nothing', NOTHING],
    ['something else', {entitlements: {active: {other: entitlement}}}],
  ])(
    'is no success when the payment brought %s',
    async (_name, customerInfo) => {
      await signIn();
      mockPurchases.purchasePackage.mockResolvedValue({customerInfo});
      await expect(Subscriptions.purchasePlus()).resolves.toBe('processing');
      expect(storeStates().at(-1)).toMatchObject({isActive: false});
    },
  );

  it.each([
    [{userCancelled: true}, 'cancelled'],
    [{code: CODES.PURCHASE_CANCELLED_ERROR}, 'cancelled'],
    [{code: CODES.PAYMENT_PENDING_ERROR}, 'pending'],
    [{code: CODES.PRODUCT_ALREADY_PURCHASED_ERROR}, 'already_owned'],
    [{code: CODES.RECEIPT_ALREADY_IN_USE_ERROR}, 'already_owned'],
    [{code: CODES.OFFLINE_CONNECTION_ERROR}, 'unavailable'],
    [{code: CODES.PRODUCT_NOT_AVAILABLE_FOR_PURCHASE_ERROR}, 'unavailable'],
    [{code: '2'}, 'error'],
    [new Error('anything'), 'error'],
    [undefined, 'error'],
  ])('answers %j with %s', async (error, result) => {
    await signIn();
    mockPurchases.purchasePackage.mockRejectedValue(error);
    await expect(Subscriptions.purchasePlus()).resolves.toBe(result);
  });

  it('tries to sign in to RevenueCat again before it sells anything', async () => {
    mockPurchases.logIn.mockRejectedValue(new Error('offline'));
    await signIn();
    await expect(Subscriptions.purchasePlus()).resolves.toBe('unavailable');
    expect(mockPurchases.purchasePackage).not.toHaveBeenCalled();

    mockPurchases.logIn.mockResolvedValue({customerInfo: NOTHING});
    await expect(Subscriptions.purchasePlus()).resolves.toBe('success');
  });

  it('sells nothing without a product or before the SDK is there', async () => {
    await expect(Subscriptions.purchasePlus()).resolves.toBe('unavailable');
    await signIn();
    mockPurchases.getOfferings.mockResolvedValue({all: {}});
    await expect(Subscriptions.purchasePlus()).resolves.toBe('unavailable');
  });
});

describe('restorePlus', () => {
  it('says whether there was anything', async () => {
    await signIn();
    await expect(Subscriptions.restorePlus()).resolves.toBe(
      'nothing_to_restore',
    );
    mockPurchases.restorePurchases.mockResolvedValue(WITH_PLUS);
    await expect(Subscriptions.restorePlus()).resolves.toBe('success');
    expect(storeStates().at(-1)).toMatchObject({isActive: true});
  });

  it('tells no connection from an error', async () => {
    await signIn();
    mockPurchases.restorePurchases.mockRejectedValue({
      code: CODES.NETWORK_ERROR,
    });
    await expect(Subscriptions.restorePlus()).resolves.toBe('unavailable');
    mockPurchases.restorePurchases.mockRejectedValue(new Error('no'));
    await expect(Subscriptions.restorePlus()).resolves.toBe('error');
  });

  it.each([
    [CODES.RECEIPT_IN_USE_BY_OTHER_SUBSCRIBER_ERROR, 'other_account'],
    [CODES.RECEIPT_ALREADY_IN_USE_ERROR, 'other_account'],
    [CODES.PRODUCT_ALREADY_PURCHASED_ERROR, 'error'],
  ])(
    'says when it belongs to another account: %s is %s',
    async (code, result) => {
      await signIn();
      mockPurchases.restorePurchases.mockRejectedValue({code});
      await expect(Subscriptions.restorePlus()).resolves.toBe(result);
    },
  );
});

describe('openManagePlus', () => {
  it('opens the sheet of the App Store', async () => {
    await signIn();
    await expect(Subscriptions.openManagePlus('APP_STORE')).resolves.toBe(true);
    expect(mockPurchases.showManageSubscriptions).toHaveBeenCalled();
    expect(mockOpenURL).not.toHaveBeenCalled();
  });

  it('opens the page of the store it was bought in, from the other phone', async () => {
    await signIn();
    await expect(Subscriptions.openManagePlus('PLAY_STORE')).resolves.toBe(
      true,
    );
    expect(mockPurchases.showManageSubscriptions).not.toHaveBeenCalled();
    expect(mockOpenURL).toHaveBeenCalledWith(
      expect.stringContaining('play.google.com'),
    );
  });

  it('falls back to the page when the sheet does not open', async () => {
    await signIn();
    mockPurchases.showManageSubscriptions.mockRejectedValue(new Error('no'));
    await expect(Subscriptions.openManagePlus('APP_STORE')).resolves.toBe(true);
    expect(mockOpenURL).toHaveBeenCalledWith(
      expect.stringContaining('apps.apple.com'),
    );
  });

  it('has nowhere to go for a gift', async () => {
    await signIn();
    await expect(Subscriptions.openManagePlus('KIROKU')).resolves.toBe(false);
  });
});

it('has everything on the web as well', () => {
  const web = require<
    Record<string, unknown>
  >('@userActions/Subscriptions.web');
  expect(Object.keys(web).sort()).toEqual(Object.keys(Subscriptions).sort());
});

describe('the pretend store', () => {
  const setLab = (store: unknown) =>
    mockCallbacks[ONYXKEYS.PLUS_LAB]?.({store});

  /** The pretend store takes a moment to answer. */
  async function answer<T>(ask: () => Promise<T>): Promise<T> {
    jest.useFakeTimers();
    const asked = ask();
    jest.runAllTimers();
    return asked;
  }

  it('is not asked who has Plus, unlike the real one', () => {
    expect(Subscriptions.isStoreAsked()).toBe(false);
    Subscriptions.initialize();
    expect(Subscriptions.isStoreAsked()).toBe(true);
    setLab({isOn: true});
    expect(Subscriptions.isStoreAsked()).toBe(false);
  });

  it('sells for its own price and leaves the real one alone', async () => {
    setLab({isOn: true, price: '5 Kč', trialDays: 7});
    await expect(answer(Subscriptions.fetchPlusOffering)).resolves.toEqual({
      price: '5 Kč',
      period: {unit: 'month', count: 1},
      freeTrial: {unit: 'day', count: 7},
    });
    await expect(answer(Subscriptions.purchasePlus)).resolves.toBe('success');
    expect(mockPurchases.purchasePackage).not.toHaveBeenCalled();
    expect(storeStates().at(-1)).toMatchObject({
      accountID: ME,
      isActive: true,
      status: 'trial',
    });
  });

  it.each([
    'processing',
    'cancelled',
    'pending',
    'already_owned',
    'unavailable',
    'error',
  ])('can end with %s', async outcome => {
    setLab({isOn: true, outcome});
    await expect(answer(Subscriptions.purchasePlus)).resolves.toBe(outcome);
    expect(storeStates()).toEqual([]);
  });

  it('can be owned by another account, which only restoring tells', async () => {
    setLab({isOn: true, outcome: 'other_account'});
    await expect(answer(Subscriptions.purchasePlus)).resolves.toBe(
      'already_owned',
    );
    await expect(answer(Subscriptions.restorePlus)).resolves.toBe(
      'other_account',
    );
  });

  it("isn't there in a build for the stores, whatever is stored", async () => {
    mockConfig.IS_IN_PRODUCTION = true;
    setLab({isOn: true});
    await signIn();
    await Subscriptions.purchasePlus();
    expect(mockPurchases.purchasePackage).toHaveBeenCalled();
  });
});
