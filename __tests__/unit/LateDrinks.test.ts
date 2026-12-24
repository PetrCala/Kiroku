/**
 * Which refused drinks are the user's to keep (Sessions v2 W6b, RFC §6). Saving
 * them, end to end, is in `actions/SharedSessionOps.test.ts`.
 */
import {getLateDrinkOffer, getLateDrinkRefusals} from '@libs/LateDrinks';
import CONST from '@src/CONST';
import type {SessionOpRejection, SessionOpRejectionList} from '@src/types/onyx';

const ME = 'me';
const SAM = 'sam';
const {ADD_ENTRY, ADD_ROUND, CLAIM_ENTRY, EDIT_ENTRY} = CONST.SESSION_OP.TYPE;
const CODE = CONST.SHARED_SESSION.OP_ERROR_CODE;

const beer = {ts: 2000, key: 'beer', count: 1, source: 'phone'};

function refused(
  overrides: Partial<SessionOpRejection> = {},
): SessionOpRejection {
  return {
    sessionId: 's1',
    type: ADD_ENTRY,
    status: 422,
    code: CODE.OUTSIDE_WINDOW,
    message: 'No',
    payload: {entryId: 'e1', ...beer},
    at: 1000,
    ...overrides,
  };
}

const offerOf = (rejections: SessionOpRejectionList | undefined) =>
  getLateDrinkOffer(rejections, ME);

describe('getLateDrinkOffer', () => {
  it('has the drinks of one session, oldest first', () => {
    const offer = offerOf({
      second: refused({at: 2000}),
      first: refused({
        payload: {entryId: 'e2', ...beer, key: 'wine', ts: 1000, abv: 0.12},
      }),
      elsewhere: refused({sessionId: 's2', at: 3000}),
    });
    expect(offer).toEqual({
      sessionId: 's1',
      opIds: ['first', 'second'],
      drinks: [
        {ts: 1000, key: 'wine', count: 1, source: 'phone', abv: 0.12},
        {ts: 2000, key: 'beer', count: 1, source: 'phone'},
      ],
    });
  });

  it("has the user's own drink of a round, and nobody else's", () => {
    const offer = offerOf({
      op: refused({
        type: ADD_ROUND,
        payload: {
          round_id: 'r',
          ...beer,
          count: 2,
          entries: {a: ME, b: SAM, c: 'unclaimed'},
        },
      }),
    });
    expect(offer?.drinks).toEqual([
      {ts: 2000, key: 'beer', count: 2, source: 'phone'},
    ]);
  });

  it('has a drink as the user last left it, edits the server refused too', () => {
    const offer = offerOf({
      add: refused(),
      edit: refused({
        type: EDIT_ENTRY,
        code: CODE.NO_ENTRY,
        payload: {entryId: 'e1', count: 3},
        at: 2000,
      }),
    });
    expect(offer?.opIds).toEqual(['add', 'edit']);
    expect(offer?.drinks).toMatchObject([{key: 'beer', count: 3, ts: 2000}]);
  });

  it.each([
    [
      'a drink that was for nobody',
      refused({payload: {entryId: 'e', ...beer, target_uid: 'unclaimed'}}),
    ],
    ['a time that was moved', refused({type: EDIT_ENTRY})],
    ['a lost claim', refused({type: CLAIM_ENTRY, code: CODE.ALREADY_CLAIMED})],
    ['a drink refused for another reason', refused({code: CODE.NOT_MEMBER})],
    [
      'an edit of a drink that is gone',
      refused({type: EDIT_ENTRY, code: CODE.NO_ENTRY}),
    ],
  ])('leaves out %s', (_name, rejection) => {
    expect(offerOf({op: rejection})).toBeUndefined();
    expect(getLateDrinkRefusals({op: rejection})).toEqual([]);
  });

  it('is nothing without refusals or without a user', () => {
    expect(offerOf(undefined)).toBeUndefined();
    expect(getLateDrinkOffer({op: refused()}, undefined)).toBeUndefined();
  });
});
