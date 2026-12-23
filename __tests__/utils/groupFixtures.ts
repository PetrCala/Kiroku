import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  Group,
  GroupListItem,
  GroupMonths,
  GroupSession,
} from '@src/types/onyx';

/** Groups the way the server sends them, for the tests of whatever shows them. */

const GROUP_ID = '-Ngroup00000000000ab';
const ME = 'me';
/** A friend of the user's, the owner */
const KUBA = 'kuba';
/** A friend of the user's */
const TERKA = 'terka';
/** In the group, and not a friend */
const ADAM = 'adam';

const {OWNER, MEMBER} = CONST.GROUP.ROLE;

function buildGroup(overrides: Partial<Group> = {}): Group {
  return {
    id: GROUP_ID,
    name: 'Pivaři',
    icon: 'fox',
    created_at: 1,
    members_can_invite: true,
    members: {
      [KUBA]: {role: OWNER, joined_at: 1},
      [TERKA]: {role: MEMBER, joined_at: 2},
      [ADAM]: {role: MEMBER, joined_at: 3},
      [ME]: {role: MEMBER, joined_at: 4},
    },
    member_profiles: {
      [KUBA]: {display_name: 'Kuba'},
      [TERKA]: {display_name: 'Terka'},
      [ADAM]: {display_name: 'Adam'},
      [ME]: {display_name: 'Já'},
    },
    shares_month: false,
    ...overrides,
  };
}

function buildGroupListItem(
  overrides: Partial<GroupListItem> = {},
): GroupListItem {
  return {
    name: 'Pivaři',
    icon: 'fox',
    role: MEMBER,
    friend_ids: {[KUBA]: true, [TERKA]: true},
    has_session: false,
    ...overrides,
  };
}

function buildGroupSession(
  overrides: Partial<GroupSession> = {},
): GroupSession {
  return {
    start_time: 1000,
    host_id: KUBA,
    member_ids: [KUBA],
    other_count: 0,
    is_member: false,
    ...overrides,
  };
}

function buildGroupMonths(): GroupMonths {
  return {
    current: {month: '2026-12', days: 22, people: {[ME]: {free_days: 19}}},
    previous: {month: '2026-11', days: 30, people: {[ME]: {free_days: 25}}},
  };
}

const GROUP_KEY = `${ONYXKEYS.COLLECTION.GROUP}${GROUP_ID}` as const;
const GROUP_MONTHS_KEY =
  `${ONYXKEYS.COLLECTION.GROUP_MONTHS}${GROUP_ID}` as const;
const GROUP_FEED_KEY = `${ONYXKEYS.COLLECTION.GROUP_FEED}${GROUP_ID}` as const;

export {
  ADAM,
  buildGroup,
  buildGroupListItem,
  buildGroupMonths,
  buildGroupSession,
  GROUP_FEED_KEY,
  GROUP_ID,
  GROUP_KEY,
  GROUP_MONTHS_KEY,
  KUBA,
  ME,
  TERKA,
};
