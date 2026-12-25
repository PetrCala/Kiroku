/* eslint-disable @typescript-eslint/naming-convention -- the record has the server's names */

/** Who has Plus (docs/premium.md, 6): the server or this phone's store says so. */
import {
  getPlusState,
  hasPlus,
  hasSubscription,
  isSettled,
} from '@libs/Plus/entitlement';
import type {PlusStateInput} from '@libs/Plus/entitlement';
import type {PlusRecord, PlusStoreState} from '@src/types/onyx';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = new Date(2026, 5, 15, 12).getTime();
const ME = 'account-a';

const record: PlusRecord = {
  status: 'active',
  since: NOW - 40 * DAY,
  expires_at: NOW + 20 * DAY,
  will_renew: true,
  store: 'APP_STORE',
  updated_at: NOW - 10 * DAY,
};

const storeState: PlusStoreState = {
  accountID: ME,
  isActive: true,
  status: 'active',
  expiresAt: NOW + 20 * DAY,
  willRenew: true,
  store: 'APP_STORE',
  updatedAt: NOW,
};

function getState(input: Partial<PlusStateInput>) {
  return getPlusState({
    serverRecord: undefined,
    storeState: undefined,
    now: NOW,
    accountID: ME,
    isLoaded: true,
    ...input,
  });
}

describe('hasPlus, by the server alone', () => {
  it.each(['active', 'cancelled', 'grace_period', 'paused'] as const)(
    'is true for %s until the end and three days more',
    status => {
      const at = (expires_at: number) =>
        hasPlus({...record, status, expires_at}, NOW);
      expect(at(NOW + DAY)).toBe(true);
      expect(at(NOW - 3 * DAY + 1)).toBe(true);
      expect(at(NOW - 3 * DAY)).toBe(false);
    },
  );

  it('is false for expired, whatever the end says', () => {
    expect(hasPlus({...record, status: 'expired'}, NOW)).toBe(false);
    expect(hasPlus({...record, status: 'expired', never_ends: true}, NOW)).toBe(
      false,
    );
  });

  it('is true for a gift that never ends', () => {
    const gift = {...record, expires_at: undefined};
    expect(hasPlus({...gift, never_ends: true}, NOW)).toBe(true);
    // Neither an end nor "never": nothing to go by.
    expect(hasPlus(gift, NOW)).toBe(false);
  });

  it.each<[unknown]>([
    [undefined],
    [null],
    [''],
    ['active'],
    [7],
    [[]],
    [{}],
    [{status: 1, never_ends: true}],
    [{status: 'active', expires_at: '2030-01-01'}],
    [{status: 'active', expires_at: Number.NaN}],
    [{status: 'active', never_ends: 'true'}],
  ])('is false for %j', value => {
    expect(hasPlus(value, NOW)).toBe(false);
  });
});

describe('getPlusState', () => {
  it('says nobody has it when nobody says so', () => {
    expect(getState({})).toEqual({
      isKnown: true,
      hasPlus: false,
      hasServerPlus: false,
      status: 'none',
      neverEnds: false,
      willRenew: false,
    });
  });

  it("doesn't know before the server has answered, except a yes", () => {
    expect(getState({isLoaded: false})).toMatchObject({
      isKnown: false,
      hasPlus: false,
    });
    expect(getState({isLoaded: false, serverRecord: record}).isKnown).toBe(
      true,
    );
    expect(getState({isLoaded: false, storeState}).isKnown).toBe(true);
  });

  it("goes by the server's record", () => {
    expect(getState({serverRecord: record})).toEqual({
      isKnown: true,
      hasPlus: true,
      hasServerPlus: true,
      status: 'active',
      endsAt: record.expires_at,
      neverEnds: false,
      willRenew: true,
      store: 'APP_STORE',
      paidIn: 'APP_STORE',
    });
  });

  it('believes the store before the server has heard', () => {
    expect(
      getState({storeState: {...storeState, status: 'trial'}}),
    ).toMatchObject({hasPlus: true, hasServerPlus: false, status: 'trial'});
  });

  it('never lets the store take anything away', () => {
    expect(
      getState({
        serverRecord: record,
        storeState: {accountID: ME, isActive: false, updatedAt: NOW},
      }),
    ).toMatchObject({hasPlus: true, status: 'active'});
  });

  it('ignores what the store said about another account', () => {
    const state = {serverRecord: undefined, storeState};
    expect(getState({...state, accountID: 'account-b'}).hasPlus).toBe(false);
    expect(getState({...state, accountID: null}).hasPlus).toBe(false);
    expect(getState({...state, accountID: undefined}).hasPlus).toBe(false);
  });

  it('gives the store the same three days', () => {
    const at = (expiresAt: number) =>
      getState({storeState: {...storeState, expiresAt}}).hasPlus;
    expect(at(NOW - 2 * DAY)).toBe(true);
    expect(at(NOW - 3 * DAY)).toBe(false);
  });

  it('hears of a cancellation from the store first', () => {
    expect(
      getState({
        serverRecord: record,
        storeState: {
          ...storeState,
          expiresAt: NOW + 20 * DAY - HOUR,
          status: 'cancelled',
          willRenew: false,
        },
      }),
    ).toMatchObject({hasPlus: true, status: 'cancelled', willRenew: false});
  });

  it('shows the one that lasts longer when they are two', () => {
    const later = NOW + 90 * DAY;
    expect(
      getState({
        serverRecord: {...record, expires_at: later, store: 'PLAY_STORE'},
        storeState,
      }),
    ).toMatchObject({endsAt: later, store: 'PLAY_STORE'});
    expect(
      getState({
        serverRecord: {...record, never_ends: true, store: 'KIROKU'},
        storeState,
      }),
    ).toMatchObject({neverEnds: true, store: 'KIROKU'});
    expect(
      getState({
        serverRecord: record,
        storeState: {...storeState, neverEnds: true, expiresAt: undefined},
      }),
    ).toMatchObject({neverEnds: true, hasServerPlus: true});
  });

  it('tells somebody whose Plus ended when that was', () => {
    const expires_at = NOW - 10 * DAY;
    // The news of the end can get lost, so an old "active" is over as well.
    // Also when the news of the end got lost. A cancelled one can be bought again.
    (['expired', 'active', 'cancelled'] as const).forEach(status =>
      expect(
        getState({serverRecord: {...record, status, expires_at}}),
      ).toMatchObject({
        hasPlus: false,
        status: 'expired',
        endsAt: expires_at,
        willRenew: false,
      }),
    );
  });

  it('keeps showing a subscription that the store may bring back', () => {
    const expires_at = NOW - 10 * DAY;
    (['grace_period', 'paused'] as const).forEach(status => {
      const state = getState({serverRecord: {...record, status, expires_at}});
      expect(state).toMatchObject({hasPlus: false, status, willRenew: false});
      expect(hasSubscription(state)).toBe(true);
      // There's nothing to end about a gift.
      const gift = {...record, status, expires_at, store: 'KIROKU'};
      expect(getState({serverRecord: gift}).status).toBe('expired');
    });
  });

  it.each<[unknown]>([
    [null],
    ['plus'],
    [3],
    [[]],
    [{accountID: ME}],
    [{accountID: ME, isActive: 1}],
  ])('takes %j from the store for nothing', value => {
    expect(getState({storeState: value}).hasPlus).toBe(false);
  });

  it("takes a status it doesn't know for active", () => {
    expect(
      getState({serverRecord: {...record, status: 'something_new'}}),
    ).toMatchObject({hasPlus: true, status: 'active'});
  });

  it('plays whoever a tester wants to be', () => {
    const play = (override: PlusStateInput['override']) =>
      getState({serverRecord: record, override, isLoaded: false});
    expect(play('free')).toMatchObject({
      isKnown: true,
      hasPlus: false,
      status: 'none',
    });
    expect(play('plus')).toMatchObject({hasServerPlus: true, status: 'active'});
    expect(play('grace_period')).toMatchObject({
      hasPlus: true,
      status: 'grace_period',
    });
    expect(play('expired')).toMatchObject({hasPlus: false, status: 'expired'});
  });
});

