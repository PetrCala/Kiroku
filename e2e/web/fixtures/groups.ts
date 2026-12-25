import type {Page, Request, Route} from '@playwright/test';

/**
 * A stand-in for kiroku-api's `/v1/groups/*` (docs/groups.md, section 8), for
 * the specs of groups. It answers every groups call itself, answers every other
 * write to the API with an empty success, so nothing reaches a backend, and
 * turns the flags on by rewriting the app-open answer. Calls to Firebase are
 * left alone.
 *
 * The signed-in user is written as `ME` everywhere here. The fake swaps the
 * account's real id in on the way out and back on the way in.
 */

export const ME = '__ME__';

export type GroupRole = 'owner' | 'admin' | 'member';

export type Group = {
  id: string;
  name: string;
  icon: string;
  created_at: number;
  members_can_invite: boolean;
  members: Record<string, {role: GroupRole; joined_at: number}>;
  member_profiles: Record<string, {display_name: string; photo_url?: string}>;
  invites?: Record<string, {invited_by: string; invited_at: number}>;
  shares_month: boolean;
  /** What the user shows in the comparison of statistics, if they're in it */
  shares_statistics?: StatisticsLevel;
  sessions?: Record<
    string,
    {
      name?: string;
      start_time: number;
      timezone?: string;
      host_id: string;
      member_ids: string[];
      other_count: number;
      is_member: boolean;
    }
  >;
};

export type GroupList = {
  groups: Record<
    string,
    {
      name: string;
      icon: string;
      role: GroupRole;
      friend_ids: Record<string, true>;
      has_session: boolean;
    }
  >;
  invites: Record<
    string,
    {name: string; icon: string; invited_by: string; invited_at: number}
  >;
};

export type GroupMonth = {
  month: string;
  days: number;
  people: Record<
    string,
    {
      free_days?: number;
      usual?: 'beer' | 'wine' | 'cocktail' | 'shot';
      nothing_logged?: true;
    }
  >;
  own_before?: {days: number; free_days: number};
};

export type StatisticsLevel = 'days' | 'amounts';

/** What somebody had on one day */
export type StatisticsDay = {
  sessions: number;
  /** How many drinks of each kind */
  drinks: Record<string, number>;
};

/**
 * All there is to compare in a group, as a server would have it: everybody's
 * whole history. The fake sends of it only what the user may see.
 */
export type GroupHistory = {
  /** The last day that's over. Fixes the date, whenever the specs run */
  until: string;
  people: Record<
    string,
    {
      /** What they agreed to. The user's own is the group's `shares_statistics` */
      shares?: StatisticsLevel | 'month';
      /** Their days with drinks, by `YYYY-MM-DD` */
      days: Record<string, StatisticsDay>;
    }
  >;
};

export type GroupPreview = {
  name: string;
  icon: string;
  member_count?: number;
  friend_ids?: Record<string, true>;
  group_id?: string;
};

/** What anybody with a shared session's code sees of it */
export type SessionPreview = {
  name?: string;
  start_time: number;
  timezone?: string;
  member_count: number;
  host: {userID: string; profile: {display_name: string; photo_url?: string}};
};

export type Person = {name: string; photo?: string};

export type World = {
  /** Remote flag overrides served on app open. They replace the dev database's. */
  flags: Record<string, boolean>;
  /** The user's friends */
  friends: string[];
  /** Made-up people, whose profiles the fake serves. */
  people: Record<string, Person>;
  /** Groups the user is in */
  groups: Record<string, Group>;
  /** Pending invites of the user's */
  invites: GroupList['invites'];
  months: Record<string, {current: GroupMonth; previous: GroupMonth}>;
  /** What there is to compare in each group (docs/group-statistics.md, 7.3) */
  statistics?: Record<string, GroupHistory>;
  /** Groups behind a link's code. A code that isn't here is dead. */
  codes: Record<string, {groupID: string; preview: GroupPreview}>;
  /** Sessions on a group's feed: owner id, session id, and the session */
  feed: Record<string, Array<{owner: string; id: string; session: unknown}>>;
  /** What the join screen of a session on a group's page shows */
  sessionPreview?: SessionPreview;
  /** Whether the user hides their data from all friends */
  hidesFromAll?: boolean;
  /** Preferences to use in place of the account's own, such as the units */
  preferences?: Record<string, unknown>;
  theme?: 'light' | 'dark';
  locale?: 'en' | 'cs_cz';
};

