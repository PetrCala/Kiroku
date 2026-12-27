/**
 * @jest-environment node
 */

/* eslint-disable @typescript-eslint/naming-convention -- fixture keys are timestamps and user ids, as stored */
import {getDefaultSessionName} from '@libs/SessionName';
import {
  findJoinedSessionForCode,
  findSessionOfPreview,
  getInvitedSessionName,
  getOwnSessionOffer,
  isKnownInviter,
} from '@libs/SharedSessionJoinUtils';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  SharedSession,
  SharedSessionPreview,
} from '@src/types/onyx';
import serverSessionCopy from '../utils/serverSessionCopy';

const SOLO = '-Nsolo0000000000000';
const PHOTO = {path: 'p', w: 1, h: 1, added_at: 1, added_by: 'uid-me'};

function v2Solo(overrides: Partial<DrinkingSession> = {}): DrinkingSession {
  return {
    id: SOLO,
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    start_time: 1_000,
    end_time: 1_000,
    timezone: 'Europe/Prague',
    type: CONST.SESSION.TYPES.LIVE,
    ongoing: true,
    blackout: false,
    note: '',
    entries: {
      e1: {ts: 1_000, key: CONST.DRINKS.KEYS.BEER, count: 2},
      e2: {ts: 2_000, key: CONST.DRINKS.KEYS.WINE, count: 1},
    },
    ...overrides,
  } as DrinkingSession;
}

describe('getOwnSessionOffer', () => {
  it('offers nothing without a live solo session', () => {
    expect(getOwnSessionOffer(undefined, undefined)).toBeUndefined();
    expect(getOwnSessionOffer(null, null)).toBeUndefined();
    expect(
      getOwnSessionOffer(v2Solo({ongoing: false}), undefined),
    ).toBeUndefined();
    expect(
      getOwnSessionOffer(v2Solo({id: undefined}), undefined),
    ).toBeUndefined();
    expect(
      getOwnSessionOffer(v2Solo({shared: true} as never), undefined),
    ).toBeUndefined();
  });

  it('offers the choice for a schema 2 session with drinks, counting them', () => {
    expect(getOwnSessionOffer(v2Solo(), undefined)).toEqual({
      sessionId: SOLO,
      drinkCount: 3,
      type: 'choose',
    });
  });

  it('moves an empty schema 2 session without asking', () => {
    expect(getOwnSessionOffer(v2Solo({entries: undefined}), undefined)).toEqual(
      {sessionId: SOLO, drinkCount: 0, type: 'move'},
    );
  });

  it('keeps a session with photos separate, wherever the photos are', () => {
    const keep = {
      sessionId: SOLO,
      drinkCount: 3,
      type: 'keep',
      keepReason: 'photos',
    };
    expect(
      getOwnSessionOffer(v2Solo({photos: {p1: PHOTO}}), undefined),
    ).toEqual(keep);
    // The buffer never holds photos added while the session runs.
    expect(getOwnSessionOffer(v2Solo(), v2Solo({photos: {p1: PHOTO}}))).toEqual(
      keep,
    );
  });

  it('keeps a legacy session separate', () => {
    const legacy = {
      id: SOLO,
      start_time: 1_000,
      end_time: 1_000,
      timezone: 'Europe/Prague',
      type: CONST.SESSION.TYPES.LIVE,
      ongoing: true,
      blackout: false,
      note: '',
      drinks: {1_000: {beer: 2}},
    } as DrinkingSession;
    expect(getOwnSessionOffer(legacy, undefined)).toEqual({
      sessionId: SOLO,
      drinkCount: 2,
      type: 'keep',
      keepReason: 'legacy',
    });
  });
});

describe('findSessionOfPreview', () => {
  const preview: SharedSessionPreview = {
    start_time: 1_000,
    timezone: 'Europe/Prague',
    member_count: 3,
    host: {userID: 'uid-host', profile: {display_name: 'Sam', photo_url: ''}},
  };
  const key = (id: string) => `${ONYXKEYS.COLLECTION.SHARED_SESSION}${id}`;
  // Members may not invite, so the server sends this one no join code.
  const samsSession: SharedSession = {
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    visibility: CONST.SESSION.VISIBILITY.FRIENDS,
    start_time: 1_000,
    end_time: 1_000,
    ongoing: true,
    timezone: 'Europe/Prague',
    admin_uid: 'uid-host',
    members_can_invite: false,
    members: {
      'uid-host': {role: 'admin', status: 'active', joined_at: 1},
      'uid-me': {role: 'member', status: 'active', joined_at: 2},
    },
  };
  const copyOf = (overrides: Partial<SharedSession> = {}) =>
    serverSessionCopy('any', {...samsSession, ...overrides}, 'uid-me');

  it('is the session of the same host that started at the same time', () => {
    const stored = {
      solo: v2Solo(),
      earlier: copyOf({start_time: 500}),
      kims: copyOf(),
      ended: copyOf({ongoing: false}),
      same: copyOf(),
    };
    expect(
      findSessionOfPreview(preview, stored, {
        [key('kims')]: {...samsSession, admin_uid: 'uid-kim'},
        [key('same')]: samsSession,
      }),
    ).toBe('same');
  });

  it('goes by the start alone until the document names the host', () => {
    const stored = {earlier: copyOf({start_time: 500}), same: copyOf()};
    expect(findSessionOfPreview(preview, stored, undefined)).toBe('same');
    expect(findSessionOfPreview(preview, stored, {})).toBe('same');
    // A repeat code fetch leaves a document with nothing but the code.
    const codeAlone = {join_code: 'K7QX2M'} as SharedSession;
    expect(
      findSessionOfPreview(preview, stored, {[key('same')]: codeAlone}),
    ).toBe('same');
  });

  it('is nothing when the user is in no such session, or not known yet', () => {
    const held = {[key('same')]: samsSession};
    const same = copyOf();
    expect(findSessionOfPreview(preview, {solo: v2Solo()}, {})).toBeUndefined();
    expect(findSessionOfPreview(preview, undefined, held)).toBeUndefined();
    expect(findSessionOfPreview(undefined, {same}, held)).toBeUndefined();
    expect(
      findSessionOfPreview(
        preview,
        {same},
        {[key('same')]: {...samsSession, admin_uid: 'uid-kim'}},
      ),
    ).toBeUndefined();
  });
});

