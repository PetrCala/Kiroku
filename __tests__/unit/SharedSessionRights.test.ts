/**
 * Who may do what in a shared session (Sessions v2 W6b, RFC §5.2 and §6), and
 * which live shared session a join would make the user leave.
 */
import {
  canClaimSharedEntry,
  canDeclineSharedEntry,
  canDeleteSharedEntry,
  canEditSharedEntry,
  getClaimableEntries,
  getHostSuccessors,
  getRoundTargets,
  getSharedSessionToLeave,
  isActiveSessionMember,
  isPendingRemoval,
} from '@libs/SharedSessionRights';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  SessionEntry,
  SessionMember,
  SharedSession,
} from '@src/types/onyx';

const HOST = 'host';
const SAM = 'sam';
const KIM = 'kim';
const GONE = 'gone';
const INVITED = 'invited';

function entry(overrides: Partial<SessionEntry> = {}): SessionEntry {
  return {
    ts: 1000,
    key: 'beer',
    count: 1,
    source: 'phone',
    author_uid: SAM,
    target_uid: KIM,
    created_at: 1000,
    ...overrides,
  };
}

function shared(
  overrides: Partial<SharedSession> = {},
  members: Record<string, Partial<SessionMember>> = {},
): SharedSession {
  return {
    ongoing: true,
    admin_uid: HOST,
    members: {
      [KIM]: {role: 'member', status: 'active', joined_at: 3},
      [SAM]: {role: 'member', status: 'active', joined_at: 2},
      [HOST]: {role: 'admin', status: 'active', joined_at: 1},
      [GONE]: {role: 'member', status: 'left', joined_at: 1},
      [INVITED]: {role: 'member', status: 'invited'},
      ...members,
    },
    ...overrides,
  } as SharedSession;
}

const drink = entry();
const tableDrink = entry({target_uid: CONST.SHARED_SESSION.UNCLAIMED_TARGET});

describe('membership', () => {
  it('counts only people who are in it now', () => {
    const uids = [HOST, SAM, GONE, INVITED, 'stranger', undefined];
    expect(uids.map(uid => isActiveSessionMember(shared(), uid))).toEqual([
      true,
      true,
      false,
      false,
      false,
      false,
    ]);
    expect(isActiveSessionMember(undefined, SAM)).toBe(false);
  });

  it('keeps someone on their way out in until the server has confirmed it', () => {
    const session = shared(
      {},
      {
        [SAM]: {role: 'member', status: 'active', pending_removal: true},
      },
    );
    expect(isPendingRemoval(session, SAM)).toBe(true);
    expect(isActiveSessionMember(session, SAM)).toBe(true);
    expect(isPendingRemoval(session, KIM)).toBe(false);
  });
});

describe('who may change a drink', () => {
  const who = [SAM, KIM, HOST, GONE];

  it('lets whoever logged it and whoever it is for edit it, not the host', () => {
    expect(who.map(uid => canEditSharedEntry(shared(), drink, uid))).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });

  it('lets the host delete it as well', () => {
    expect(who.map(uid => canDeleteSharedEntry(shared(), drink, uid))).toEqual([
      true,
      true,
      true,
      false,
    ]);
  });

  it('lets only whoever it is for hand it back', () => {
    expect(who.map(uid => canDeclineSharedEntry(shared(), drink, uid))).toEqual(
      [false, true, false, false],
    );
  });

  it('lets every member take one nobody has claimed, also after the end', () => {
    const ended = shared({ongoing: false});
    expect(who.map(uid => canClaimSharedEntry(ended, tableDrink, uid))).toEqual(
      [true, true, true, false],
    );
    expect(canClaimSharedEntry(ended, drink, HOST)).toBe(false);
  });

  it('leaves a deleted drink to nobody', () => {
    const deleted = entry({deleted: true});
    expect(canEditSharedEntry(shared(), deleted, KIM)).toBe(false);
    expect(canDeleteSharedEntry(shared(), deleted, HOST)).toBe(false);
    expect(canDeclineSharedEntry(shared(), deleted, KIM)).toBe(false);
    expect(
      canClaimSharedEntry(
        shared(),
        entry({target_uid: tableDrink.target_uid, deleted: true}),
        KIM,
      ),
    ).toBe(false);
  });

  it('gives nothing to someone on their way out', () => {
    const session = shared(
      {},
      {
        [KIM]: {role: 'member', status: 'active', pending_removal: true},
      },
    );
    expect(canEditSharedEntry(session, drink, KIM)).toBe(false);
    expect(canClaimSharedEntry(session, tableDrink, KIM)).toBe(false);
  });
});

