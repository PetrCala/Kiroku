import {
  getInvitesByInviter,
  getSessionAge,
  isFriendLive,
  moveToFront,
  splitLiveFriends,
} from '@libs/FriendListUtils';
import type {PendingSessionInvite} from '@libs/SessionInviteUtils';
import CONST from '@src/CONST';
import type {UserStatus, UserStatusList} from '@src/types/onyx';

const NOW = new Date('2026-12-21T20:00:00Z').getTime();
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

function status(session: Record<string, unknown> | null): UserStatus {
  return {last_online: NOW, latest_session: session} as unknown as UserStatus;
}

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(NOW);
});

afterEach(() => {
  jest.useRealTimers();
});

describe('isFriendLive', () => {
  it('is true for an ongoing session that has not expired', () => {
    expect(
      isFriendLive(status({ongoing: true, start_time: NOW - 90 * MINUTE})),
    ).toBe(true);
  });

  it('is false for an ended session, an expired one, none, and no status', () => {
    expect(
      isFriendLive(status({ongoing: false, start_time: NOW - 90 * MINUTE})),
    ).toBe(false);
    expect(
      isFriendLive(
        status({ongoing: true, start_time: NOW - CONST.SESSION_EXPIRY - 1}),
      ),
    ).toBe(false);
    expect(isFriendLive(status(null))).toBe(false);
    expect(isFriendLive(undefined)).toBe(false);
  });
});

describe('splitLiveFriends', () => {
  it('keeps the given order inside each section', () => {
    const statuses = {
      a: status({ongoing: true, start_time: NOW - MINUTE}),
      b: status({ongoing: false, start_time: NOW - DAY}),
      c: status({ongoing: true, start_time: NOW - 2 * MINUTE}),
    } as UserStatusList;

    expect(splitLiveFriends(['d', 'c', 'b', 'a'], statuses)).toEqual({
      live: ['c', 'a'],
      rest: ['d', 'b'],
    });
  });
});

describe('moveToFront', () => {
  it('moves the named friends first and keeps both groups in order', () => {
    expect(moveToFront(['a', 'b', 'c', 'd'], new Set(['c', 'b']))).toEqual([
      'b',
      'c',
      'a',
      'd',
    ]);
  });

  it('returns the list as it is when nobody is named', () => {
    const users = ['a', 'b'];
    expect(moveToFront(users, new Set())).toBe(users);
  });
});

describe('getInvitesByInviter', () => {
  it('keeps the newest invite of someone who sent two', () => {
    const invites = [
      {sessionId: 's2', invited_by: 'kuba', invited_at: 2},
      {sessionId: 's1', invited_by: 'kuba', invited_at: 1},
      {sessionId: 's3', invited_by: 'terka', invited_at: 1},
    ] as PendingSessionInvite[];

    const byInviter = getInvitesByInviter(invites);

    expect(byInviter.kuba.sessionId).toBe('s2');
    expect(byInviter.terka.sessionId).toBe('s3');
  });
});

describe('getSessionAge', () => {
  it('reads as a finished phrase in English and in Czech', () => {
    expect(getSessionAge(NOW - 3 * DAY, CONST.LOCALES.EN)).toBe('3 days ago');
    expect(getSessionAge(NOW - 3 * DAY, CONST.LOCALES.CS_CZ)).toBe(
      'před 3 dny',
    );
    expect(getSessionAge(NOW - 45 * MINUTE, CONST.LOCALES.CS_CZ)).toBe(
      'před 45 minutami',
    );
  });
});
