/**
 * Which refused drinks are the user's to keep (Sessions v2 W6b, RFC §6). What
 * a refusal leaves on record, and saving the drinks, end to end, is in
 * `actions/SharedSessionOps.test.ts`.
 */
import {
  getLateDrinkOffer,
  getOwnLateDrinks,
  isLateDrinkRefusal,
} from '@libs/LateDrinks';
import CONST from '@src/CONST';
import type {SessionOpRejection} from '@src/types/onyx';
import type {SessionEntry} from '@src/types/onyx/SessionEntries';

const ME = 'me';
const SAM = 'sam';
const {ADD_ENTRY, ADD_ROUND, EDIT_ENTRY} = CONST.SESSION_OP.TYPE;
const {UNCLAIMED_TARGET} = CONST.SHARED_SESSION;

const beer = {
  ts: 2000,
  key: 'beer' as const,
  count: 1,
  source: CONST.SESSION.ENTRY_SOURCE.PHONE,
};

function entry(overrides: Partial<SessionEntry> = {}): SessionEntry {
  return {
    ...beer,
    author_uid: ME,
    target_uid: ME,
    created_at: 2000,
    ...overrides,
  };
}

describe('getOwnLateDrinks', () => {
  const single = {type: ADD_ENTRY, payload: {entryId: 'e', ...beer}};
  const round = {
    type: ADD_ROUND,
    payload: {
      round_id: 'r',
      ...beer,
      entries: {a: ME, b: SAM, c: UNCLAIMED_TARGET},
    },
  };

  it('has a drink the user logged for themselves, and theirs of a round', () => {
    expect(getOwnLateDrinks(single, ME, [{e: entry()}])).toEqual({e: beer});
    const entries = {
      a: entry(),
      b: entry({target_uid: SAM}),
      c: entry({target_uid: UNCLAIMED_TARGET}),
    };
    expect(getOwnLateDrinks(round, ME, [entries])).toEqual({a: beer});
  });

  it('has them as they stand on this device', () => {
    const op = {...single, payload: {...single.payload, volume_ml: 500}};
    expect(
      getOwnLateDrinks(op, ME, [{e: entry({count: 3, abv: 0.12})}]),
    ).toEqual({e: {...beer, count: 3, abv: 0.12}});
    // An edit of one's own drink is in the live session only.
    expect(
      getOwnLateDrinks(single, ME, [{e: entry()}, {e: entry({count: 3})}]),
    ).toEqual({e: {...beer, count: 3}});
  });

  it('has a drink the user claimed since, and none they handed on or removed', () => {
    expect(
      getOwnLateDrinks(round, ME, [
        {a: entry({target_uid: UNCLAIMED_TARGET, declined: true}), c: entry()},
      ]),
    ).toEqual({c: beer});
    expect(getOwnLateDrinks(single, ME, [{e: entry({deleted: true})}])).toEqual(
      {},
    );
    // The live session can be a tap ahead of the shared one.
    expect(
      getOwnLateDrinks(single, ME, [{e: entry()}, {e: entry({deleted: true})}]),
    ).toEqual({});
  });

  it('goes by the op when this device no longer has the drink', () => {
    expect(getOwnLateDrinks(single, ME, [undefined, {}])).toEqual({e: beer});
    expect(getOwnLateDrinks(round, ME, [{}])).toEqual({a: beer});
    const free = {...single.payload, target_uid: UNCLAIMED_TARGET};
    expect(getOwnLateDrinks({...single, payload: free}, ME, [])).toEqual({});
  });

  it('has nothing for an op that adds none, or without a user', () => {
    expect(
      getOwnLateDrinks({...single, type: EDIT_ENTRY}, ME, [{e: entry()}]),
    ).toEqual({});
    expect(getOwnLateDrinks(single, undefined, [{e: entry()}])).toEqual({});
  });
});

describe('getLateDrinkOffer', () => {
  function refused(
    overrides: Partial<SessionOpRejection> = {},
  ): SessionOpRejection {
    return {
      sessionId: 's1',
      type: ADD_ENTRY,
      status: 422,
      code: CONST.SHARED_SESSION.OP_ERROR_CODE.OUTSIDE_WINDOW,
      message: 'No',
      late_drinks: {e1: beer},
      at: 1000,
      ...overrides,
    };
  }

  it('has the drinks of one session, oldest first', () => {
    const wine = {...beer, key: 'wine' as const, ts: 1000};
    expect(
      getLateDrinkOffer({
        second: refused({at: 2000}),
        first: refused({late_drinks: {e2: wine}}),
        elsewhere: refused({sessionId: 's2', at: 3000}),
      }),
    ).toEqual({
      sessionId: 's1',
      opIds: ['first', 'second'],
      drinks: [wine, beer],
    });
  });

  it('passes over refusals that left no drink of the user behind', () => {
    const nobodys = refused({late_drinks: undefined, at: 1});
    expect(isLateDrinkRefusal(nobodys)).toBe(false);
    expect(getLateDrinkOffer({nobodys})).toBeUndefined();
    expect(getLateDrinkOffer({nobodys, op: refused()})?.opIds).toEqual(['op']);
    expect(getLateDrinkOffer(undefined)).toBeUndefined();
  });
});
