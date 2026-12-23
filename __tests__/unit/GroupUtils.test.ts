/**
 * @jest-environment node
 */
import * as GroupUtils from '@libs/GroupUtils';
import CONST from '@src/CONST';
import type {
  DrinkingSession,
  Group,
  GroupList,
  GroupMonth,
  GroupMonths,
  GroupSession,
} from '@src/types/onyx';

const {OWNER, ADMIN, MEMBER} = CONST.GROUP.ROLE;

const ME = 'me';
const OWNER_ID = 'zoe';
const ADMIN_ID = 'cyril';
const ADMIN_2_ID = 'dana';
const MEMBER_ID = 'ben';
const STRANGER_ID = 'strange';

function group(overrides: Partial<Group> = {}): Group {
  return {
    id: '-Ngroup00000000000ab',
    name: 'Pivaři',
    icon: 'fox',
    created_at: 1,
    members_can_invite: true,
    members: {
      [ME]: {role: MEMBER, joined_at: 500},
      [MEMBER_ID]: {role: MEMBER, joined_at: 200},
      [STRANGER_ID]: {role: MEMBER, joined_at: 100},
      [ADMIN_2_ID]: {role: ADMIN, joined_at: 400},
      [ADMIN_ID]: {role: ADMIN, joined_at: 300},
      [OWNER_ID]: {role: OWNER, joined_at: 350},
    },
    member_profiles: {
      [ME]: {display_name: 'Já'},
      [MEMBER_ID]: {display_name: 'Čeněk'},
      [ADMIN_ID]: {display_name: 'Cyril'},
      [ADMIN_2_ID]: {display_name: 'Dana'},
      [OWNER_ID]: {display_name: 'Zoe'},
      [STRANGER_ID]: {display_name: 'Adam'},
    },
    shares_month: true,
    ...overrides,
  };
}

function as(role: 'owner' | 'admin' | 'member'): Group {
  const base = group();
  return {...base, members: {...base.members, [ME]: {role, joined_at: 500}}};
}

describe('the picture', () => {
  it('has 24 pictures to choose from, each its own emoji', () => {
    const keys = GroupUtils.getGroupIconKeys();
    expect(keys).toHaveLength(24);
    expect(new Set(keys.map(GroupUtils.getGroupEmoji)).size).toBe(24);
    // What the server takes for a key.
    keys.forEach(key => expect(key).toMatch(/^[a-z][a-z0-9_]{0,23}$/));
  });

  it('knows no emoji for a key of a newer app, nor for one off the prototype', () => {
    expect(GroupUtils.getGroupEmoji('unicorn')).toBeUndefined();
    expect(GroupUtils.getGroupEmoji('constructor')).toBeUndefined();
    expect(GroupUtils.getGroupEmoji(undefined)).toBeUndefined();
  });

  it('falls back to the first letter, whole even when it is an emoji', () => {
    expect(GroupUtils.getGroupInitial('  čtvrtek')).toBe('Č');
    expect(GroupUtils.getGroupInitial('🦊 lišky')).toBe('🦊');
    expect(GroupUtils.getGroupInitial('')).toBe('');
    expect(GroupUtils.getGroupInitial(undefined)).toBe('');
  });

  it('never starts a group with a drink', () => {
    const picks = Array.from({length: 100}, (_, index) =>
      GroupUtils.getRandomGroupIcon(() => index / 100),
    );
    expect(new Set(picks).size).toBe(24 - CONST.GROUP.DRINK_ICONS.length);
    CONST.GROUP.DRINK_ICONS.forEach(drink =>
      expect(picks).not.toContain(drink),
    );
  });
});

describe('the name', () => {
  it('goes out on one line without spaces around it', () => {
    expect(GroupUtils.normalizeGroupName('  Pivaři \n z Dejvic ')).toBe(
      'Pivaři z Dejvic',
    );
  });

  it('says what is wrong with it', () => {
    expect(GroupUtils.getGroupNameProblem('Pivaři')).toBeUndefined();
    expect(GroupUtils.getGroupNameProblem('   ')).toBe('empty');
    expect(GroupUtils.getGroupNameProblem('a'.repeat(31))).toBe('too_long');
    expect(GroupUtils.getGroupNameProblem('fuck')).toBe('profanity');
  });

  it('counts characters the way people do', () => {
    expect(GroupUtils.getGroupNameProblem('🦊'.repeat(30))).toBeUndefined();
    expect(GroupUtils.getGroupNameProblem('🦊'.repeat(31))).toBe('too_long');
  });
});