describe('findJoinedSessionForCode', () => {
  const key = (id: string) => `${ONYXKEYS.COLLECTION.SHARED_SESSION}${id}`;
  function shared(
    status: string,
    overrides: Partial<SharedSession> = {},
  ): SharedSession {
    return {
      schema_version: CONST.SESSION.SCHEMA_VERSION,
      visibility: CONST.SESSION.VISIBILITY.FRIENDS,
      start_time: 1_000,
      end_time: 1_000,
      ongoing: true,
      timezone: 'Europe/Prague',
      join_code: 'ABC234',
      members: {
        'uid-me': {
          role: CONST.SESSION.MEMBER_ROLE.MEMBER,
          status,
        },
      },
      ...overrides,
    } as SharedSession;
  }

  it('finds the live session the user is an active member of', () => {
    const sessions = {
      [key('s1')]: shared(CONST.SESSION.MEMBER_STATUS.ACTIVE, {
        join_code: 'ZZZ999',
      }),
      [key('s2')]: shared(CONST.SESSION.MEMBER_STATUS.ACTIVE),
    };
    expect(findJoinedSessionForCode('ABC234', 'uid-me', sessions)).toBe('s2');
  });

  it('finds nothing for a member who left, an ended session or no user', () => {
    expect(
      findJoinedSessionForCode('ABC234', 'uid-me', {
        [key('s1')]: shared(CONST.SESSION.MEMBER_STATUS.LEFT),
      }),
    ).toBeUndefined();
    expect(
      findJoinedSessionForCode('ABC234', 'uid-me', {
        [key('s1')]: shared(CONST.SESSION.MEMBER_STATUS.ACTIVE, {
          ongoing: false,
        }),
      }),
    ).toBeUndefined();
    expect(
      findJoinedSessionForCode('ABC234', undefined, {
        [key('s1')]: shared(CONST.SESSION.MEMBER_STATUS.ACTIVE),
      }),
    ).toBeUndefined();
    expect(
      findJoinedSessionForCode('ABC234', 'uid-me', undefined),
    ).toBeUndefined();
  });
});

describe('getInvitedSessionName', () => {
  // A push id minted at 2026-12-19 21:30 UTC: its first 8 characters encode
  // the time, the rest is random.
  const PUSH_CHARS =
    '-0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz';
  const MINTED_AT = Date.UTC(2026, 11, 19, 21, 30);
  function pushIdAt(ms: number): string {
    let time = ms;
    let prefix = '';
    for (let i = 0; i < 8; i += 1) {
      prefix = PUSH_CHARS.charAt(time % 64) + prefix;
      time = Math.floor(time / 64);
    }
    return `${prefix}abcdefghijkl`;
  }

  it('uses the name the host typed', () => {
    expect(
      getInvitedSessionName(
        {session_id: pushIdAt(MINTED_AT), name: '  Friday pub  '},
        'Europe/Prague',
      ),
    ).toBe('Friday pub');
  });

  it('builds the default name from the time in the session id', () => {
    const expected = getDefaultSessionName(
      {
        start_time: MINTED_AT,
        timezone: 'Europe/Prague',
        ongoing: true,
        type: CONST.SESSION.TYPES.LIVE,
      },
      0,
    );
    expect(
      getInvitedSessionName(
        {session_id: pushIdAt(MINTED_AT), name: ' '},
        'Europe/Prague',
      ),
    ).toBe(expected);
  });

  it('has no name for an id that is not a push id', () => {
    expect(
      getInvitedSessionName({session_id: 'not-a-push-id'}, 'Europe/Prague'),
    ).toBeUndefined();
  });
});

describe('isKnownInviter', () => {
  it('names a real account with a profile here, and nobody else', () => {
    expect(isKnownInviter('uid-friend', 'Jana')).toBe(true);
    expect(isKnownInviter('uid-friend', '  ')).toBe(false);
    expect(isKnownInviter('uid-friend', undefined)).toBe(false);
    expect(isKnownInviter('deleted_account', 'Jana')).toBe(false);
    expect(isKnownInviter(undefined, 'Jana')).toBe(false);
  });
});
