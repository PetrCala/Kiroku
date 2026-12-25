/* eslint-disable @typescript-eslint/naming-convention -- the record has the server's names */

/** Who has Plus (docs/premium.md, 6): the server or this phone's store says so. */
import {getPlusState, hasPlus} from '@libs/Plus/entitlement';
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
    expect(
      getState({serverRecord: {...record, status: 'paused', expires_at}}),
    ).toMatchObject({hasPlus: false, status: 'paused'});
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