export type Answer = {
  status?: number;
  body?: Record<string, unknown>;
  /** Never answer, to look at a loading state */
  hang?: boolean;
};

export type Call = {method: string; path: string; body: unknown};

type Update = {onyxMethod: string; key: string; value: unknown};

export const FLAGS = {
  GROUPS: true,
  SHARED_SESSIONS: true,
  SESSION_FEED: true,
  // Shared sessions only count with these two on as well.
  SESSION_OPS: true,
  SESSIONS_V2_SCHEMA: true,
};

export const CODE = 'abcdefgh23';

/** The code of a session on a group's page */
export const SESSION_CODE = 'KUBA23';

export function emptyWorld(overrides: Partial<World> = {}): World {
  return {
    flags: FLAGS,
    friends: [],
    people: {},
    groups: {},
    invites: {},
    months: {},
    codes: {},
    feed: {},
    ...overrides,
  };
}

export function isApi(url: URL): boolean {
  return (
    url.pathname.startsWith('/v1/') && /(^|\.)kiroku\.cz$/.test(url.hostname)
  );
}

function userIDOf(request: Request): string | undefined {
  const token = request.headers().authorization?.replace(/^Bearer /, '');
  const payload = token?.split('.')[1];
  if (!payload) {
    return undefined;
  }
  const claims = JSON.parse(
    Buffer.from(payload, 'base64url').toString('utf8'),
  ) as {user_id?: string};
  return claims.user_id;
}

/** The first day of the month before that of `day`. */
function startOfLastMonth(day: string): string {
  const [year, month] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 10);
}

export class FakeGroupsApi {
  /** Every groups call and every write, in order */
  readonly calls: Call[] = [];

  /** Answer a call differently. `path` is what follows the host. */
  override?: (call: Call) => Answer | undefined;

  private myID = '';

  constructor(readonly world: World) {}

  groupCalls(): Call[] {
    return this.calls.filter(call => call.path.startsWith('/v1/groups'));
  }

  callsTo(method: string, path: RegExp): Call[] {
    return this.calls.filter(
      call => call.method === method && path.test(call.path),
    );
  }

  private listItem(group: Group): GroupList['groups'][string] {
    const friendIDs = Object.keys(group.members).filter(id =>
      this.world.friends.includes(id),
    );
    return {
      name: group.name,
      icon: group.icon,
      role: group.members[ME]?.role ?? 'member',
      friend_ids: Object.fromEntries(friendIDs.map(id => [id, true as const])),
      has_session: Object.keys(group.sessions ?? {}).length > 0,
    };
  }

  private list(): GroupList {
    return {
      groups: Object.fromEntries(
        Object.values(this.world.groups).map(group => [
          group.id,
          this.listItem(group),
        ]),
      ),
      invites: this.world.invites,
    };
  }

  private setGroup(group: Group): Update[] {
    return [
      {onyxMethod: 'set', key: `groups_${group.id}`, value: group},
      {onyxMethod: 'set', key: 'groupList', value: this.list()},
    ];
  }

  private gone(groupID: string): Update[] {
    return [
      {onyxMethod: 'set', key: `groups_${groupID}`, value: null},
      {onyxMethod: 'set', key: 'groupList', value: this.list()},
    ];
  }

  private enter(groupID: string, name: string, icon: string): Answer {
    const group = this.world.groups[groupID] ?? {
      id: groupID,
      name,
      icon,
      created_at: Date.now(),
      members_can_invite: true,
      members: {},
      member_profiles: {},
      shares_month: false,
    };
    group.members[ME] = {
      role: Object.keys(group.members).length ? 'member' : 'owner',
      joined_at: Date.now(),
    };
    group.member_profiles[ME] = {display_name: 'Me'};
    this.world.groups[groupID] = group;
    delete this.world.invites[groupID];
    return {body: {onyxData: this.setGroup(group), groupId: groupID}};
  }

