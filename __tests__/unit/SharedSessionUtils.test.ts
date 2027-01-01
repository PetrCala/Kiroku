/**
 * @jest-environment node
 */
import {
  getActiveMembers,
  getSessionHostName,
  isSessionAdmin,
  isSharedSession,
  mayInviteToSession,
} from '@libs/SharedSessionUtils';
import CONST from '@src/CONST';
import type {DrinkingSession, SharedSession} from '@src/types/onyx';
import serverSessionCopy from '../utils/serverSessionCopy';

function sharedSession(overrides: Partial<SharedSession> = {}): SharedSession {
  return {
    schema_version: 2,
    visibility: 'friends',
    start_time: 1_800_000_000_000,
    end_time: 1_800_000_000_000,
    ongoing: true,
    timezone: 'Europe/Prague',
    admin_uid: 'host',
    members: {
      host: {role: 'admin', status: 'active', joined_at: 100},
      late: {role: 'member', status: 'active', joined_at: 300},
      early: {role: 'member', status: 'active', joined_at: 200},
      pending: {role: 'member', status: 'invited', invited_by: 'host'},
      gone: {role: 'member', status: 'left', joined_at: 150},
      kicked: {role: 'member', status: 'removed', joined_at: 160},
    },
    ...overrides,
  };
}

describe('shared session constants', () => {
  it('keeps the unclaimed target in step with the entry target', () => {
    expect(CONST.SHARED_SESSION.UNCLAIMED_TARGET).toBe(
      CONST.SESSION.ENTRY_TARGET_UNCLAIMED,
    );
  });
});

describe('isSharedSession', () => {
  it('knows the whole document and a member slice', () => {
    expect(isSharedSession(sharedSession())).toBe(true);
    const slice: DrinkingSession = {start_time: 1, shared: true};
    expect(isSharedSession(slice)).toBe(true);
  });

  it('says no to a solo session and to nothing', () => {
    expect(isSharedSession({start_time: 1})).toBe(false);
    expect(isSharedSession(undefined)).toBe(false);
    expect(isSharedSession(null)).toBe(false);
  });
});

describe('getActiveMembers', () => {
  it('lists only active members, the admin first, then by join time', () => {
    expect(getActiveMembers(sharedSession()).map(m => m.userID)).toEqual([
      'host',
      'early',
      'late',
    ]);
  });

  it('puts a member with no join time after those with one, then by id', () => {
    const shared = sharedSession({
      members: {
        host: {role: 'admin', status: 'active'},
        b: {role: 'member', status: 'active'},
        a: {role: 'member', status: 'active'},
        c: {role: 'member', status: 'active', joined_at: 5},
      },
    });
    expect(getActiveMembers(shared).map(m => m.userID)).toEqual([
      'host',
      'c',
      'a',
      'b',
    ]);
  });

  it('is empty for nothing', () => {
    expect(getActiveMembers(undefined)).toEqual([]);
  });
});

describe('isSessionAdmin', () => {
  it('is true for the active admin of the whole document', () => {
    expect(isSessionAdmin(sharedSession(), 'host')).toBe(true);
    expect(isSessionAdmin(sharedSession(), 'early')).toBe(false);
  });

  it("can't tell from a member's own copy, even the host's", () => {
    const copy = serverSessionCopy('a', sharedSession(), 'host');
    expect(copy.shared).toBe(true);
    expect(isSessionAdmin(copy, 'host')).toBe(false);
  });

  it('is false once the admin is no longer an active member', () => {
    const shared = sharedSession({
      members: {host: {role: 'admin', status: 'left'}},
    });
    expect(isSessionAdmin(shared, 'host')).toBe(false);
  });

  it('is false without a session or a uid', () => {
    expect(isSessionAdmin(undefined, 'host')).toBe(false);
    expect(isSessionAdmin(sharedSession(), undefined)).toBe(false);
  });
});

describe('mayInviteToSession', () => {
  it('lets the admin and, by default, any active member', () => {
    expect(mayInviteToSession(sharedSession(), 'host')).toBe(true);
    expect(mayInviteToSession(sharedSession(), 'early')).toBe(true);
  });

  it('keeps members out only when the admin turned it off', () => {
    const shared = sharedSession({members_can_invite: false});
    expect(mayInviteToSession(shared, 'host')).toBe(true);
    expect(mayInviteToSession(shared, 'early')).toBe(false);
  });

  it('never lets someone who is not in the session', () => {
    expect(mayInviteToSession(sharedSession(), 'pending')).toBe(false);
    expect(mayInviteToSession(sharedSession(), 'gone')).toBe(false);
    expect(mayInviteToSession(sharedSession(), 'kicked')).toBe(false);
    expect(mayInviteToSession(sharedSession(), 'stranger')).toBe(false);
    expect(mayInviteToSession(undefined, 'host')).toBe(false);
  });
});

describe('getSessionHostName', () => {
  it("names the host from the members' profiles, trimmed", () => {
    const shared = sharedSession({
      member_profiles: {
        host: {display_name: '  Kuba ', photo_url: ''},
        early: {display_name: 'Ondra', photo_url: ''},
      },
    });
    expect(getSessionHostName(shared)).toBe('Kuba');
  });

  it('knows no name without a profile, with a blank one, or without a document', () => {
    expect(getSessionHostName(sharedSession())).toBeUndefined();
    expect(
      getSessionHostName(sharedSession({member_profiles: {host: null}})),
    ).toBeUndefined();
    expect(
      getSessionHostName(
        sharedSession({
          member_profiles: {host: {display_name: '   ', photo_url: ''}},
        }),
      ),
    ).toBeUndefined();
    expect(
      getSessionHostName(sharedSession({admin_uid: undefined})),
    ).toBeUndefined();
    expect(getSessionHostName(undefined)).toBeUndefined();
  });
});
