import {fromZonedTime} from 'date-fns-tz';
import {
  getFriendInviteRowStatus,
  getFriendInviteState,
  getMissingInviterIDs,
  getPendingSessionInvites,
  getRemainingInviteSlots,
  getSessionInviteName,
  getSessionInviter,
  getSharedSessionInviteErrorKey,
  summarizeInviteOutcomes,
  toggleInviteSelection,
} from '@libs/SessionInviteUtils';
import CONST from '@src/CONST';
import type {
  SessionInvite,
  SessionMember,
  SharedSession,
  UserDataList,
} from '@src/types/onyx';
import type {SelectedTimezone} from '@src/types/onyx/UserData';

const PRAGUE = 'Europe/Prague' as SelectedTimezone;

const ACTIVE: SessionMember = {
  role: CONST.SESSION.MEMBER_ROLE.MEMBER,
  status: CONST.SESSION.MEMBER_STATUS.ACTIVE,
};
const INVITED: SessionMember = {
  role: CONST.SESSION.MEMBER_ROLE.MEMBER,
  status: CONST.SESSION.MEMBER_STATUS.INVITED,
  invited_by: 'host',
  invited_at: 1,
};

function invite(overrides: Partial<SessionInvite> = {}): SessionInvite {
  return {
    session_id: 'session-1',
    invited_by: 'host',
    invited_at: 1_000,
    ...overrides,
  };
}

function membersOf(
  members: Record<string, SessionMember>,
): Pick<SharedSession, 'members'> {
  return {members};
}

describe('getPendingSessionInvites', () => {
  it('lists nothing when there are no invites', () => {
    expect(getPendingSessionInvites(undefined)).toEqual([]);
    expect(getPendingSessionInvites(null)).toEqual([]);
    expect(getPendingSessionInvites({})).toEqual([]);
  });

  it('puts the newest invite first and keys each by its session id', () => {
    const pending = getPendingSessionInvites({
      older: invite({session_id: 'older', invited_at: 1_000}),
      newer: invite({session_id: 'newer', invited_at: 5_000}),
      middle: invite({session_id: 'middle', invited_at: 3_000}),
    });
    expect(pending.map(entry => entry.sessionId)).toEqual([
      'newer',
      'middle',
      'older',
    ]);
  });

  it('drops removed and half-written records', () => {
    const pending = getPendingSessionInvites({
      removed: null,
      noInviter: {session_id: 'noInviter', invited_at: 1} as SessionInvite,
      kept: invite({session_id: 'kept'}),
    });
    expect(pending.map(entry => entry.sessionId)).toEqual(['kept']);
  });

  it('sorts invites without a time last, in a stable order', () => {
    const pending = getPendingSessionInvites({
      b: {session_id: 'b', invited_by: 'host'} as SessionInvite,
      a: {session_id: 'a', invited_by: 'host'} as SessionInvite,
      timed: invite({session_id: 'timed'}),
    });
    expect(pending.map(entry => entry.sessionId)).toEqual(['timed', 'a', 'b']);
  });
});

describe('getSessionInviter', () => {
  const userDataList = {
    friend: {profile: {display_name: '  Petr ', photo_url: 'https://x/p.png'}},
    blank: {profile: {display_name: ' ', photo_url: ''}},
  } as unknown as UserDataList;

  it('names a known inviter, trimmed, with their avatar', () => {
    expect(getSessionInviter({invited_by: 'friend'}, userDataList)).toEqual({
      userID: 'friend',
      displayName: 'Petr',
      photoUrl: 'https://x/p.png',
    });
  });

  it('leaves a deleted account generic', () => {
    expect(
      getSessionInviter({invited_by: 'deleted_account'}, userDataList),
    ).toEqual({});
  });

  it('leaves an inviter without a profile, or a blank name, unnamed', () => {
    expect(getSessionInviter({invited_by: 'stranger'}, userDataList)).toEqual({
      userID: 'stranger',
      displayName: undefined,
      photoUrl: undefined,
    });
    expect(
      getSessionInviter({invited_by: 'blank'}, userDataList).displayName,
    ).toBeUndefined();
  });
});