  /** Of everybody's history what the user may see, from the month of `asked` on. */
  private statisticsOf(group: Group, asked: string | null): object | undefined {
    const history = this.world.statistics?.[group.id];
    const level = group.shares_statistics;
    if (!history || !level) {
      return undefined;
    }
    const {until} = history;
    const latest = startOfLastMonth(until);
    const month = asked ? `${asked.slice(0, 7)}-01` : latest;
    const since = month < latest ? month : latest;
    const people = Object.entries(history.people)
      .filter(
        ([id]) =>
          group.members[id] && (id === ME || this.world.friends.includes(id)),
      )
      .map(([id, {shares = level, days}]) => {
        if (shares === 'month') {
          return [id, {shares}];
        }
        const isWhole = level === 'amounts' && shares === 'amounts';
        const firstDay = Object.keys(days).sort().at(0);
        return [
          id,
          {
            shares: isWhole ? 'amounts' : 'days',
            ...(firstDay && firstDay > since ? {from: firstDay} : {}),
            days: Object.fromEntries(
              Object.entries(days)
                .filter(([day]) => day >= since && day <= until)
                .map(([day, content]) => [day, isWhole ? content : true]),
            ),
          },
        ];
      });
    return {since, until, people: Object.fromEntries(people)};
  }

  /** Whoever compares only days has nobody's usual drink. */
  private monthsOf(group: Group): object | undefined {
    const months = this.world.months[group.id];
    if (!months || group.shares_statistics !== 'days') {
      return months;
    }
    const withoutUsual = (month: GroupMonth): GroupMonth => ({
      ...month,
      people: Object.fromEntries(
        Object.entries(month.people).map(([id, {usual, ...rest}]) => [
          id,
          rest,
        ]),
      ),
    });
    return {
      current: withoutUsual(months.current),
      previous: withoutUsual(months.previous),
    };
  }

