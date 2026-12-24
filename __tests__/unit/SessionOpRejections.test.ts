/**
 * What a refused session op takes back and what it leaves on record (Sessions
 * v2 W6b). The end-to-end cases are in `actions/SharedSessionOps.test.ts`; here
 * are the rules by themselves: an undo takes back only what is still the op's
 * own, and a record is kept only of a refusal the user can make sense of.
 */
import Onyx from 'react-native-onyx';
import type {OnyxUpdate} from 'react-native-onyx';
import {WRITE_COMMANDS} from '@libs/API/types';
import HttpsError from '@libs/Errors/HttpsError';
import {
  buildRollbackUpdates,
  getRemainingUndo,
  prepareRollback,
} from '@libs/SessionOpRejections';
import type {HeldData} from '@libs/SessionOpRejections';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  SessionOpRejection,
  SharedSession,
} from '@src/types/onyx';
import type OnyxRequest from '@src/types/onyx/Request';

jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: 'me'}}),
}));

const SESSION_ID = '-Nshared';
const SHARED_KEY =
  `${ONYXKEYS.COLLECTION.SHARED_SESSION}${SESSION_ID}` as const;
const NOW = 1_700_000_000_000;
const OP = CONST.SESSION_OP.TYPE;
const CODE = CONST.SHARED_SESSION.OP_ERROR_CODE;

const shared = {
  name: 'New',
  admin_uid: 'me',
  members: {me: {role: 'admin', status: 'active'}},
} as unknown as SharedSession;

function held(overrides: Partial<HeldData> = {}): HeldData {
  return {
    userID: 'me',
    sharedSessions: {[SHARED_KEY]: shared},
    liveSession: undefined,
    storedSessions: undefined,
    rejections: undefined,
    refusedEntryIds: new Set(),
    waitingClaims: new Set(),
    ...overrides,
  };
}

function merge(key: string, value: unknown): OnyxUpdate {
  return {onyxMethod: Onyx.METHOD.MERGE, key, value} as OnyxUpdate;
}

function request(
  type: string,
  {failure, wrote = []}: {failure: OnyxUpdate[]; wrote?: OnyxUpdate[]},
): OnyxRequest {
  return {
    command: WRITE_COMMANDS.SESSION_OP,
    data: {sessionId: SESSION_ID, opId: 'op1', type, payload: {name: 'New'}},
    failureData: failure,
    rebaseData: wrote,
  };
}

function refusal(status: number, data?: Record<string, unknown>): HttpsError {
  return new HttpsError({message: 'Refused', status: String(status), data});
}

/** The record among the updates of a rollback. */
function recordOf(updates: OnyxUpdate[]): SessionOpRejection | undefined {
  const update = updates.find(
    ({key}) => key === ONYXKEYS.SESSION_OP_REJECTIONS,
  );
  return (update?.value as Record<string, SessionOpRejection> | undefined)?.op1;
}

describe('getRemainingUndo', () => {
  it('takes back what is still as the op left it', () => {
    expect(
      getRemainingUndo({count: 1, key: 'beer'}, {count: 2, key: 'wine'}, [
        {count: 2, key: 'wine'},
      ]),
    ).toEqual({count: 1, key: 'beer'});
  });

  it('leaves alone what someone has changed since, field by field', () => {
    expect(
      getRemainingUndo({count: 1, key: 'beer'}, {count: 5, key: 'wine'}, [
        {count: 2, key: 'wine'},
      ]),
    ).toEqual({key: 'beer'});
    expect(
      getRemainingUndo({count: 1}, {count: 5}, [{count: 2}]),
    ).toBeUndefined();
  });

  it('counts a value from any of the edits folded into the op', () => {
    expect(
      getRemainingUndo({count: 1}, {count: 3}, [{count: 2}, {count: 3}]),
    ).toEqual({count: 1});
  });

  it('reads a merged null as a field that is gone', () => {
    expect(
      getRemainingUndo({declined: true}, {target_uid: 'me'}, [
        {declined: null, target_uid: 'me'},
      ]),
    ).toEqual({declined: true});
  });

  it('removes a drink the op added, whatever was done to it since', () => {
    expect(
      getRemainingUndo({drink: null}, {drink: {count: 4, target_uid: 'sam'}}, [
        {drink: {count: 1, target_uid: 'me'}},
      ]),
    ).toEqual({drink: null});
  });

  it('builds nothing on top of a parent that is gone', () => {
    expect(
      getRemainingUndo({drink: {count: 1}}, {}, [{drink: {count: 2}}]),
    ).toBeUndefined();
  });

  it('is the whole undo when the op does not say what it wrote', () => {
    expect(getRemainingUndo({count: 1}, {count: 9}, [])).toEqual({count: 1});
  });
});