describe('getMissingInviterIDs', () => {
  it('asks once for each inviter whose profile is missing, never a deleted account', () => {
    const pending = getPendingSessionInvites({
      a: invite({session_id: 'a', invited_by: 'friend'}),
      b: invite({session_id: 'b', invited_by: 'stranger'}),
      c: invite({session_id: 'c', invited_by: 'stranger'}),
      d: invite({session_id: 'd', invited_by: 'deleted_account'}),
    });
    const userDataList = {
      friend: {profile: {display_name: 'Petr', photo_url: ''}},
    } as unknown as UserDataList;
    expect(getMissingInviterIDs(pending, userDataList)).toEqual(['stranger']);
  });
});

describe('getSessionInviteName', () => {
  // A Friday, 21:30 in Prague.
  const fridayEvening = fromZonedTime('2026-09-18 21:30', PRAGUE).getTime();

  it('uses the name the host typed', () => {
    expect(
      getSessionInviteName(
        {name: '  U Fleků ', invited_at: fridayEvening},
        PRAGUE,
        'en',
      ),
    ).toBe('U Fleků');
  });

  it('falls back to the default name, read off the time of the invite', () => {
    expect(
      getSessionInviteName({invited_at: fridayEvening}, PRAGUE, 'en'),
    ).toBe('Friday evening');
    expect(
      getSessionInviteName(
        {name: ' ', invited_at: fridayEvening},
        PRAGUE,
        'en',
      ),
    ).toBe('Friday evening');
  });

  it('counts the hours after midnight as the night before', () => {
    const saturdayEarly = fromZonedTime('2026-09-19 01:15', PRAGUE).getTime();
    expect(
      getSessionInviteName({invited_at: saturdayEarly}, PRAGUE, 'en'),
    ).toBe('Friday night');
  });
});

describe('getFriendInviteState', () => {
  const shared = membersOf({
    member: ACTIVE,
    pending: INVITED,
    gone: {...ACTIVE, status: CONST.SESSION.MEMBER_STATUS.LEFT},
  });

  it('marks people already in the session or already invited', () => {
    expect(getFriendInviteState('member', shared)).toBe('member');
    expect(getFriendInviteState('pending', shared)).toBe('invited');
  });

  it('lets anyone else be picked, including someone who left', () => {
    expect(getFriendInviteState('gone', shared)).toBe('selectable');
    expect(getFriendInviteState('friend', shared)).toBe('selectable');
    expect(getFriendInviteState('friend', undefined)).toBe('selectable');
  });
});

describe('getRemainingInviteSlots', () => {
  it('leaves room for everyone but the owner of a session that is still solo', () => {
    expect(getRemainingInviteSlots(undefined)).toBe(
      CONST.SHARED_SESSION.MAX_MEMBERS - 1,
    );
  });

  it('counts active members and pending invites, not those who left', () => {
    const shared = membersOf({
      host: {...ACTIVE, role: CONST.SESSION.MEMBER_ROLE.ADMIN},
      member: ACTIVE,
      pending: INVITED,
      gone: {...ACTIVE, status: CONST.SESSION.MEMBER_STATUS.REMOVED},
    });
    expect(getRemainingInviteSlots(shared)).toBe(
      CONST.SHARED_SESSION.MAX_MEMBERS - 3,
    );
  });

  it('never goes below zero', () => {
    const members: Record<string, SessionMember> = {};
    for (let i = 0; i < CONST.SHARED_SESSION.MAX_MEMBERS + 2; i++) {
      members[`m${i}`] = ACTIVE;
    }
    expect(getRemainingInviteSlots(membersOf(members))).toBe(0);
  });
});

