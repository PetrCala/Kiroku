/**
 * A shared session's drinks as the live screen and the summary show them
 * (Sessions v2 W6a, RFC §4.5): the user's own from their copy, which shows a
 * drink the moment it is logged, everyone else's from the shared document,
 * each counted once and marked with who had it.
 */
import {
  getMemberDrinkTallies,
  getSessionDrinkOwner,
  getSharedTimelineEntries,
} from '@libs/SharedSessionTimeline';
import CONST from '@src/CONST';
import type {DrinkingSession, SharedSession} from '@src/types/onyx';
import type {SessionEntry} from '@src/types/onyx/SessionEntries';

const ME = 'uid-me';
const JANA = 'uid-jana';
const START = 1_700_000_000_000;

function entry(overrides: Partial<SessionEntry> = {}): SessionEntry {
  return {
    ts: START,
    key: 'beer',
    count: 1,
    source: CONST.SESSION.ENTRY_SOURCE.PHONE,
    author_uid: ME,
    target_uid: ME,
    created_at: START,
    ...overrides,
  };
}

function mine(entries: Record<string, SessionEntry>): DrinkingSession {
  return {
    id: '-Nshared',
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    start_time: START,
    end_time: START,
    timezone: 'Europe/Prague',
    type: CONST.SESSION.TYPES.LIVE,
    ongoing: true,
    shared: true,
    entries,
  };
}

function shared(entries: Record<string, SessionEntry>): SharedSession {
  return {
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    visibility: CONST.SESSION.VISIBILITY.FRIENDS,
    start_time: START,
    end_time: START,
    ongoing: true,
    timezone: 'Europe/Prague',
    admin_uid: ME,
    members: {
      [ME]: {
        role: CONST.SESSION.MEMBER_ROLE.ADMIN,
        status: CONST.SESSION.MEMBER_STATUS.ACTIVE,
      },
      [JANA]: {
        role: CONST.SESSION.MEMBER_ROLE.MEMBER,
        status: CONST.SESSION.MEMBER_STATUS.ACTIVE,
      },
    },
    member_profiles: {[JANA]: {display_name: 'Jana', photo_url: ''}},
    entries,
  };
}

describe('getSharedTimelineEntries', () => {
  it('shows the user’s drinks from their copy and everyone else’s from the document, oldest first', () => {
    const own = mine({
      a: entry({ts: START}),
      // Just logged: not in the document yet.
      fresh: entry({ts: START + 180_000}),
    });
    const doc = shared({
      a: entry({ts: START}),
      jana1: entry({ts: START + 60_000, author_uid: JANA, target_uid: JANA}),
      gone: entry({
        ts: START + 90_000,
        author_uid: JANA,
        target_uid: JANA,
        deleted: true,
      }),
      nobody: entry({
        ts: START + 120_000,
        target_uid: CONST.SHARED_SESSION.UNCLAIMED_TARGET,
      }),
    });

    expect(getSharedTimelineEntries(own, doc, ME).map(item => item.id)).toEqual(
      ['a', 'jana1', 'nobody', 'fresh'],
    );
  });

  it('never counts the user’s drink twice, even under another id in the document', () => {
    // The document lags: a drink the user removed is still there. Their copy
    // is the truth for their own drinks.
    const own = mine({});
    const doc = shared({stale: entry({ts: START})});
    expect(getSharedTimelineEntries(own, doc, ME)).toEqual([]);
  });

  it('reads everyone’s drinks from a document that lacks its schema version', () => {
    const doc = {
      ...shared({jana1: entry({author_uid: JANA, target_uid: JANA})}),
      schema_version: undefined,
    } as unknown as SharedSession;
    expect(
      getSharedTimelineEntries(mine({}), doc, ME).map(item => item.id),
    ).toEqual(['jana1']);
  });

  it('is the user’s own slice without the document', () => {
    const own = mine({a: entry()});
    expect(
      getSharedTimelineEntries(own, undefined, ME).map(item => item.id),
    ).toEqual(['a']);
  });
});

describe('getSessionDrinkOwner', () => {
  const doc = shared({});

  it('names the user, another member with their profile, or nobody', () => {
    expect(getSessionDrinkOwner({...entry(), id: 'a'}, doc, ME)).toEqual({
      kind: 'self',
    });
    expect(
      getSessionDrinkOwner(
        {...entry({target_uid: JANA, author_uid: JANA}), id: 'b'},
        doc,
        ME,
      ),
    ).toEqual({
      kind: 'member',
      userID: JANA,
      profile: {display_name: 'Jana', photo_url: ''},
    });
    expect(
      getSessionDrinkOwner(
        {
          ...entry({target_uid: CONST.SHARED_SESSION.UNCLAIMED_TARGET}),
          id: 'c',
        },
        doc,
        ME,
      ),
    ).toEqual({kind: 'unclaimed'});
  });

  it('leaves out a profile the session does not carry', () => {
    expect(
      getSessionDrinkOwner(
        {...entry({target_uid: 'uid-left'}), id: 'd'},
        doc,
        ME,
      ),
    ).toEqual({kind: 'member', userID: 'uid-left', profile: undefined});
  });
});

describe('getMemberDrinkTallies', () => {
  it('counts each member’s drinks, the user’s from their own copy', () => {
    const own = mine({
      a: entry(),
      b: entry({ts: START + 1, count: 2}),
    });
    const doc = shared({
      a: entry(),
      j: entry({author_uid: JANA, target_uid: JANA}),
    });
    expect(
      getMemberDrinkTallies(own, doc, ME, [ME, JANA, 'uid-quiet']),
    ).toEqual([
      {userID: ME, count: 3},
      {userID: JANA, count: 1},
      {userID: 'uid-quiet', count: 0},
    ]);
  });
});