describe('the link', () => {
  it('is made of the code', () => {
    expect(GroupUtils.getGroupLink('k7qx2mabcd')).toBe(
      'https://app.kiroku.cz/g/k7qx2mabcd',
    );
  });

  it('gives back a code however it was typed, and nothing for what is not one', () => {
    expect(GroupUtils.normalizeGroupCode(' K7QX2MABCD ')).toBe('k7qx2mabcd');
    expect(GroupUtils.normalizeGroupCode('K7QX2M')).toBeUndefined();
    expect(GroupUtils.normalizeGroupCode('k7qx2mabc1')).toBeUndefined();
    expect(GroupUtils.normalizeGroupCode(undefined)).toBeUndefined();
  });

  it('knows an id from anything else in a path', () => {
    expect(GroupUtils.isGroupID('-Ngroup00000000000ab')).toBe(true);
    expect(GroupUtils.isGroupID('new')).toBe(false);
    expect(GroupUtils.isGroupID(undefined)).toBe(false);
  });
});

describe('isGroupLoaded', () => {
  it('takes a change that landed before the first read for no group', () => {
    expect(GroupUtils.isGroupLoaded(group())).toBe(true);
    expect(
      GroupUtils.isGroupLoaded({
        members: {[ME]: {role: MEMBER, joined_at: 1}},
      } as unknown as Group),
    ).toBe(false);
    expect(GroupUtils.isGroupLoaded({name: 'Pivaři'} as unknown as Group)).toBe(
      false,
    );
    expect(GroupUtils.isGroupLoaded(undefined)).toBe(false);
    expect(GroupUtils.isGroupLoaded(null)).toBe(false);
  });
});

describe('the list', () => {
  const list: GroupList = {
    groups: {
      b: {
        name: 'Čtvrtek',
        icon: 'fox',
        role: MEMBER,
        friend_ids: {},
        has_session: false,
      },
      a: {
        name: 'Cyklisti',
        icon: 'bike',
        role: OWNER,
        friend_ids: {},
        has_session: false,
      },
      c: {
        name: 'Zoo',
        icon: 'cat',
        role: MEMBER,
        friend_ids: {},
        has_session: true,
      },
    },
    invites: {
      x: {name: 'Starší', icon: 'fox', invited_by: 'k', invited_at: 1},
      y: {name: 'Novější', icon: 'fox', invited_by: 'k', invited_at: 2},
    },
  };

  it('puts a session that is on first, then goes by name in the app language', () => {
    const order = (locale: 'en' | 'cs_cz') =>
      GroupUtils.getSortedGroups(list, locale).map(({groupID}) => groupID);
    // Czech has "č" after every "c", English doesn't tell them apart.
    expect(order('cs_cz')).toEqual(['c', 'a', 'b']);
    expect(order('en')).toEqual(['c', 'b', 'a']);
  });

  it('leaves out a group only a stray change is held of', () => {
    const stray = {
      groups: {...list.groups, d: {has_session: true}},
    } as unknown as GroupList;
    expect(GroupUtils.getSortedGroups(stray)).toHaveLength(3);
  });

  it('has the newest invite first', () => {
    expect(
      GroupUtils.getSortedGroupInvites(list).map(({groupID}) => groupID),
    ).toEqual(['y', 'x']);
  });

  it('is empty before it was read', () => {
    expect(GroupUtils.getSortedGroups(undefined)).toEqual([]);
    expect(GroupUtils.getSortedGroupInvites(null)).toEqual([]);
  });
});