describe('toggleInviteSelection', () => {
  it('adds and removes a friend', () => {
    expect(toggleInviteSelection([], 'a', 5)).toEqual(['a']);
    expect(toggleInviteSelection(['a', 'b'], 'a', 5)).toEqual(['b']);
  });

  it('stops adding at the limit but still lets a friend be dropped', () => {
    expect(toggleInviteSelection(['a', 'b'], 'c', 2)).toEqual(['a', 'b']);
    expect(toggleInviteSelection(['a', 'b'], 'b', 2)).toEqual(['a']);
    expect(toggleInviteSelection([], 'a', 0)).toEqual([]);
  });
});

describe('summarizeInviteOutcomes', () => {
  it('counts who was invited now and who could not be', () => {
    expect(
      summarizeInviteOutcomes({
        a: CONST.SHARED_SESSION.INVITE_OUTCOME.INVITED,
        b: CONST.SHARED_SESSION.INVITE_OUTCOME.INVITED,
        c: CONST.SHARED_SESSION.INVITE_OUTCOME.ALREADY_INVITED,
        d: CONST.SHARED_SESSION.INVITE_OUTCOME.ALREADY_MEMBER,
        e: CONST.SHARED_SESSION.INVITE_OUTCOME.UNABLE,
      }),
    ).toEqual({invited: 2, unable: 1});
  });
});

describe('getFriendInviteRowStatus', () => {
  const OUTCOME = CONST.SHARED_SESSION.INVITE_OUTCOME;

  it('lets a friend with no history be picked', () => {
    expect(getFriendInviteRowStatus('selectable', undefined)).toBe(
      'selectable',
    );
  });

  it('shows each answer of the last send', () => {
    expect(getFriendInviteRowStatus('selectable', OUTCOME.INVITED)).toBe(
      'invited_now',
    );
    expect(
      getFriendInviteRowStatus('selectable', OUTCOME.ALREADY_INVITED),
    ).toBe('already_invited');
    expect(getFriendInviteRowStatus('selectable', OUTCOME.ALREADY_MEMBER)).toBe(
      'member',
    );
    expect(getFriendInviteRowStatus('selectable', OUTCOME.UNABLE)).toBe(
      'unable',
    );
  });

  it('keeps "invited just now" once the member list catches up', () => {
    expect(getFriendInviteRowStatus('invited', OUTCOME.INVITED)).toBe(
      'invited_now',
    );
  });

  it('lets joining the session win over any earlier answer', () => {
    expect(getFriendInviteRowStatus('member', OUTCOME.INVITED)).toBe('member');
    expect(getFriendInviteRowStatus('member', OUTCOME.UNABLE)).toBe('member');
  });

  it('shows a pending invite over an earlier refusal', () => {
    expect(getFriendInviteRowStatus('invited', OUTCOME.UNABLE)).toBe('invited');
    expect(getFriendInviteRowStatus('invited', undefined)).toBe('invited');
  });
});

describe('getSharedSessionInviteErrorKey', () => {
  it('says the session is full or over for a 409 and a 404', () => {
    expect(getSharedSessionInviteErrorKey('conflict')).toBe(
      'sharedSessionInvites.picker.error.conflict',
    );
    expect(getSharedSessionInviteErrorKey('not_found')).toBe(
      'sharedSessionInvites.picker.error.conflict',
    );
  });

  it('gives the refusal, the rate limit and being offline their own words', () => {
    expect(getSharedSessionInviteErrorKey('unable')).toBe(
      'sharedSessionInvites.picker.error.unable',
    );
    expect(getSharedSessionInviteErrorKey('rate_limited')).toBe(
      'sharedSessionInvites.picker.error.rateLimited',
    );
    expect(getSharedSessionInviteErrorKey('offline')).toBe(
      'sharedSessionInvites.picker.error.offline',
    );
    expect(getSharedSessionInviteErrorKey('still_saving')).toBe(
      'sharedSessionJoin.error.stillSaving',
    );
  });

  it('falls back to the generic message', () => {
    expect(getSharedSessionInviteErrorKey('unknown')).toBe(
      'sharedSessionInvites.picker.error.generic',
    );
    expect(getSharedSessionInviteErrorKey('needs_friendship')).toBe(
      'sharedSessionInvites.picker.error.generic',
    );
  });
});