describe('buildRollbackUpdates', () => {
  const rename = request(OP.RENAME, {
    failure: [merge(SHARED_KEY, {name: 'Old'})],
    wrote: [merge(SHARED_KEY, {name: 'New'})],
  });

  it('undoes the change and records the refusal with everything the server said', () => {
    const window = {start: 1, end: 2};
    const updates = buildRollbackUpdates(
      rename,
      refusal(422, {
        code: CODE.OUTSIDE_WINDOW,
        message: 'Too late',
        window,
        claimed_by: 'sam',
      }),
      held(),
      NOW,
    );
    expect(updates[0]).toEqual(merge(SHARED_KEY, {name: 'Old'}));
    expect(recordOf(updates)).toEqual({
      sessionId: SESSION_ID,
      type: OP.RENAME,
      status: 422,
      code: CODE.OUTSIDE_WINDOW,
      message: 'Too late',
      window,
      claimed_by: 'sam',
      payload: {name: 'New'},
      at: NOW,
    });
  });

  it('records a refusal without a readable body, and leaves out what it cannot use', () => {
    expect(
      recordOf(buildRollbackUpdates(rename, refusal(460), held(), NOW)),
    ).toEqual({
      sessionId: SESSION_ID,
      type: OP.RENAME,
      status: 460,
      message: 'Refused',
      payload: {name: 'New'},
      at: NOW,
    });
    expect(
      recordOf(
        buildRollbackUpdates(
          rename,
          refusal(422, {code: 'brand_new', window: {start: 'x'}, message: 7}),
          held(),
          NOW,
        ),
      ),
    ).toEqual({
      sessionId: SESSION_ID,
      type: OP.RENAME,
      status: 422,
      message: 'Refused',
      payload: {name: 'New'},
      at: NOW,
    });
  });

  it.each([400, 401, 403, 404, 413])(
    'undoes the change without a record on a %s',
    status => {
      expect(
        buildRollbackUpdates(rename, refusal(status), held(), NOW),
      ).toEqual([merge(SHARED_KEY, {name: 'Old'})]);
    },
  );

  it('forgets the records nobody looked at for a day', () => {
    const record = {sessionId: 's', at: NOW} as SessionOpRejection;
    const updates = buildRollbackUpdates(
      rename,
      refusal(460),
      held({
        rejections: {
          old: {...record, at: NOW - 25 * 60 * 60 * 1000},
          recent: {...record, at: NOW - 1000},
        },
      }),
      NOW,
    );
    const {value} = updates.at(-1) as {value: Record<string, unknown>};
    expect(value.old).toBeNull();
    expect(value).not.toHaveProperty('recent');
  });

  it('keeps a drink the user can still save as their own, however old', () => {
    const old = {sessionId: 's', at: NOW - 25 * 60 * 60 * 1000};
    const updates = buildRollbackUpdates(
      rename,
      refusal(460),
      held({
        rejections: {
          late: {
            ...old,
            type: OP.ADD_ENTRY,
            code: CODE.OUTSIDE_WINDOW,
            late_drinks: {e: {ts: 1, key: 'beer', count: 1, source: 'phone'}},
          } as unknown as SessionOpRejection,
          unclaimed: {
            ...old,
            type: OP.ADD_ENTRY,
            code: CODE.OUTSIDE_WINDOW,
            payload: {entryId: 'u', target_uid: 'unclaimed'},
          } as unknown as SessionOpRejection,
        },
      }),
      NOW,
    );
    const {value} = updates.at(-1) as {value: Record<string, unknown>};
    expect(value).not.toHaveProperty('late');
    expect(value.unclaimed).toBeNull();
  });

  it.each([
    [OP.EDIT_ENTRY, []],
    [OP.CLAIM_ENTRY, []],
    [
      OP.DECLINE_ENTRY,
      [
        merge(ONYXKEYS.SESSION_OP_REJECTIONS, {
          add1: {late_drinks: {beer: null}},
        }),
      ],
    ],
  ])(
    'knows a late drink from its record after a restart: %s',
    (type, expected) => {
      const late = {ts: 1, key: 'beer', count: 1, source: 'phone'} as const;
      const op = request(type, {failure: []});
      expect(
        buildRollbackUpdates(
          {...op, data: {...op.data, payload: {entryId: 'beer'}}},
          refusal(CONST.HTTP_STATUS.PERMISSION_DENIED, {code: 'no_entry'}),
          held({
            rejections: {
              add1: {
                sessionId: SESSION_ID,
                type: OP.ADD_ENTRY,
                status: 422,
                code: 'outside_window',
                message: 'Too late',
                at: NOW,
                late_drinks: {beer: late, wine: {...late, key: 'wine'}},
              },
            },
          }),
          NOW,
        ),
      ).toEqual(expected);
    },
  );

  it('writes nothing for a shared session this device no longer holds', () => {
    const updates = buildRollbackUpdates(
      rename,
      refusal(460),
      held({sharedSessions: {}}),
      NOW,
    );
    expect(updates.map(({key}) => key)).toEqual([
      ONYXKEYS.SESSION_OP_REJECTIONS,
    ]);
  });

  it('clears what the op alone put back of a session that is gone', () => {
    const updates = buildRollbackUpdates(
      rename,
      refusal(460),
      held({
        sharedSessions: {[SHARED_KEY]: {name: 'New'} as SharedSession},
      }),
      NOW,
    );
    expect(updates[0]).toEqual({
      onyxMethod: Onyx.METHOD.SET,
      key: SHARED_KEY,
      value: null,
    });
  });

  it('puts a session back into the live buffer only while that is empty', () => {
    const restore = {
      onyxMethod: Onyx.METHOD.SET,
      key: ONYXKEYS.ONGOING_SESSION_DATA,
      value: {id: SESSION_ID},
    } as OnyxUpdate;
    const deleteCopy = request(OP.DELETE_COPY, {failure: [restore]});
    expect(
      buildRollbackUpdates(deleteCopy, refusal(460), held(), NOW)[0],
    ).toEqual(restore);
    expect(
      buildRollbackUpdates(
        deleteCopy,
        refusal(460),
        held({liveSession: {id: 'other'} as DrinkingSession}),
        NOW,
      ),
    ).not.toContainEqual(restore);
  });
});

describe('prepareRollback', () => {
  const failure = [merge(SHARED_KEY, {name: 'Old'})];

  it('leaves every other write to its own failure data', () => {
    const other = {
      ...request(OP.RENAME, {failure}),
      command: WRITE_COMMANDS.UPDATE_SESSION,
    };
    expect(prepareRollback(other, refusal(460))).toBe(failure);
  });
});