describe('what a role may do', () => {
  const nothing = {
    canInvite: false,
    canEdit: false,
    canSetWhoInvites: false,
    canResetLink: false,
    canHandOver: false,
    canDelete: false,
  };

  it('is everything for the owner', () => {
    expect(GroupUtils.getGroupPermissions(as('owner'), ME)).toEqual({
      canInvite: true,
      canEdit: true,
      canSetWhoInvites: true,
      canResetLink: true,
      canHandOver: true,
      canDelete: true,
    });
  });

  it('is all but handing over and deleting for an admin', () => {
    expect(GroupUtils.getGroupPermissions(as('admin'), ME)).toEqual({
      canInvite: true,
      canEdit: true,
      canSetWhoInvites: true,
      canResetLink: true,
      canHandOver: false,
      canDelete: false,
    });
  });

  it('is inviting for a member, unless that is for admins', () => {
    expect(GroupUtils.getGroupPermissions(as('member'), ME)).toEqual({
      ...nothing,
      canInvite: true,
    });
    expect(
      GroupUtils.getGroupPermissions(
        {...as('member'), members_can_invite: false},
        ME,
      ),
    ).toEqual(nothing);
    expect(
      GroupUtils.getGroupPermissions(
        {...as('admin'), members_can_invite: false},
        ME,
      ).canInvite,
    ).toBe(true);
  });

  it('is nothing for somebody who is not in it', () => {
    expect(GroupUtils.getGroupPermissions(group(), 'nobody')).toEqual(nothing);
    expect(GroupUtils.getGroupPermissions(undefined, ME)).toEqual(nothing);
    expect(GroupUtils.getGroupRole(group(), undefined)).toBeUndefined();
  });

  it.each([
    // who, whom, remove, make admin, unmake admin
    ['owner', MEMBER_ID, true, true, false],
    ['owner', ADMIN_ID, true, false, true],
    ['owner', ME, false, false, false],
    ['admin', MEMBER_ID, true, false, false],
    ['admin', ADMIN_ID, false, false, false],
    ['admin', OWNER_ID, false, false, false],
    ['member', MEMBER_ID, false, false, false],
  ] as const)(
    'lets %s do the right things to %s',
    (role, target, canRemove, canMakeAdmin, canUnmakeAdmin) => {
      expect(
        GroupUtils.getGroupMemberPermissions(as(role), ME, target),
      ).toEqual({canRemove, canMakeAdmin, canUnmakeAdmin});
    },
  );

  it('lets a member take back only their own invites, and an admin any', () => {
    const invites = {
      p: {invited_by: ME, invited_at: 2},
      q: {invited_by: MEMBER_ID, invited_at: 1},
    };
    const entries = (role: 'admin' | 'member') =>
      GroupUtils.getInvitedToGroup({...as(role), invites}, ME).map(
        ({userID, canWithdraw}) => [userID, canWithdraw],
      );
    expect(entries('member')).toEqual([
      ['q', false],
      ['p', true],
    ]);
    expect(entries('admin')).toEqual([
      ['q', true],
      ['p', true],
    ]);
  });
});

describe('the members', () => {
  it('come with the user first, then the owner, the admins and the rest', () => {
    expect(
      GroupUtils.getSortedGroupMembers(group(), ME).map(({userID}) => userID),
    ).toEqual([ME, OWNER_ID, ADMIN_ID, ADMIN_2_ID, STRANGER_ID, MEMBER_ID]);
  });

  it('are offered for a hand-over by how long they have been in it', () => {
    expect(
      GroupUtils.getHandOverCandidates(as('owner'), ME).map(
        ({userID}) => userID,
      ),
    ).toEqual([STRANGER_ID, MEMBER_ID, ADMIN_ID, OWNER_ID, ADMIN_2_ID]);
  });

  it('are friends only while they are friends and not blocked', () => {
    const friends = {[MEMBER_ID]: true, [OWNER_ID]: true, elsewhere: true};
    expect(GroupUtils.getFriendsInGroup(group(), ME, friends)).toEqual([
      MEMBER_ID,
      OWNER_ID,
    ]);
    expect(
      GroupUtils.getFriendsInGroup(group(), ME, friends, {[OWNER_ID]: true}),
    ).toEqual([MEMBER_ID]);
    expect(GroupUtils.countNonFriendsInGroup(group(), ME, friends)).toBe(3);
    expect(GroupUtils.countNonFriendsInGroup(group(), ME, undefined)).toBe(5);
    expect(GroupUtils.countNonFriendsInGroup(undefined, ME, friends)).toBe(0);
  });
});