describe('getClaimableEntries', () => {
  it('lists the drinks nobody has, oldest first', () => {
    const session = shared({
      entries: {
        late: {...tableDrink, ts: 3000},
        theirs: drink,
        deleted: entry({
          target_uid: tableDrink.target_uid,
          deleted: true,
        }),
        early: {...tableDrink, ts: 2000, declined: true},
      },
    });
    expect(getClaimableEntries(session, SAM).map(({id}) => id)).toEqual([
      'early',
      'late',
    ]);
    expect(getClaimableEntries(session, GONE)).toEqual([]);
    expect(getClaimableEntries(undefined, SAM)).toEqual([]);
  });
});

describe('getRoundTargets', () => {
  it('is everyone in the session now, without whoever is leaving', () => {
    expect(getRoundTargets(shared())).toEqual([HOST, SAM, KIM]);
    expect(
      getRoundTargets(
        shared(
          {},
          {
            [SAM]: {role: 'member', status: 'active', pending_removal: true},
          },
        ),
      ),
    ).toEqual([HOST, KIM]);
  });
});

describe('getHostSuccessors', () => {
  it('is everyone else in the session, the longest-standing first', () => {
    expect(getHostSuccessors(shared(), HOST)).toEqual([SAM, KIM]);
  });

  it('goes by who has been there longest, not by who was host before', () => {
    // Kim handed the session to Sam: the list the members screen shows would
    // put Sam first, and the server would still pick Kim.
    const handedOn = shared(
      {admin_uid: HOST},
      {
        [KIM]: {role: 'member', status: 'active', joined_at: 1},
        [SAM]: {role: 'member', status: 'active', joined_at: 2},
        [HOST]: {role: 'admin', status: 'active', joined_at: 3},
      },
    );
    expect(getHostSuccessors(handedOn, HOST)).toEqual([KIM, SAM]);
  });

  it('leaves out whoever is on their way out', () => {
    const leaving = shared(
      {},
      {
        [SAM]: {
          role: 'member',
          status: 'active',
          joined_at: 2,
          pending_removal: true,
        },
      },
    );
    expect(getHostSuccessors(leaving, HOST)).toEqual([KIM]);
  });

  it('is nobody for the last one there', () => {
    const alone = shared(
      {},
      {
        [SAM]: {role: 'member', status: 'left', joined_at: 2},
        [KIM]: {role: 'member', status: 'removed', joined_at: 3},
      },
    );
    expect(getHostSuccessors(alone, HOST)).toEqual([]);
  });
});

describe('getSharedSessionToLeave', () => {
  function stored(overrides: Partial<DrinkingSession> = {}): DrinkingSession {
    return {
      start_time: 1000,
      end_time: 1000,
      ongoing: true,
      shared: true,
      ...overrides,
    };
  }
  const key = (id: string) =>
    `${ONYXKEYS.COLLECTION.SHARED_SESSION}${id}` as const;

  it('is the live shared session the user is in, never the one being joined', () => {
    const sessions = {a: stored()};
    expect(
      getSharedSessionToLeave(sessions, {[key('a')]: shared()}, SAM),
    ).toMatchObject({sessionId: 'a'});
    expect(
      getSharedSessionToLeave(sessions, {[key('a')]: shared()}, SAM, 'a'),
    ).toBeUndefined();
  });

  it('is found before its document has arrived, without a host name', () => {
    expect(getSharedSessionToLeave({a: stored()}, {}, SAM)).toEqual({
      sessionId: 'a',
      hostName: undefined,
    });
  });

  it('skips a solo session, an ended one and one they are out of', () => {
    const sessions = {
      solo: stored({shared: undefined}),
      ended: stored({ongoing: false}),
      left: stored({member_status: 'left'}),
      closed: stored(),
      removed: stored(),
    };
    expect(
      getSharedSessionToLeave(
        sessions,
        {
          [key('closed')]: shared({ongoing: false}),
          [key('removed')]: shared(
            {},
            {
              [SAM]: {role: 'member', status: 'removed'},
            },
          ),
        },
        SAM,
      ),
    ).toBeUndefined();
  });

  it('is the one that started last when there are two', () => {
    expect(
      getSharedSessionToLeave(
        {a: stored(), b: stored({start_time: 2000})},
        {},
        SAM,
      )?.sessionId,
    ).toBe('b');
  });

  it('knows nothing without the sessions or the user', () => {
    expect(getSharedSessionToLeave(undefined, {}, SAM)).toBeUndefined();
    expect(getSharedSessionToLeave({a: stored()}, {}, null)).toBeUndefined();
  });
});