  private answerGroups(call: Call): Answer {
    const {world} = this;
    const {method} = call;
    const url = new URL(call.path, 'http://fake');
    const parts = url.pathname.split('/').slice(3).filter(Boolean);
    const body = (call.body ?? {}) as Record<string, never>;
    const notFound = {status: 404, body: {jsonCode: 404, message: 'Not found'}};
    const ok = (onyxData: Update[] = [], extra = {}) => ({
      body: {onyxData, ...extra},
    });

    if (parts.length === 0) {
      return method === 'GET'
        ? ok([{onyxMethod: 'set', key: 'groupList', value: this.list()}])
        : this.enter(body.group_id, body.name, body.icon);
    }
    if (parts[0] === 'code') {
      const entry = world.codes[parts[1]];
      if (!entry) {
        return notFound;
      }
      const {name, icon} = entry.preview;
      return ok([], {
        groupPreview: parts[2] === 'preview' ? entry.preview : {name, icon},
      });
    }
    if (parts[0] === 'join') {
      const entry = world.codes[body.code];
      if (!entry) {
        return notFound;
      }
      return this.enter(entry.groupID, entry.preview.name, entry.preview.icon);
    }

    const [groupID, action, sub] = parts;
    const invite = world.invites[groupID];
    if (action === 'invite' && invite) {
      return ok([], {
        groupPreview: {
          name: invite.name,
          icon: invite.icon,
          member_count: 4,
          friend_ids: {[invite.invited_by]: true},
        },
      });
    }
    if (action === 'invites' && sub === 'respond' && invite) {
      if (body.accept) {
        return this.enter(groupID, invite.name, invite.icon);
      }
      delete world.invites[groupID];
      return ok([{onyxMethod: 'set', key: 'groupList', value: this.list()}]);
    }
    if (action === 'report') {
      return ok();
    }
    const group = world.groups[groupID];
    if (!group) {
      return notFound;
    }
    const target = body.user_id as string;
    switch (action) {
      case undefined:
        return ok(this.setGroup(group));
      case 'update':
        Object.assign(group, body);
        return ok(this.setGroup(group));
      case 'delete':
        delete world.groups[groupID];
        return ok(this.gone(groupID));
      case 'leave': {
        delete world.groups[groupID];
        return ok(this.gone(groupID));
      }
      case 'code':
        return ok([], {groupCode: {code: CODE}});
      case 'members':
        if (sub === 'remove') {
          delete group.members[target];
        } else {
          if (body.role === 'owner') {
            group.members[ME].role = 'admin';
          }
          group.members[target].role = body.role;
        }
        return ok(this.setGroup(group));
      case 'invites': {
        if (sub === 'withdraw') {
          delete group.invites?.[target];
          return ok(this.setGroup(group));
        }
        const ids = body.user_ids as unknown as string[];
        group.invites = group.invites ?? {};
        for (const id of ids) {
          group.invites[id] = {invited_by: ME, invited_at: Date.now()};
        }
        return ok(this.setGroup(group), {
          groupInvites: Object.fromEntries(ids.map(id => [id, 'invited'])),
        });
      }
      case 'compare': {
        const level = body.statistics as StatisticsLevel | undefined;
        group.shares_month = !!body.share;
        if (!body.share) {
          delete group.shares_statistics;
        } else if (level) {
          group.shares_statistics = level;
        }
        // Whatever was read at another level isn't theirs to see any more.
        const stale = ['groupMonths', 'groupStatistics'].map(key => ({
          onyxMethod: 'set',
          key: `${key}_${groupID}`,
          value: null,
        }));
        return ok([
          ...this.setGroup(group),
          ...(body.share && !level ? [] : stale),
        ]);
      }
      case 'month':
        if (!group.shares_month) {
          return {status: 409, body: {jsonCode: 409, reason: 'not_sharing'}};
        }
        return ok([
          {
            onyxMethod: 'set',
            key: `groupMonths_${groupID}`,
            value: this.monthsOf(group),
          },
        ]);
      case 'statistics': {
        const value = this.statisticsOf(group, url.searchParams.get('since'));
        return value
          ? ok([{onyxMethod: 'set', key: `groupStatistics_${groupID}`, value}])
          : {status: 409, body: {jsonCode: 409, reason: 'not_sharing'}};
      }
      case 'feed': {
        const items = Object.fromEntries(
          (world.feed[groupID] ?? []).map(({owner, id, session}) => [
            `${owner}_${id}`,
            {owner_uid: owner, session_id: id, session},
          ]),
        );
        return ok(
          [
            {onyxMethod: 'set', key: `groupFeed_${groupID}`, value: {items}},
            this.profiles(Object.keys(world.people)),
          ],
          {feedPage: {nextCursor: null}},
        );
      }
      case 'sessions':
        if (sub) {
          return ok([], {joinCode: SESSION_CODE});
        }
        group.sessions = {
          ...group.sessions,
          [body.session_id]: {
            start_time: Date.now(),
            host_id: ME,
            member_ids: [ME],
            other_count: 0,
            is_member: true,
          },
        };
        return ok(this.setGroup(group));
      default:
        return notFound;
    }
  }

  private profiles(ids: string[]): Update {
    return {
      onyxMethod: 'merge',
      key: 'userDataList',
      value: Object.fromEntries(
        ids
          .filter(id => this.world.people[id])
          .map(id => [
            id,
            {
              profile: {
                display_name: this.world.people[id].name,
                photo_url: this.world.people[id].photo ?? '',
              },
            },
          ]),
      ),
    };
  }

  private rewriteAppOpen(updates: Update[]): Update[] {
    const {world} = this;
    for (const update of updates) {
      const value = update.value as Record<string, any> | null;
      if (update.key === 'userDataList' && value?.[this.myID]) {
        const me = value[this.myID];
        const without = (held: object | undefined) =>
          Object.fromEntries(Object.keys(held ?? {}).map(id => [id, null]));
        me.friends = {
          ...without(me.friends),
          ...Object.fromEntries(world.friends.map(id => [id, true])),
        };
        me.friend_requests = without(me.friend_requests);
        me.session_invites = null;
      }
      if (update.key === 'preferences' && value) {
        Object.assign(value, world.preferences);
        value.feed_intro_seen_at = value.feed_intro_seen_at ?? Date.now();
        if (world.theme) {
          value.theme = world.theme;
        }
        if (world.locale) {
          value.locale = world.locale;
        }
      }
      if (update.key === 'dataVisibility' && world.hidesFromAll) {
        update.value = {...value, hide_from_all: true};
      }
      if (update.key === 'preferredTheme' && world.theme) {
        update.value = world.theme;
      }
      if (update.key === 'nvp_preferredLocale' && world.locale) {
        update.value = world.locale;
      }
    }
    const config = updates.find(update => update.key === 'config');
    if (config) {
      config.value = {
        ...(config.value as object),
        feature_flags: world.flags,
      };
    }
    const profiles = this.profiles(Object.keys(world.people));
    return [...updates, profiles];
  }