describe('inviting friends', () => {
  const invited = group({
    invites: {waiting: {invited_by: ME, invited_at: 1}},
  });

  it('can tick a friend who is neither in it nor invited', () => {
    expect(GroupUtils.getGroupInviteRowStatus(invited, 'free')).toBe(
      'selectable',
    );
    expect(GroupUtils.getGroupInviteRowStatus(invited, MEMBER_ID)).toBe(
      'member',
    );
    expect(GroupUtils.getGroupInviteRowStatus(invited, 'waiting')).toBe(
      'invited',
    );
  });

  it('shows what came of a send', () => {
    expect(GroupUtils.getGroupInviteRowStatus(group(), 'free', 'unable')).toBe(
      'unable',
    );
    expect(GroupUtils.getGroupInviteRowStatus(group(), 'free', 'invited')).toBe(
      'invited_now',
    );
  });

  it('leaves room for whoever is in it and whoever is invited', () => {
    expect(GroupUtils.getRemainingGroupSlots(invited)).toBe(40 - 6 - 1);
    expect(GroupUtils.getRemainingGroupSlots(undefined)).toBe(39);
  });

  it('ticks a whole group at once, without those who cannot be and those who do not fit', () => {
    expect(
      GroupUtils.addGroupToSelection(
        ['a'],
        ['a', 'b', 'c', 'd', 'e'],
        id => id !== 'c',
        3,
      ),
    ).toEqual(['a', 'b', 'd']);
    expect(
      GroupUtils.addGroupToSelection(['a', 'b'], ['c'], () => true, 1),
    ).toEqual(['a', 'b']);
  });
});

