import {
  getJoinedMemberName,
  getJoinedPeople,
  getJoinedRoundTargets,
  getPendingJoinedInvites,
  getRoundReach,
  isInJoinedSession,
  isOwnPouredRound,
  withoutRoundPeople,
} from '@libs/JoinedSessionUtils';
import CONST from '@src/CONST';
import type {JoinedInvite, JoinedSession, SessionEntry} from '@src/types/onyx';

const LINK: JoinedSession = {
  id: '-Link',
  members: {
    late: {status: 'active', session_id: '-Slate', joined_at: 30},
    me: {status: 'active', session_id: '-Sme', joined_at: 20},
    first: {
      status: 'active',
      session_id: '-Sfirst',
      joined_at: 10,
      ended_at: 50,
    },
    asked: {status: 'invited', invited_by: 'me', invited_at: 5},
  },
  member_profiles: {
    first: {display_name: ' Kuba ', photo_url: ''},
    late: {display_name: '', photo_url: ''},
  },
};

function drink(overrides: Partial<SessionEntry> = {}): SessionEntry {
  return {
    ts: 1000,
    key: 'beer',
    count: 1,
    source: 'phone',
    author_uid: 'me',
    target_uid: 'me',
    created_at: 1000,
    ...overrides,
  };
}

describe('who is in a joined session', () => {
  it('is everybody whose session is in it, the longest there first', () => {
    expect(getJoinedPeople(LINK).map(({userID}) => userID)).toEqual([
      'first',
      'me',
      'late',
    ]);
    expect(getJoinedPeople(undefined)).toEqual([]);
  });

  it("doesn't count somebody who was only asked", () => {
    expect(isInJoinedSession(LINK, 'me')).toBe(true);
    expect(isInJoinedSession(LINK, 'first')).toBe(true);
    expect(isInJoinedSession(LINK, 'asked')).toBe(false);
    expect(isInJoinedSession(LINK, 'stranger')).toBe(false);
    expect(isInJoinedSession(LINK, undefined)).toBe(false);
  });

  it('gives a name only when there is one', () => {
    expect(getJoinedMemberName(LINK, 'first')).toBe('Kuba');
    expect(getJoinedMemberName(LINK, 'late')).toBeUndefined();
    expect(getJoinedMemberName(LINK, 'stranger')).toBeUndefined();
  });
});

describe('getJoinedRoundTargets', () => {
  it('is the user once and everybody who is still out', () => {
    expect(getJoinedRoundTargets(LINK, 'me')).toEqual(['me', 'late']);
  });

  it('is the user alone without a link, or with one they are not in yet', () => {
    expect(getJoinedRoundTargets(undefined, 'me')).toEqual(['me']);
    expect(getJoinedRoundTargets(LINK, 'stranger')).toEqual([
      'stranger',
      'me',
      'late',
    ]);
  });

  it('takes no more people than the server does', () => {
    const members = Object.fromEntries(
      Array.from({length: 60}, (_, index) => [
        `user${index}`,
        {status: 'active' as const, session_id: `-S${index}`, joined_at: index},
      ]),
    );
    const targets = getJoinedRoundTargets({members}, 'me');
    expect(targets).toHaveLength(CONST.SHARED_SESSION.MAX_MEMBERS);
    expect(targets[0]).toBe('me');
  });
});

describe('getRoundReach', () => {
  it('names everybody else who got a drink, each of them once', () => {
    const entry = drink({
      round_id: '-Round',
      round_targets: {a: 'first', b: 'late', c: 'first', d: 'gone', e: 'me'},
    });
    expect(getRoundReach(entry, LINK, 'me')).toEqual([
      {userID: 'first', name: 'Kuba'},
      {userID: 'late', name: undefined},
      {userID: 'gone', name: undefined},
    ]);
  });

  it('is nobody for a drink that was not a round', () => {
    expect(getRoundReach(drink(), LINK, 'me')).toEqual([]);
    expect(getRoundReach(undefined, LINK, 'me')).toEqual([]);
  });
});

describe('isOwnPouredRound', () => {
  it("is the user's own drink of a round they poured", () => {
    expect(
      isOwnPouredRound(drink({round_id: '-R', round_targets: {a: 'late'}})),
    ).toBe(true);
    expect(isOwnPouredRound(drink({round_id: '-R', poured_by: 'first'}))).toBe(
      false,
    );
    expect(isOwnPouredRound(drink())).toBe(false);
  });
});

describe('withoutRoundPeople', () => {
  it('takes out who poured and who got it, and leaves the rest', () => {
    const own = drink({round_id: '-R', round_targets: {a: 'late'}});
    const poured = drink({round_id: '-Q', poured_by: 'first'});
    expect(withoutRoundPeople({own, poured, plain: drink()})).toEqual({
      own: drink({round_id: '-R'}),
      poured: drink({round_id: '-Q'}),
      plain: drink(),
    });
  });

  it('hands back the very same entries when there is nobody to take out', () => {
    const entries = {plain: drink({round_id: '-R'})};
    expect(withoutRoundPeople(entries)).toBe(entries);
    expect(withoutRoundPeople(undefined)).toBeUndefined();
  });
});

describe('getPendingJoinedInvites', () => {
  const DAY = 86_400_000;
  const NOW = 100 * DAY;
  const invite = (id: string, daysAgo: number): JoinedInvite => ({
    joined_id: id,
    invited_by: 'sam',
    invited_at: NOW - daysAgo * DAY,
    start_time: NOW - daysAgo * DAY,
  });

  it('is what can still be answered, newest first', () => {
    const pending = getPendingJoinedInvites(
      {
        b: invite('b', 2),
        a: invite('a', 2),
        late: invite('late', 7),
        almost: invite('almost', 6.9),
        today: invite('today', 0),
      },
      NOW,
    );
    expect(pending.map(({joined_id: id}) => id)).toEqual([
      'today',
      'a',
      'b',
      'almost',
    ]);
  });

  it('leaves out what is gone or not here whole', () => {
    expect(getPendingJoinedInvites(undefined, NOW)).toEqual([]);
    const half = {joined_id: 'half', invited_at: NOW} as JoinedInvite;
    expect(getPendingJoinedInvites({gone: null, half}, NOW)).toEqual([]);
  });
});