describe('hasSubscription', () => {
  it('is for whoever has Plus or may get it back, and for no one else', () => {
    const over = {expires_at: NOW - 10 * DAY};
    const has = (change: Partial<PlusRecord>) =>
      hasSubscription(getState({serverRecord: {...record, ...change}}));
    expect(has({})).toBe(true);
    expect(has({store: 'KIROKU', never_ends: true})).toBe(true);
    expect(has({...over, status: 'grace_period'})).toBe(true);
    expect(has({...over, status: 'active'})).toBe(false);
    expect(has({...over, status: 'cancelled'})).toBe(false);
    expect(has({status: 'expired'})).toBe(false);
    expect(hasSubscription(getState({}))).toBe(false);
  });
});

describe('the store that may still charge', () => {
  const paidIn = (
    change: Partial<PlusRecord>,
    input: Partial<PlusStateInput> = {},
  ) => getState({serverRecord: {...record, ...change}, ...input}).paidIn;

  it('is known until the subscription is called over', () => {
    const over = {expires_at: NOW - 10 * DAY};
    expect(paidIn({store: 'PLAY_STORE'})).toBe('PLAY_STORE');
    // No news of its end isn't its end.
    expect(paidIn({...over, status: 'active'})).toBe('APP_STORE');
    expect(paidIn({...over, status: 'grace_period'})).toBe('APP_STORE');
    expect(paidIn({...over, status: 'expired'})).toBeUndefined();
    // Nobody charges again for one that was cancelled.
    expect(paidIn({status: 'cancelled'})).toBe('APP_STORE');
    expect(paidIn({...over, status: 'cancelled'})).toBeUndefined();
    expect(paidIn({store: undefined})).toBe('UNKNOWN_STORE');
  });

  it('is nobody for a gift, unless they pay besides', () => {
    const gift = {never_ends: true} as const;
    expect(paidIn({...gift, store: 'KIROKU'})).toBeUndefined();
    expect(paidIn({...gift, store: 'PROMOTIONAL'})).toBeUndefined();
    expect(paidIn({...gift, store: 'KIROKU'}, {storeState})).toBe('APP_STORE');
  });

  it("goes by this phone's store before the server has heard", () => {
    expect(getState({storeState}).paidIn).toBe('APP_STORE');
    expect(getState({storeState, accountID: 'account-b'}).paidIn).toBe(
      undefined,
    );
    expect(getState({}).paidIn).toBeUndefined();
  });
});

it('lets a screen take silence for a no only without a connection', () => {
  const unknown = getState({isLoaded: false});
  expect(isSettled(unknown, false)).toBe(false);
  expect(isSettled(unknown, true)).toBe(true);
  expect(isSettled(getState({}), false)).toBe(true);
  // A yes that was stored holds without one.
  const stored = getState({isLoaded: false, serverRecord: record});
  expect(isSettled(stored, true)).toBe(true);
  expect(stored.hasPlus).toBe(true);
});