describe('the month', () => {
  const month: GroupMonth = {
    month: '2026-12',
    days: 22,
    people: {
      [OWNER_ID]: {free_days: 22, usual: 'wine'},
      [ME]: {free_days: 3, usual: 'beer'},
      [MEMBER_ID]: {free_days: 1, usual: 'beer'},
      [ADMIN_ID]: {nothing_logged: true},
      [STRANGER_ID]: {free_days: 9, usual: 'shot'},
      gone: {free_days: 5},
    },
    own_before: {days: 22, free_days: 17},
  };
  const friends = {
    [OWNER_ID]: true,
    [MEMBER_ID]: true,
    [ADMIN_ID]: true,
    gone: true,
  };
  const rows = (locale?: 'en' | 'cs_cz') =>
    GroupUtils.getGroupMonthRows({
      group: group(),
      month,
      userID: ME,
      friends,
      locale,
    });

  it('lists the user first and the rest by name, whatever they counted', () => {
    // Čeněk (1), Cyril (none), Zoe (22): alphabetical in each language.
    expect(rows('cs_cz').map(({userID}) => userID)).toEqual([
      ME,
      ADMIN_ID,
      MEMBER_ID,
      OWNER_ID,
    ]);
    expect(rows('en').map(({userID}) => userID)).toEqual([
      ME,
      MEMBER_ID,
      ADMIN_ID,
      OWNER_ID,
    ]);
  });

  it('leaves out who is not a friend any more, and who left', () => {
    const ids = rows().map(({userID}) => userID);
    expect(ids).not.toContain(STRANGER_ID);
    expect(ids).not.toContain('gone');
  });

  it('has no number for somebody with nothing logged', () => {
    const row = rows().find(({userID}) => userID === ADMIN_ID);
    expect(row).toMatchObject({hasNothingLogged: true, freeDays: undefined});
  });

  it('shows the user, and nobody else, what they had a month earlier', () => {
    expect(rows().map(({freeDaysBefore}) => freeDaysBefore)).toEqual([
      17,
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('counts people by what they drink, never drinks', () => {
    expect(GroupUtils.getGroupDrinks(rows())).toEqual([
      {usual: 'beer', count: 2},
      {usual: 'wine', count: 1},
    ]);
    expect(GroupUtils.getGroupDrinks([])).toEqual([]);
  });

  it('opens on last month while this one has no day that is over', () => {
    const months = (days: number): GroupMonths => ({
      current: {...month, days},
      previous: month,
    });
    expect(GroupUtils.getGroupMonthToShow(months(0))).toBe('previous');
    expect(GroupUtils.getGroupMonthToShow(months(1))).toBe('current');
    expect(GroupUtils.getGroupMonthToShow(undefined)).toBe('current');
  });

  it('has no rows before it was read', () => {
    expect(
      GroupUtils.getGroupMonthRows({
        group: group(),
        month: undefined,
        userID: ME,
        friends,
      }),
    ).toEqual([]);
  });
});

describe('the sessions', () => {
  const session = (overrides: Partial<GroupSession>): GroupSession => ({
    start_time: 1,
    host_id: OWNER_ID,
    member_ids: [OWNER_ID],
    other_count: 0,
    is_member: false,
    ...overrides,
  });

  it('come with the last one started first', () => {
    const withSessions = group({
      sessions: {
        early: session({start_time: 10}),
        late: session({start_time: 20}),
      },
    });
    expect(
      GroupUtils.getGroupSessions(withSessions).map(({sessionId}) => sessionId),
    ).toEqual(['late', 'early']);
    expect(GroupUtils.getGroupSessions(group())).toEqual([]);
  });

  describe('what the big button does', () => {
    const live = {id: 'live', ongoing: true, start_time: 1} as DrinkingSession;
    const kind = (
      liveSession: DrinkingSession | undefined,
      shared?: {admin_uid: string},
      inGroup: Group = group(),
    ) =>
      GroupUtils.getGroupStartKind({
        group: inGroup,
        liveSessionId: liveSession?.id,
        liveSession,
        shared,
        userID: ME,
      });

    it('starts a session when none is on', () => {
      expect(kind(undefined)).toBe('start');
      expect(kind({...live, ongoing: false})).toBe('start');
    });

    it('brings the group into the user own session, shared or not', () => {
      expect(kind(live)).toBe('bring');
      expect(kind({...live, shared: true}, {admin_uid: ME})).toBe('bring');
    });

    it('opens somebody else session, and one that is in the group already', () => {
      expect(kind({...live, shared: true}, {admin_uid: OWNER_ID})).toBe('open');
      expect(kind({...live, shared: true})).toBe('open');
      expect(
        kind(live, undefined, group({sessions: {live: session({})}})),
      ).toBe('open');
    });
  });
});

describe('people in a line of text', () => {
  const names: Record<string, string | undefined> = {
    a: 'Kuba',
    b: 'Terka',
    c: 'Ben',
    d: ' ',
  };
  const summarize = (ids: string[], others?: number) =>
    GroupUtils.summarizePeople(ids, id => names[id], others);

  it('names two and counts the rest', () => {
    expect(summarize(['a', 'b', 'c'], 1)).toEqual({
      names: ['Kuba', 'Terka'],
      otherCount: 2,
    });
    expect(summarize(['a'])).toEqual({names: ['Kuba'], otherCount: 0});
  });

  it('counts somebody without a name', () => {
    expect(summarize(['d', 'x', 'a'])).toEqual({
      names: ['Kuba'],
      otherCount: 2,
    });
  });

  it('reads the friends in a preview in either shape', () => {
    const preview = {name: 'Pivaři', icon: 'fox'};
    expect(
      GroupUtils.getPreviewFriendIDs({...preview, friend_ids: {a: true}}),
    ).toEqual(['a']);
    expect(
      GroupUtils.getPreviewFriendIDs({...preview, friend_ids: ['a', 'b']}),
    ).toEqual(['a', 'b']);
    expect(GroupUtils.getPreviewFriendIDs(preview)).toEqual([]);
    expect(GroupUtils.getPreviewFriendIDs(undefined)).toEqual([]);
  });
});
