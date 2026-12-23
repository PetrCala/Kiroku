import {ME} from './groups';
import type {Group, GroupMonth, Person} from './groups';

/** Made-up people and groups for the specs of groups. */

export const KUBA = 'e2e-group-kuba';
export const TERKA = 'e2e-group-terka';
export const BARA = 'e2e-group-bara';
/** In the group, and not a friend */
export const ADAM = 'e2e-group-adam';

export const PEOPLE: Record<string, Person> = {
  [KUBA]: {name: 'Kuba Dvořák'},
  [TERKA]: {name: 'Terka Nováková'},
  [BARA]: {name: 'Bára Malá'},
  [ADAM]: {name: 'Adam Cizí'},
};

export const FRIENDS = [KUBA, TERKA, BARA];

export const GROUP_ID = '-Ne2eGroup0000000001';

export function buildGroup(overrides: Partial<Group> = {}): Group {
  return {
    id: GROUP_ID,
    name: 'Pivaři',
    icon: 'fox',
    created_at: 1,
    members_can_invite: true,
    members: {
      [KUBA]: {role: 'owner', joined_at: 1},
      [TERKA]: {role: 'member', joined_at: 2},
      [BARA]: {role: 'member', joined_at: 3},
      [ADAM]: {role: 'member', joined_at: 4},
      [ME]: {role: 'member', joined_at: 5},
    },
    member_profiles: {
      [KUBA]: {display_name: PEOPLE[KUBA].name},
      [TERKA]: {display_name: PEOPLE[TERKA].name},
      [BARA]: {display_name: PEOPLE[BARA].name},
      [ADAM]: {display_name: PEOPLE[ADAM].name},
      [ME]: {display_name: 'Me'},
    },
    shares_month: false,
    ...overrides,
  };
}

/** A group the user owns */
export function buildOwnGroup(overrides: Partial<Group> = {}): Group {
  return buildGroup({
    members: {
      [ME]: {role: 'owner', joined_at: 1},
      [KUBA]: {role: 'member', joined_at: 2},
      [TERKA]: {role: 'member', joined_at: 3},
    },
    ...overrides,
  });
}

/** A session of Kuba's on the group's page, with five people in it. */
export const SESSION_ID = '-Ne2eSession00000001';

export function buildGroupSession(): NonNullable<Group['sessions']>[string] {
  return {
    name: 'Pivo u Kuby',
    start_time: Date.now() - 45 * 60_000,
    timezone: 'Europe/Prague',
    host_id: KUBA,
    // Adam was a friend until a moment ago, as far as the server knew.
    member_ids: [KUBA, TERKA, ADAM],
    other_count: 2,
    is_member: false,
  };
}

/**
 * Adam isn't a friend, and a server that filters wouldn't send his row. It's
 * here so that a page that shows him gets caught.
 */
export function buildMonths(): {current: GroupMonth; previous: GroupMonth} {
  return {
    current: {
      month: '2026-12',
      days: 22,
      people: {
        [TERKA]: {free_days: 21, usual: 'wine'},
        [ME]: {free_days: 19, usual: 'beer'},
        [KUBA]: {free_days: 12, usual: 'beer'},
        [BARA]: {nothing_logged: true},
        [ADAM]: {free_days: 5, usual: 'shot'},
      },
      own_before: {days: 22, free_days: 17},
    },
    previous: {
      month: '2026-11',
      days: 30,
      people: {
        [ME]: {free_days: 25},
        [KUBA]: {free_days: 20},
        [TERKA]: {free_days: 28},
        [BARA]: {nothing_logged: true},
        [ADAM]: {free_days: 9},
      },
    },
  };
}
