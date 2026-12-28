/** What the two stores and RevenueCat say, in the app's own words. */
import type {CustomerInfo, PurchasesPackage} from 'react-native-purchases';
import {
  getManageURL,
  getPlusOffering,
  getPlusStoreState,
  hasActivePlus,
} from '@libs/Plus/store';

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date(2026, 5, 15, 12).getTime();
const ME = 'account-a';

const entitlement = {
  isActive: true,
  willRenew: true,
  periodType: 'NORMAL',
  expirationDateMillis: NOW + 20 * DAY,
  store: 'APP_STORE',
  productIdentifier: 'kiroku.plus.monthly',
  billingIssueDetectedAt: null,
};

const infoWith = (active: Record<string, Partial<typeof entitlement>>) =>
  ({
    entitlements: {
      active: Object.fromEntries(
        Object.entries(active).map(([id, change]) => [
          id,
          {...entitlement, ...change},
        ]),
      ),
    },
  }) as unknown as CustomerInfo;

const stateOf = (change: Record<string, unknown>) =>
  getPlusStoreState(infoWith({plus: change}), ME, NOW);

describe('getPlusStoreState', () => {
  it('keeps what the screens need, with the account it is about', () => {
    expect(stateOf({})).toEqual({
      accountID: ME,
      isActive: true,
      status: 'active',
      expiresAt: NOW + 20 * DAY,
      willRenew: true,
      productID: 'kiroku.plus.monthly',
      store: 'APP_STORE',
      updatedAt: NOW,
    });
  });

  it('is a plain no without an entitlement that counts', () => {
    const no = {accountID: ME, isActive: false, updatedAt: NOW};
    expect(getPlusStoreState(infoWith({}), ME, NOW)).toEqual(no);
    expect(getPlusStoreState(infoWith({other: {}}), ME, NOW)).toEqual(no);
  });

  it('counts a supporter, and the one of two that lasts longer', () => {
    expect(getPlusStoreState(infoWith({supporter: {}}), ME, NOW).isActive).toBe(
      true,
    );
    const later = NOW + 60 * DAY;
    expect(
      getPlusStoreState(
        infoWith({plus: {}, supporter: {expirationDateMillis: later}}),
        ME,
        NOW,
      ).expiresAt,
    ).toBe(later);
  });

  it('says how it stands', () => {
    expect(stateOf({periodType: 'TRIAL'}).status).toBe('trial');
    expect(stateOf({willRenew: false}).status).toBe('cancelled');
    expect(stateOf({periodType: 'TRIAL', willRenew: false}).status).toBe(
      'cancelled',
    );
    expect(
      stateOf({billingIssueDetectedAt: '2026-06-14T00:00:00Z'}).status,
    ).toBe('grace_period');
  });

  it("doesn't call a gift cancelled because it won't renew", () => {
    expect(stateOf({store: 'PROMOTIONAL', willRenew: false}).status).toBe(
      'active',
    );
    const forever = stateOf({expirationDateMillis: null, willRenew: false});
    expect(forever).toMatchObject({status: 'active', neverEnds: true});
    expect(forever).not.toHaveProperty('expiresAt');
  });
});

it('takes an answer for Plus only with one of its entitlements', () => {
  expect(hasActivePlus(infoWith({plus: {}}))).toBe(true);
  expect(hasActivePlus(infoWith({supporter: {}}))).toBe(true);
  expect(hasActivePlus(infoWith({other: {}}))).toBe(false);
  expect(hasActivePlus(infoWith({}))).toBe(false);
});

describe('getPlusOffering', () => {
  const appStore = (introPrice: unknown = null) =>
    ({
      product: {
        priceString: '99,00 Kč',
        subscriptionPeriod: 'P1M',
        introPrice,
        defaultOption: null,
      },
    }) as unknown as PurchasesPackage;
  const playStore = (phases: Record<string, unknown>) =>
    ({
      product: {
        priceString: '99,00 Kč',
        subscriptionPeriod: 'P1M',
        introPrice: null,
        defaultOption: {freePhase: null, introPhase: null, ...phases},
      },
    }) as unknown as PurchasesPackage;
  const PLAIN = {price: '99,00 Kč', period: {unit: 'month', count: 1}};
  const FREE_WEEK = {
    price: 0,
    priceString: '0,00 Kč',
    cycles: 1,
    periodUnit: 'DAY',
    periodNumberOfUnits: 7,
  };

  it('is the price as the store writes it', () => {
    expect(getPlusOffering(appStore(), true)).toEqual(PLAIN);
    expect(getPlusOffering(playStore({}), false)).toEqual(PLAIN);
  });

  it('promises the free days on iOS only to whoever would get them', () => {
    expect(getPlusOffering(appStore(FREE_WEEK), true)).toEqual({
      ...PLAIN,
      freeTrial: {unit: 'day', count: 7},
    });
    expect(getPlusOffering(appStore(FREE_WEEK), false)).toEqual(PLAIN);
  });

  it('says nothing about a lower price at the start', () => {
    const introPrice = {
      price: 49,
      priceString: '49,00 Kč',
      cycles: 3,
      periodUnit: 'MONTH',
      periodNumberOfUnits: 1,
    };
    const introPhase = {
      billingPeriod: {iso8601: 'P1M'},
      billingCycleCount: 3,
      price: {formatted: '49,00 Kč'},
    };
    expect(getPlusOffering(appStore(introPrice), true)).toEqual(PLAIN);
    expect(getPlusOffering(playStore({introPhase}), false)).toEqual(PLAIN);
  });

  it('reads the free days of the option Google Play would sell', () => {
    expect(
      getPlusOffering(
        playStore({freePhase: {billingPeriod: {iso8601: 'P1W'}}}),
        false,
      ),
    ).toEqual({...PLAIN, freeTrial: {unit: 'week', count: 1}});
  });
});

it('knows where each store ends a subscription, and that a gift has no place', () => {
  expect(getManageURL('APP_STORE')).toContain('apps.apple.com');
  expect(getManageURL('PLAY_STORE')).toContain('play.google.com');
  expect(getManageURL('KIROKU')).toBeUndefined();
  expect(getManageURL(undefined)).toBeUndefined();
});