  private endOwnSessions(body: {onyxData?: Update[]}): void {
    for (const update of body.onyxData ?? []) {
      if (update.key !== 'cachedDrinkingSessions' || !update.value) {
        continue;
      }
      const byUser = update.value as Record<string, Record<string, any> | null>;
      for (const session of Object.values(byUser[this.myID] ?? {})) {
        if (session?.ongoing) {
          session.ongoing = false;
          session.end_time = session.end_time ?? session.start_time;
        }
      }
    }
  }

  private async handle(route: Route): Promise<void> {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    const headers = {
      'access-control-allow-origin': request.headers().origin ?? '*',
      'access-control-allow-credentials': 'true',
      'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
      'access-control-allow-headers':
        request.headers()['access-control-request-headers'] ?? '*',
      'access-control-expose-headers': '*',
    };
    if (method === 'OPTIONS') {
      await route.fulfill({status: 204, headers});
      return;
    }
    this.myID = userIDOf(request) ?? this.myID;
    const toFake = (text: string) =>
      this.myID ? text.replaceAll(this.myID, ME) : text;
    const toReal = (value: unknown) =>
      JSON.stringify(value).replaceAll(ME, this.myID);
    const send = (status: number, body: unknown) =>
      route.fulfill({
        status,
        headers: {...headers, 'content-type': 'application/json'},
        body: toReal(body),
      });

    let postData: unknown;
    try {
      postData = JSON.parse(toFake(request.postData() ?? 'null'));
    } catch {
      postData = request.postData();
    }
    const call = {
      method,
      path: toFake(url.pathname + url.search),
      body: postData,
    };
    const isGroups = url.pathname.startsWith('/v1/groups');
    if (isGroups || method !== 'GET') {
      this.calls.push(call);
      const overridden = this.override?.(call);
      if (overridden?.hang) {
        return;
      }
      const answer =
        overridden ?? (isGroups ? this.answerGroups(call) : {body: {}});
      await send(answer.status ?? 200, {
        jsonCode: answer.status ?? 200,
        onyxData: [],
        ...answer.body,
      });
      return;
    }

    if (url.pathname === '/v1/users/batch') {
      const asked = decodeURIComponent(url.search);
      const fakes = Object.keys(this.world.people).filter(id =>
        asked.includes(id),
      );
      if (fakes.length) {
        await send(200, {jsonCode: 200, onyxData: [this.profiles(fakes)]});
        return;
      }
      await route.fallback();
      return;
    }
    const {sessionPreview} = this.world;
    if (
      sessionPreview &&
      url.pathname === `/v1/shared-sessions/join/${SESSION_CODE}`
    ) {
      await send(200, {jsonCode: 200, onyxData: [], sessionPreview});
      return;
    }
    const isOpen = url.pathname === '/v1/app/open';
    const isSessions = /^\/v1\/users\/[^/]+\/sessions$/.test(url.pathname);
    if (!isOpen && !isSessions) {
      await route.fallback();
      return;
    }
    const response = await route.fetch();
    if (!response.ok()) {
      await route.fulfill({response});
      return;
    }
    const body = (await response.json()) as {onyxData?: Update[]};
    this.endOwnSessions(body);
    if (isOpen) {
      body.onyxData = this.rewriteAppOpen(body.onyxData ?? []);
    }
    await route.fulfill({response, json: JSON.parse(toReal(body))});
  }

  /** Attach before the first navigation. */
  async install(page: Page): Promise<void> {
    await page.route(isApi, route => this.handle(route));
  }
}
