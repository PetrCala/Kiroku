import {isDeepStrictEqual} from 'node:util';
import type {Answer} from './groups';

/**
 * The server behind the specs of joined sessions (docs/joined-sessions.md): a
 * stand-in for kiroku-api, in memory, that several people talk to. What one of
 * them does is there for the others, and each has a log of numbered updates
 * like the real one's. There's no browser in here; `joinedSessions.ts` puts it
 * behind one per person.
 *
 * It keeps the server's rules where a spec could be fooled by their absence:
 * who is in a link, whom a round reaches, what a friend may see, and what the
 * others in a link are sent when somebody's session there changes. Elsewhere
 * it's plain. Blocks, bans, rate limits, photos and shared sessions aren't in it.
 *
 * The specs of the morning recap use it too, with one person and a time of its
 * own (`startsAt`).
 */

/** Two friends, who are the default world. */
export const KUBA = 'e2e-joined-kuba';
export const JANA = 'e2e-joined-jana';
/** For worlds with more people in them */
export const TERKA = 'e2e-joined-terka';
export const ADAM = 'e2e-joined-adam';

export const NAMES: Record<string, string> = {
  [KUBA]: 'Kuba Dvořák',
  [JANA]: 'Jana Nováková',
  [TERKA]: 'Terka Malá',
  [ADAM]: 'Adam Cizí',
};

/** Remote flag overrides served on app open. They replace the dev database's. */
export const FLAGS: Record<string, boolean> = {
  JOINED_SESSIONS: true,
  SESSION_FEED: true,
  // Joined sessions only count with these two on as well.
  SESSION_OPS: true,
  SESSIONS_V2_SCHEMA: true,
  // On in test builds, and they'd put doors of their own on the same screens.
  SHARED_SESSIONS: false,
  GROUPS: false,
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** How long before somebody was there a round may still reach them */
const ROUND_SLACK = 10 * MINUTE;
/** The most of a drink that can be poured for somebody else */
const MAX_POURED_COUNT = 10;
/** The most drinks one person can put into somebody else's session */
const MAX_POURED_ENTRIES = 50;
const INVITE_LIFETIME = 7 * DAY;
/** Ended sessions further apart than this weren't one evening */
const MAX_APART = DAY;
/** Where everybody's log starts. Zero reads as "none" in the app. */
const FIRST_UPDATE_ID = 100;
/** A client this far behind gets everything again instead of the log. */
const MAX_REPLAY = 500;
const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const TIMEZONE = 'Europe/Prague';

type Json = Record<string, unknown>;

export type Entry = {
  ts: number;
  key: string;
  count: number;
  source?: string;
  volume_ml?: number;
  /** A fraction, as the app stores it: 0.05 for 5 % */
  abv?: number;
  author_uid: string;
  target_uid: string;
  created_at: number;
  edited_at?: number;
  deleted?: boolean;
  round_id?: string;
  /** On a drink somebody else logged here: who */
  poured_by?: string;
  /** On the own drink of whoever poured: whom else it reached */
  round_targets?: Record<string, string>;
};

export type Session = {
  id: string;
  schema_version: 2;
  start_time: number;
  end_time: number;
  ongoing: boolean;
  type: 'live' | 'edit';
  visibility: 'friends' | 'private';
  timezone?: string;
  name?: string;
  note?: string;
  caption?: string;
  blackout?: boolean;
  entries?: Record<string, Entry>;
  joined_id?: string;
  /** Only to have a session a join refuses */
  shared?: boolean;
};

export type JoinedVia = 'start' | 'code' | 'invite';

type ActiveMember = {
  status: 'active';
  session_id: string;
  joined_at: number;
  joined_via: JoinedVia;
};

type InvitedMember = {
  status: 'invited';
  invited_by: string;
  invited_at: number;
};

/** The link as the server keeps it */
export type Link = {
  id: string;
  created_at: number;
  code?: string;
  code_by?: string;
  members: Record<string, ActiveMember | InvitedMember>;
};

export type OnyxUpdate = {
  onyxMethod: 'merge' | 'set';
  key: string;
  value: unknown;
};

/** One update in somebody's log, and the push that would carry it */
export type LoggedUpdate = {
  lastUpdateID: number;
  previousUpdateID: number;
  onyxData: OnyxUpdate[];
};

/** A request as somebody's app made it, with the path's query */
export type WorldRequest = {method: string; path: string; body?: unknown};

export type WorldCall = WorldRequest & {
  person: string;
  body: unknown;
  /** Whether the world has an answer of its own to it, or just said yes */
  isKnown: boolean;
};

export type WorldOptions = {
  /** Who there is: their id and name. Kuba and Jana by default. */
  people?: Record<string, string>;
  /** Pairs of friends. Everybody with everybody by default. */
  friends?: Array<[string, string]>;
  flags?: Record<string, boolean>;
  locale?: 'en' | 'cs_cz';
  theme?: 'light' | 'dark';
  /**
   * The time it is when the world is made (ms), for a spec about one hour of
   * the day. It runs on from there, and `JoinedStage` sets the browsers' clocks
   * by it. The real time without it.
   *
   * Pick one ahead of the real time. Firebase asks for a new token when the
   * stored one looks too old. By a clock that's behind it never does, and an
   * expired one gets the user signed out.
   */
  startsAt?: number;
};

/** What a handler answers beside the updates it told people of */
type Result = {
  /** Fields next to `onyxData` */
  sidecars?: Json;
  /** Updates of a read, which aren't logged */
  read?: OnyxUpdate[];
  /** The whole body, for the few answers that aren't in the usual envelope */
  raw?: Json;
};

type Handler = (person: string, params: string[], input: Input) => Result;

type Input = {query: URLSearchParams; body: Json};

type Route = [method: string, pattern: RegExp, handler: Handler];

/** A request the server turns down */
class Refusal extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details: Json = {},
  ) {
    super(message);
  }
}

const NOT_FOUND = 'This link leads nowhere';

const has = (record: object, key: string) =>
  Object.prototype.hasOwnProperty.call(record, key);

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const merge = (key: string, value: unknown): OnyxUpdate => ({
  onyxMethod: 'merge',
  key,
  value,
});

const set = (key: string, value: unknown): OnyxUpdate => ({
  onyxMethod: 'set',
  key,
  value,
});

/** The fields `names` of `source` that are there */
function pick<T extends object, K extends keyof T>(
  source: T,
  names: readonly K[],
): Pick<T, K> {
  return Object.fromEntries(
    names
      .filter(name => source[name] !== undefined && source[name] !== null)
      .map(name => [name, source[name]]),
  ) as Pick<T, K>;
}

/** How far apart two sessions are, 0 when they overlap */
function distance(
  a: {start: number; end: number},
  b: {start: number; end: number},
): number {
  return Math.max(0, a.start - b.end, b.start - a.end);
}

const MARKERS = ['poured_by', 'round_targets', 'round_id'] as const;
const EDITABLE = ['ts', 'key', 'count', 'volume_ml', 'abv'];
const DRAWING_PREFERENCES = [
  'drinks_to_units',
  'units_to_colors',
  'session_color_palette',
  'first_day_of_week',
];

/** A session as a friend's own page of it gets it */
function toFriendSession(session: Session): Json {
  const {joined_id: joinedID, note, entries, ...rest} = session;
  return {
    ...rest,
    note: null,
    ...(entries && {
      entries: Object.fromEntries(
        Object.entries(entries).map(([id, entry]) => {
          const {poured_by: by, round_targets: targets, ...shown} = entry;
          return [id, shown];
        }),
      ),
    }),
  };
}

/** What of a session leaves the server for others, beside its drinks */
const FEED_FIELDS = [
  'schema_version',
  'name',
  'caption',
  'start_time',
  'end_time',
  'timezone',
  'type',
  'ongoing',
  'blackout',
] as const;

/** A session as the feed and the joint page carry it: only what's named here */
function toFeedSession(session: Session): Json & {
  entries?: Record<string, Json>;
} {
  const drinks = Object.entries(session.entries ?? {}).filter(
    ([, entry]) => !entry.deleted,
  );
  return {
    ...pick(session, FEED_FIELDS),
    ...(drinks.length > 0 && {
      entries: Object.fromEntries(
        drinks.map(([id, entry]) => [
          id,
          pick(entry, ['ts', 'key', 'count', 'volume_ml', 'abv']),
        ]),
      ),
    }),
  };
}

/** One person's session in a link */
type Part = {joinedID: string; owner: string; session: Session};

const itemID = ({owner, session}: Pick<Part, 'owner' | 'session'>) =>
  `${owner}_${session.id}`;

function toItem({joinedID, owner, session}: Part): Json {
  return {
    owner_uid: owner,
    session_id: session.id,
    session: toFeedSession(session),
    joined_id: joinedID,
  };
}

/**
 * The same for a push, which is merged into whatever a device has of it: whole,
 * with `null` for every field and drink that isn't there now.
 */
function toPushedItem(part: Part, before: Session | undefined): Json {
  const {entries: drinks, ...shown} = toFeedSession(part.session);
  const held = before?.entries ?? {};
  const pushDrink = (id: string): Json | null => {
    const drink = drinks?.[id];
    if (!drink) {
      return null;
    }
    const lost = (['volume_ml', 'abv'] as const).filter(
      field => drink[field] === undefined && held[id]?.[field] !== undefined,
    );
    return {...drink, ...Object.fromEntries(lost.map(field => [field, null]))};
  };
  const ids = Object.keys({...held, ...part.session.entries});
  return {
    ...toItem(part),
    session: {
      ...Object.fromEntries(FEED_FIELDS.map(field => [field, null])),
      ...shown,
      drinks: null,
      entries: drinks
        ? Object.fromEntries(ids.map(id => [id, pushDrink(id)]))
        : null,
    },
  };
}

/** Whether nobody else can tell one from the other */
function looksSame(a: Session, b: Session): boolean {
  const seen = (session: Session) =>
    session.visibility === 'private' ? null : toFeedSession(session);
  return isDeepStrictEqual(seen(a), seen(b));
}

/** When a session ended, for the people it was joined with */
const endOf = (session: Session) =>
  session.ongoing ? undefined : session.end_time;

export class JoinedWorld {
  /** Every call, from everybody, in the order they came */
  readonly calls: WorldCall[] = [];

  /** Answer a call differently than the world would: an error, or never. */
  override?: (call: WorldCall) => Answer | undefined;

  readonly flags: Record<string, boolean>;

  readonly people: Record<string, string>;

  private readonly friends: Record<string, Set<string>> = {};

  private readonly sessions: Record<string, Record<string, Session>> = {};

  private readonly links: Record<string, Link> = {};

  /** Pending invites, by whom they're for and the link */
  private readonly invites: Record<string, Record<string, Json>> = {};

  private readonly logs: Record<string, LoggedUpdate[]> = {};

  /** What the request being answered tells each person */
  private telling = new Map<string, OnyxUpdate[]>();

  private idCount = 0;

  /** Whether the time here isn't the real one */
  readonly hasOwnTime: boolean;

  /** How far ahead of the real time it is here */
  private ahead: number;

  private readonly locale: string;

  private readonly theme: string;

  constructor(options: WorldOptions = {}) {
    this.people = options.people ?? pick(NAMES, [KUBA, JANA]);
    this.flags = {...FLAGS, ...options.flags};
    this.hasOwnTime = options.startsAt !== undefined;
    this.ahead =
      options.startsAt === undefined ? 0 : options.startsAt - Date.now();
    this.locale = options.locale ?? 'en';
    this.theme = options.theme ?? 'dark';
    const ids = Object.keys(this.people);
    ids.forEach(id => {
      this.friends[id] = new Set();
      this.sessions[id] = {};
      this.invites[id] = {};
      this.logs[id] = [];
    });
    const pairs =
      options.friends ??
      ids.flatMap((a, index) =>
        ids.slice(index + 1).map((b): [string, string] => [a, b]),
      );
    pairs.forEach(([a, b]) => {
      this.friends[a].add(b);
      this.friends[b].add(a);
    });
  }

  // What a spec sets up and looks at

  /** What time it is for the server */
  now(): number {
    return Date.now() + this.ahead;
  }

  /** Make it later. With browsers open, use `JoinedStage.passTime`. */
  passTime(ms: number): void {
    this.ahead += ms;
  }

  /**
   * Put a session there from the start, without telling anybody. An evening
   * that ended two hours ago, unless `fields` say otherwise.
   */
  addSession(person: string, fields: Partial<Session> = {}): Session {
    const end = fields.end_time ?? this.now() - 2 * HOUR;
    const session: Session = {
      id: this.newID('Session'),
      schema_version: 2,
      start_time: end - 3 * HOUR,
      end_time: end,
      ongoing: false,
      type: 'live',
      visibility: 'friends',
      timezone: TIMEZONE,
      ...fields,
    };
    this.sessions[person][session.id] = session;
    return session;
  }

  /** Join sessions that are there already, without telling anybody. */
  addLink(parts: Array<[person: string, sessionID: string]>): Link {
    const starts = parts.map(
      ([person, sessionID]) => this.sessions[person][sessionID].start_time,
    );
    const link: Link = {
      id: this.newID('Joined'),
      created_at: Math.min(...starts),
      members: {},
    };
    this.links[link.id] = link;
    parts.forEach(([person, sessionID], index) => {
      this.sessions[person][sessionID].joined_id = link.id;
      link.members[person] = {
        status: 'active',
        session_id: sessionID,
        joined_at: starts[index],
        joined_via: index === 0 ? 'start' : 'invite',
      };
    });
    return link;
  }

  session(person: string, sessionID: string): Session | undefined {
    return this.sessions[person][sessionID];
  }

  sessionsOf(person: string): Session[] {
    return Object.values(this.sessions[person]);
  }

  liveSession(person: string): Session | undefined {
    return this.sessionsOf(person).find(session => session.ongoing);
  }

  /** Somebody's drinks in a session, without the deleted ones */
  drinks(person: string, sessionID: string): Array<Entry & {id: string}> {
    return Object.entries(this.session(person, sessionID)?.entries ?? {})
      .filter(([, entry]) => !entry.deleted)
      .map(([id, entry]) => ({...entry, id}));
  }

  link(joinedID: string): Link | undefined {
    return this.links[joinedID];
  }

  /** Who is in the link, by the rule everything here goes by */
  membersOf(joinedID: string): string[] {
    return Object.keys(this.links[joinedID]?.members ?? {}).filter(
      person => !!this.partOf(joinedID, person),
    );
  }

  /** The newest update in somebody's log */
  latestUpdate(person: string): LoggedUpdate | undefined {
    return this.logs[person].at(-1);
  }

  /** The first update in somebody's log after `updateID` */
  updateAfter(person: string, updateID: number): LoggedUpdate | undefined {
    return this.logs[person].find(({lastUpdateID: id}) => id > updateID);
  }

  lastUpdateID(person: string): number {
    return this.latestUpdate(person)?.lastUpdateID ?? FIRST_UPDATE_ID;
  }

  callsTo(method: string, pattern: RegExp, person?: string): WorldCall[] {
    return this.calls.filter(
      call =>
        call.method === method &&
        pattern.test(call.path) &&
        (person === undefined || call.person === person),
    );
  }

  forgetCalls(): void {
    this.calls.length = 0;
  }

  // The server

  /**
   * Answer one request of somebody's. Also the way for a spec to act as
   * somebody without a browser: the same request their app would make.
   */
  handle(
    person: string,
    {method, path, body = null}: WorldRequest,
  ): Answer & {status: number; body: Json} {
    const url = new URL(path, 'https://world.test');
    const route = this.routes.find(
      ([routeMethod, pattern]) =>
        routeMethod === method && pattern.test(url.pathname),
    );
    const call = {person, method, path, body, isKnown: !!route};
    this.calls.push(call);
    const special = this.override?.(call);
    if (special) {
      return {
        ...special,
        status: special.status ?? 200,
        body: special.body ?? {jsonCode: 200, onyxData: []},
      };
    }
    if (!route) {
      return {status: 200, body: {jsonCode: 200, onyxData: []}};
    }
    const [, pattern, handler] = route;
    const params = (pattern.exec(url.pathname) ?? [])
      .slice(1)
      .map(decodeURIComponent);
    this.telling = new Map();
    const before = this.allParts();
    try {
      const {sidecars, read, raw} = handler(person, params, {
        query: url.searchParams,
        body: isObject(body) ? body : {},
      });
      this.tellOfParts(before);
      const own = this.publishAll(person);
      return {
        status: 200,
        body: raw ?? {
          jsonCode: 200,
          ...own,
          onyxData: structuredClone([
            ...(own?.onyxData ?? []),
            ...(read ?? []),
          ]),
          ...sidecars,
        },
      };
    } catch (error) {
      if (!(error instanceof Refusal)) {
        throw error;
      }
      return {
        status: error.status,
        body: {
          ...error.details,
          jsonCode: error.status,
          message: error.message,
          onyxData: [],
        },
      };
    }
  }

  private readonly routes: Route[] = [
    ['GET', /^\/v1\/healthz$/, () => ({raw: {status: 'ok'}})],
    ['POST', /^\/v1\/pusher\/auth$/, () => ({raw: {auth: 'e2e:e2e'}})],
    ['GET', /^\/v1\/app\/open$/, (me, _, {query}) => this.appOpen(me, query)],
    ['GET', /^\/v1\/updates$/, (me, _, {query}) => this.updates(me, query)],
    ['GET', /^\/v1\/feed$/, (me, _, {query}) => this.feed(me, query)],
    [
      'GET',
      /^\/v1\/notifications$/,
      () => ({read: [set('notifications', {items: {}})]}),
    ],
    ['GET', /^\/v1\/images\/session-photos$/, () => ({sidecars: {photos: {}}})],

    [
      'GET',
      /^\/v1\/users\/batch$/,
      (me, _, {query}) => ({
        read: (query.get('uids') ?? '')
          .split(',')
          .filter(uid => has(this.people, uid))
          .flatMap(uid => [
            this.profileUpdate(uid),
            this.statusUpdate(me, uid),
          ]),
      }),
    ],
    [
      'GET',
      /^\/v1\/users\/([^/]+)\/profile$/,
      (_, [uid]) => ({read: [this.profileUpdate(this.known(uid))]}),
    ],
    [
      'GET',
      /^\/v1\/users\/([^/]+)\/preferences$/,
      (me, [uid]) => ({
        read:
          me === uid
            ? [set('preferences', this.preferences())]
            : this.drawingUpdates(this.known(uid)),
      }),
    ],
    [
      'GET',
      /^\/v1\/users\/([^/]+)\/status$/,
      (me, [uid]) => ({read: [this.statusUpdate(me, this.known(uid))]}),
    ],
    [
      'GET',
      /^\/v1\/users\/([^/]+)\/friends$/,
      (_, [uid]) => ({
        read: [
          merge('userDataList', {
            [uid]: {friends: this.friendMap(this.known(uid))},
          }),
        ],
      }),
    ],
    [
      'GET',
      /^\/v1\/users\/([^/]+)\/sessions$/,
      (me, [uid], {query}) => this.sessionList(me, this.known(uid), query),
    ],
    [
      'GET',
      /^\/v1\/users\/([^/]+)\/sessions\/([^/]+)$/,
      (me, [uid, sessionID]) => this.oneSession(me, this.known(uid), sessionID),
    ],

    ['POST', /^\/v1\/sessions\/ops$/, (me, _, {body}) => this.op(me, body)],
    [
      'POST',
      /^\/v1\/sessions\/update$/,
      (me, _, {body}) => this.updateSession(me, body),
    ],
    [
      'POST',
      /^\/v1\/sessions\/delete$/,
      (me, _, {body}) => this.deleteSession(me, String(body.sessionId)),
    ],

    [
      'GET',
      /^\/v1\/shared-sessions\/join\/([^/]+)$/,
      (_, [code], {query}) => this.preview(code, query.get('joined') === '1'),
    ],
    [
      'POST',
      /^\/v1\/joined-sessions\/code$/,
      (me, _, {body}) => this.code(me, String(body.sessionId), false),
    ],
    [
      'POST',
      /^\/v1\/joined-sessions\/code\/reset$/,
      (me, _, {body}) => this.code(me, String(body.sessionId), true),
    ],
    [
      'POST',
      /^\/v1\/joined-sessions\/invite$/,
      (me, _, {body}) =>
        this.invite(me, String(body.sessionId), body.userIds as string[]),
    ],
    [
      'POST',
      /^\/v1\/joined-sessions\/([^/]+)\/invite\/cancel$/,
      (me, [id], {body}) => this.cancelInvite(me, id, String(body.userId)),
    ],
    [
      'POST',
      /^\/v1\/joined-sessions\/([^/]+)\/invite\/respond$/,
      (me, [id], {body}) => this.respond(me, id, body),
    ],
    [
      'POST',
      /^\/v1\/joined-sessions\/join$/,
      (me, _, {body}) => {
        const link = this.linkByCode(String(body.code));
        if (!link || !this.isLive(link)) {
          throw new Refusal(404, NOT_FOUND);
        }
        return this.join(me, link, 'code', body);
      },
    ],
    [
      'POST',
      /^\/v1\/joined-sessions\/leave$/,
      (me, _, {body}) => this.leave(me, String(body.sessionId)),
    ],
    [
      'GET',
      /^\/v1\/joined-sessions\/([^/]+)\/entries$/,
      (me, [id]) => this.jointEntries(me, id),
    ],
    [
      'GET',
      /^\/v1\/joined-sessions\/([^/]+)$/,
      (me, [id]) => {
        if (!this.partOf(id, me)) {
          throw new Refusal(404, NOT_FOUND);
        }
        return {read: [this.wholeLink(this.links[id])]};
      },
    ],
  ];

  // Telling people

  private tell(person: string, ...updates: OnyxUpdate[]): void {
    this.telling.set(person, [
      ...(this.telling.get(person) ?? []),
      ...structuredClone(updates),
    ]);
  }

  /** Log what everybody was told in one request, and hand `caller` theirs. */
  private publishAll(caller: string): LoggedUpdate | undefined {
    this.telling.forEach((onyxData, person) => {
      const previousUpdateID = this.lastUpdateID(person);
      this.logs[person].push({
        lastUpdateID: previousUpdateID + 1,
        previousUpdateID,
        onyxData,
      });
    });
    return this.telling.has(caller) ? this.latestUpdate(caller) : undefined;
  }

  /** Tell `owner` of a change to a session of theirs. */
  private tellSession(owner: string, sessionID: string, patch: unknown): void {
    this.tell(
      owner,
      merge('cachedDrinkingSessions', {[owner]: {[sessionID]: patch}}),
    );
  }

  /**
   * The same when it comes from somebody else, or from the link: with enough of
   * the session that it isn't a torn one on a device that didn't have it.
   */
  private tellWithHead(owner: string, session: Session, patch: Json): void {
    this.tellSession(owner, session.id, {
      start_time: session.start_time,
      ongoing: session.ongoing,
      ...patch,
    });
  }

  /** Every session that is in a link, as it is at this moment */
  private allParts(): Part[] {
    return Object.keys(this.links).flatMap(joinedID =>
      this.membersOf(joinedID).flatMap(owner => {
        const session = this.partOf(joinedID, owner);
        return session
          ? [{joinedID, owner, session: structuredClone(session)}]
          : [];
      }),
    );
  }

  /**
   * After a request, tell the people in each link what it did to the sessions in
   * it, compared with how they were `before`. First that somebody's is over, or
   * was over at another time, to everybody. Then what the others hold of the
   * session, and nothing when they can't tell a difference: it's whole for whoever
   * sees it, and whoever doesn't hears only when that changes.
   */
  private tellOfParts(before: Part[]): void {
    const isSame = (a: Part) => (b: Part) =>
      a.joinedID === b.joinedID && itemID(a) === itemID(b);
    const now = this.allParts();
    now.forEach(part => {
      const was = before.find(isSame(part));
      if (was && endOf(was.session) !== endOf(part.session)) {
        this.tellEnded(part);
      }
    });
    before
      .filter(part => !now.some(isSame(part)))
      .forEach(part => {
        const isStillIn = !!this.partOf(part.joinedID, part.owner);
        this.tellEntries(part, () => ({
          items: {[itemID(part)]: null},
          others: isStillIn ? {} : {[part.owner]: null},
        }));
      });
    now.forEach(part => {
      const {owner, session} = part;
      const was = before.find(isSame(part))?.session;
      if (was && looksSame(was, session)) {
        return;
      }
      this.tellEntries(part, viewer => {
        const isShown = this.canSee(viewer, owner, session);
        if (!isShown && was && !this.canSee(viewer, owner, was)) {
          return undefined;
        }
        return {
          items: {[itemID(part)]: isShown ? toPushedItem(part, was) : null},
          others: {[owner]: isShown ? null : this.profile(owner)},
        };
      });
    });
  }

  /** Tell everybody in the link but the owner of a session of what they hold. */
  private tellEntries(
    {joinedID, owner}: Part,
    newsFor: (viewer: string) => Json | undefined,
  ): void {
    this.membersOf(joinedID)
      .filter(viewer => viewer !== owner)
      .forEach(viewer => {
        const news = newsFor(viewer);
        if (news) {
          this.tell(
            viewer,
            merge(`joinedEntries_${joinedID}`, {as_of: this.now(), ...news}),
          );
        }
      });
  }

  /** Tell everybody in the link when somebody's session was over. */
  private tellEnded({joinedID, owner, session}: Part): void {
    const link = this.links[joinedID];
    const patch = {
      members: {[owner]: {ended_at: endOf(session) ?? null}},
      ...this.wireCode(link),
    };
    this.membersOf(joinedID).forEach(person =>
      this.tell(person, merge(`joinedSessions_${joinedID}`, patch)),
    );
  }

  /** Tell everybody in the link but `except`. */
  private tellLink(link: Link, except: string, patch: Json): void {
    this.membersOf(link.id)
      .filter(person => person !== except)
      .forEach(person =>
        this.tell(person, merge(`joinedSessions_${link.id}`, patch)),
      );
  }

  // Opening the app

  private appOpen(me: string, query: URLSearchParams): Result {
    const current = this.lastUpdateID(me);
    const config = set('config', {
      app_settings: {min_supported_version: '0.0.1'},
      maintenance: {maintenance_mode: false},
      terms_last_updated: 1,
      feature_flags: this.flags,
    });
    if (query.has('updateIDFrom')) {
      const gap = current - Number(query.get('updateIDFrom'));
      if (gap === 0) {
        return {read: [config]};
      }
      if (gap > 0 && gap <= MAX_REPLAY) {
        return {
          read: [...this.logged(me, current - gap, current), config],
          sidecars: {lastUpdateID: current},
        };
      }
    }
    const from = Number(query.get('sessionsFrom') ?? 0);
    const sessions = Object.fromEntries(
      Object.entries(this.sessions[me]).filter(
        ([, session]) => session.ongoing || session.start_time >= from,
      ),
    );
    const lists = {
      friends: null,
      friend_requests: null,
      session_invites: null,
      joined_invites: null,
      blocked: null,
    };
    return {
      read: [
        merge('session', {userID: me, email: `${me}@example.com`}),
        merge('userDataList', {[me]: lists}),
        merge('userDataList', {[me]: this.userNode(me)}),
        set('nvp_termsAcceptedVersion', 1),
        merge('nvp_onboarding', {completed_at: 1}),
        merge('cachedDrinkingSessions', {[me]: null}),
        merge('cachedDrinkingSessions', {[me]: sessions}),
        set('dataVisibility', null),
        set('preferences', this.preferences()),
        set('nvp_preferredLocale', this.locale),
        set('preferredTheme', this.theme),
        set('notifications', {items: {}}),
        config,
      ],
      sidecars: {lastUpdateID: current},
    };
  }

  private updates(me: string, query: URLSearchParams): Result {
    const to = Math.min(
      Number(query.get('to') ?? Infinity),
      this.lastUpdateID(me),
    );
    return {
      read: this.logged(me, Number(query.get('from') ?? 0), to),
      sidecars: {lastUpdateID: to},
    };
  }

  /** The log after `from`, up to and with `to` */
  private logged(person: string, from: number, to: number): OnyxUpdate[] {
    return this.logs[person]
      .filter(({lastUpdateID: id}) => id > from && id <= to)
      .flatMap(({onyxData}) => onyxData);
  }

  // People

  private known(uid: string): string {
    if (!has(this.people, uid)) {
      throw new Refusal(404, 'No such user');
    }
    return uid;
  }

  private profile(uid: string): {display_name: string; photo_url: string} {
    return {display_name: this.people[uid], photo_url: ''};
  }

  private friendMap(uid: string): Record<string, true> {
    return Object.fromEntries(
      [...this.friends[uid]].map((friend): [string, true] => [friend, true]),
    );
  }

  private userNode(me: string): Json {
    const starts = this.sessionsOf(me).map(session => session.start_time);
    return {
      friends: this.friendMap(me),
      friend_requests: {},
      session_invites: {},
      blocked: {},
      joined_invites: this.openInvites(me),
      profile: {...this.profile(me), username_chosen: true},
      timezone: {selected: TIMEZONE, automatic: false},
      agreed_to_terms_at: this.now(),
      agreed_to_terms_version: 1,
      onboarding: {completed_at: 1},
      ...(starts.length > 0 && {earliest_session_at: Math.min(...starts)}),
    };
  }

  private preferences(): Json {
    return {
      first_day_of_week: 'Monday',
      units_to_colors: {orange: 10, yellow: 5},
      drinks_to_units: {
        small_beer: 0.5,
        beer: 1,
        cocktail: 1.5,
        other: 1,
        strong_shot: 1,
        weak_shot: 0.5,
        wine: 1,
      },
      session_color_palette: {
        green: '#3DA35D',
        yellow: '#FFD21F',
        orange: '#FF9226',
        red: '#F0443A',
        black: '#000000',
      },
      use_own_palette_for_others: false,
      theme: this.theme,
      locale: this.locale,
      feed_intro_seen_at: 1,
      location_prompt_seen: true,
    };
  }

  private profileUpdate(uid: string): OnyxUpdate {
    return merge('userDataList', {[uid]: {profile: this.profile(uid)}});
  }

  /** What it takes to draw somebody else's session in their own colours */
  private drawingUpdates(uid: string): OnyxUpdate[] {
    return [
      merge('userDataList', {[uid]: {preferences: null}}),
      merge('userDataList', {
        [uid]: {preferences: pick(this.preferences(), DRAWING_PREFERENCES)},
      }),
    ];
  }

  private statusUpdate(me: string, uid: string): OnyxUpdate {
    const latest = this.visibleSessions(me, uid)[0];
    return merge('userDataList', {
      [uid]: {
        user_status: {
          last_online: this.now(),
          latest_session_id: latest?.id ?? null,
          latest_session: latest ? toFriendSession(latest) : null,
        },
      },
    });
  }

  // Reading sessions

  private canSee(viewer: string, owner: string, session: Session): boolean {
    return (
      viewer === owner ||
      (this.friends[viewer].has(owner) && session.visibility !== 'private')
    );
  }

  /** The sessions of `owner` that `viewer` may see, newest first */
  private visibleSessions(viewer: string, owner: string): Session[] {
    return this.sessionsOf(owner)
      .filter(session => this.canSee(viewer, owner, session))
      .sort((a, b) => b.start_time - a.start_time);
  }

  private sessionList(
    me: string,
    owner: string,
    query: URLSearchParams,
  ): Result {
    if (me !== owner && !this.friends[me].has(owner)) {
      return {read: [merge('cachedDrinkingSessions', {[owner]: null})]};
    }
    const from = Number(query.get('from') ?? 0);
    const before = Number(query.get('before') ?? Infinity);
    const all = this.visibleSessions(me, owner).filter(
      ({start_time: start}) => start >= from && start < before,
    );
    const limit = query.has('limit') ? Number(query.get('limit')) : all.length;
    const page = all.slice(0, limit);
    const rows = Object.fromEntries(
      page.map(session => [
        session.id,
        me === owner ? session : toFriendSession(session),
      ]),
    );
    return {
      read: [merge('cachedDrinkingSessions', {[owner]: rows})],
      ...(query.has('limit') && {
        sidecars: {
          sessionsPage: {
            nextCursor:
              page.length < all.length ? page.at(-1)?.start_time : null,
            count: page.length,
          },
        },
      }),
    };
  }

  private oneSession(me: string, owner: string, sessionID: string): Result {
    const session = this.sessions[owner][sessionID];
    if (!session || !this.canSee(me, owner, session)) {
      return {
        read: [merge('cachedDrinkingSessions', {[owner]: {[sessionID]: null}})],
        sidecars: {session: null},
      };
    }
    const shown = me === owner ? session : toFriendSession(session);
    return {sidecars: {session: structuredClone(shown)}};
  }

  /** The parts of a link that `viewer` may see, their own included */
  private visibleParts(
    viewer: string,
    joinedID: string,
  ): Array<{owner: string; session: Session}> {
    return this.membersOf(joinedID).flatMap(owner => {
      const session = this.partOf(joinedID, owner);
      return session && this.canSee(viewer, owner, session)
        ? [{owner, session}]
        : [];
    });
  }

  private feed(me: string, query: URLSearchParams): Result {
    const isJoined = query.get('joined') === '1';
    const limit = Number(query.get('limit') ?? 20);
    const before = query.get('before');
    const place = (owner: string, session: Session) =>
      `${String(session.start_time).padStart(16, '0')}_${session.id}_${owner}`;
    const rows = [...this.friends[me]]
      .flatMap(owner =>
        this.visibleSessions(me, owner).map(session => ({owner, session})),
      )
      .map(row => ({...row, place: place(row.owner, row.session)}))
      .filter(row => before === null || row.place < before)
      .sort((a, b) => (a.place < b.place ? 1 : -1));
    const page = rows.slice(0, limit);

    const items: Record<string, Json> = {};
    const owners = new Set<string>();
    const add = (owner: string, session: Session, joinedID?: string) => {
      owners.add(owner);
      items[`${owner}_${session.id}`] = {
        owner_uid: owner,
        session_id: session.id,
        session: toFeedSession(session),
        ...(joinedID && {joined_id: joinedID}),
      };
    };
    page.forEach(({owner, session}) => {
      const joinedID = isJoined ? this.joinedIDOf(owner, session) : undefined;
      const parts = joinedID ? this.visibleParts(me, joinedID) : [];
      if (parts.length < 2) {
        add(owner, session);
        return;
      }
      // The own part counts, but the feed never carries it.
      parts
        .filter(part => part.owner !== me)
        .forEach(part => add(part.owner, part.session, joinedID));
    });

    return {
      read: [
        ...this.peopleUpdates([...owners]),
        before === null
          ? set('sessionFeed', {items})
          : merge('sessionFeed', {items}),
      ],
      sidecars: {
        feedPage: {
          nextCursor:
            page.length < rows.length ? (page.at(-1)?.place ?? null) : null,
        },
      },
    };
  }

  private peopleUpdates(uids: string[]): OnyxUpdate[] {
    return uids.flatMap(uid => [
      this.profileUpdate(uid),
      ...this.drawingUpdates(uid),
    ]);
  }

  // Writing sessions

  private own(me: string, sessionID: string, status = 422): Session {
    const session = this.sessions[me][sessionID];
    if (!session) {
      throw new Refusal(status, 'No such session');
    }
    return session;
  }

  private op(me: string, {sessionId, type, payload}: Json): Result {
    const sessionID = String(sessionId);
    const input = isObject(payload) ? payload : {};
    if (type === 'start') {
      this.start(me, sessionID, input);
      return {};
    }
    const session = this.own(me, sessionID);
    const change = (patch: Json) => {
      this.write(session, patch);
      this.tellSession(me, sessionID, patch);
    };
    switch (type) {
      case 'end':
        this.end(me, session, Number(input.end_time ?? this.now()));
        break;
      case 'set_times':
        change(pick(input, ['start_time', 'end_time', 'timezone']));
        break;
      case 'add_entry':
        this.addEntry(me, session, input);
        break;
      case 'edit_entry':
        this.editEntry(me, session, String(input.entryId), input.fields);
        break;
      case 'delete_entry':
        this.deleteEntry(me, session, String(input.entryId), this.now());
        break;
      case 'add_round':
        this.addRound(me, session, input);
        break;
      case 'remove_round':
        this.removeRound(me, session, String(input.entryId));
        break;
      case 'set_note':
        change({note: input.note || null});
        break;
      case 'set_caption':
        change({caption: input.caption || null});
        break;
      case 'rename':
        change({name: input.name || null});
        break;
      case 'set_blackout':
        change({blackout: input.blackout === true});
        break;
      case 'set_visibility':
        change({visibility: input.visibility});
        break;
      default:
        throw new Refusal(422, 'Only a shared session takes this change');
    }
    return {};
  }

  /** Change fields of a stored session, `null` taking one out. */
  private write(session: Session, patch: Json): void {
    const target = session as unknown as Json;
    Object.entries(patch).forEach(([field, value]) => {
      if (value === null) {
        delete target[field];
      } else {
        target[field] = value;
      }
    });
  }

  private start(me: string, sessionID: string, input: Json): void {
    if (has(this.sessions[me], sessionID)) {
      return;
    }
    const start = Number(input.start_time);
    const isOngoing = input.type !== 'edit';
    if (isOngoing) {
      this.sessionsOf(me)
        .filter(session => session.ongoing)
        .forEach(session => {
          const patch = {ongoing: false, end_time: this.now()};
          this.write(session, patch);
          this.tellSession(me, session.id, patch);
        });
    }
    const starts = this.sessionsOf(me).map(session => session.start_time);
    const session: Session = {
      id: sessionID,
      schema_version: 2,
      start_time: start,
      end_time: Number(input.end_time ?? start),
      ongoing: isOngoing,
      type: isOngoing ? 'live' : 'edit',
      visibility: input.visibility === 'private' ? 'private' : 'friends',
      ...(pick(input, [
        'timezone',
        'name',
        'note',
        'caption',
        'blackout',
      ]) as Partial<Session>),
    };
    this.sessions[me][sessionID] = session;
    this.tellSession(me, sessionID, session);
    if (starts.every(other => other > start)) {
      this.tell(
        me,
        merge('userDataList', {[me]: {earliest_session_at: start}}),
      );
    }
  }

  /**
   * A session that has ended takes another end, and the last one stands. The
   * real server does the same, so an app that shouldn't send one is found out.
   */
  private end(me: string, session: Session, end: number): void {
    if (end < session.start_time) {
      throw new Refusal(422, 'A session cannot end before it starts');
    }
    const patch = {ongoing: false, end_time: end};
    this.write(session, patch);
    this.tellSession(me, session.id, patch);
  }

  private addEntry(me: string, session: Session, input: Json): void {
    const {entryId, target_uid: target, ...fields} = input;
    const id = String(entryId);
    const stored = session.entries?.[id];
    if (stored?.deleted) {
      throw new Refusal(422, 'The drink was deleted', {code: 'entry_deleted'});
    }
    const now = this.now();
    this.putEntry(session, id, {
      ...(fields as Pick<Entry, 'ts' | 'key' | 'count' | 'source'>),
      ...(stored && pick(stored, MARKERS)),
      author_uid: me,
      target_uid: me,
      created_at: stored?.created_at ?? now,
      ...(stored && {edited_at: now}),
    });
    this.tellEntry(me, session, id, session.entries?.[id]);
  }

  private editEntry(
    me: string,
    session: Session,
    id: string,
    fields: unknown,
  ): void {
    const stored = session.entries?.[id];
    if (!stored) {
      throw new Refusal(422, 'No such drink', {code: 'no_entry'});
    }
    if (stored.deleted) {
      throw new Refusal(422, 'The drink was deleted', {code: 'entry_deleted'});
    }
    // `null` takes a field out, as in the echo.
    const change = {
      ...Object.fromEntries(
        Object.entries(isObject(fields) ? fields : {}).filter(([field]) =>
          EDITABLE.includes(field),
        ),
      ),
      edited_at: this.now(),
    };
    const next: Entry = {...stored, ...change};
    this.putEntry(
      session,
      id,
      pick(next, Object.keys(next) as Array<keyof Entry>),
    );
    this.tellEntry(me, session, id, change);
  }

  /** Deleting leaves the entry behind, marked. Twice is the same as once. */
  private deleteEntry(
    owner: string,
    session: Session,
    id: string,
    now: number,
    isFromElsewhere = false,
  ): void {
    const stored = session.entries?.[id];
    if (!stored || stored.deleted) {
      return;
    }
    const change = {deleted: true, edited_at: now};
    this.putEntry(session, id, {...stored, ...change});
    if (isFromElsewhere) {
      this.tellWithHead(owner, session, {entries: {[id]: change}});
    } else {
      this.tellEntry(owner, session, id, change);
    }
  }

  private putEntry(session: Session, id: string, entry: Entry): void {
    session.entries = {...session.entries, [id]: entry};
  }

  private tellEntry(
    owner: string,
    session: Session,
    id: string,
    patch: unknown,
  ): void {
    this.tellSession(owner, session.id, {entries: {[id]: patch}});
  }

  /**
   * One drink for everybody at the table. The caller's own is logged whatever
   * became of the link; the others' only as far as they're there.
   */
  private addRound(me: string, session: Session, input: Json): void {
    const joinedID = input.joined_id;
    const entries = isObject(input.entries)
      ? (input.entries as Record<string, string>)
      : {};
    const [ownID] =
      Object.entries(entries).find(([, target]) => target === me) ?? [];
    if (typeof joinedID !== 'string') {
      throw new Refusal(422, 'Only a shared session takes this change');
    }
    if (!ownID) {
      throw new Refusal(400, 'A round has a drink of your own');
    }
    if (session.entries?.[ownID]?.deleted) {
      throw new Refusal(422, 'The drink was deleted', {code: 'entry_deleted'});
    }
    const now = this.now();
    const drink = {
      ...pick(input as unknown as Entry, [
        'ts',
        'key',
        'count',
        'source',
        'volume_ml',
        'abv',
        'round_id',
      ]),
    };
    const targets = Object.entries(entries).filter(([id]) => id !== ownID);
    const isThere = this.joinedIDOf(me, session) === joinedID;
    const reached = targets.filter(
      ([id, target]) => isThere && this.pour(me, joinedID, id, target, drink),
    );
    this.putEntry(session, ownID, {
      created_at: now,
      ...drink,
      ...session.entries?.[ownID],
      author_uid: me,
      target_uid: me,
      round_targets: Object.fromEntries(reached),
    });
    this.tellEntry(me, session, ownID, {
      ...session.entries?.[ownID],
      // Whoever it didn't reach is `null`, over what the app assumed.
      round_targets: Object.fromEntries(
        targets.map(([id, target]) => [
          id,
          reached.some(([reachedID]) => reachedID === id) ? target : null,
        ]),
      ),
    });
  }

  /** Put a drink of `by`'s round into somebody's session. Whether it's there. */
  private pour(
    by: string,
    joinedID: string,
    id: string,
    target: string,
    drink: Pick<Entry, 'ts' | 'key' | 'count' | 'round_id'>,
  ): boolean {
    const session = this.partOf(joinedID, target);
    const member = this.links[joinedID]?.members[target];
    if (target === by || !session || member?.status !== 'active') {
      return false;
    }
    const there = session.entries?.[id];
    if (there) {
      return (
        !there.deleted &&
        there.poured_by === by &&
        there.round_id === drink.round_id
      );
    }
    const from = Math.min(session.start_time, member.joined_at) - ROUND_SLACK;
    const isInTime =
      drink.ts >= from && (session.ongoing || drink.ts <= session.end_time);
    const poured = Object.values(session.entries ?? {}).filter(
      entry => entry.poured_by === by,
    );
    if (
      !isInTime ||
      drink.count > MAX_POURED_COUNT ||
      poured.length >= MAX_POURED_ENTRIES
    ) {
      return false;
    }
    const entry: Entry = {
      ...drink,
      author_uid: target,
      target_uid: target,
      poured_by: by,
      created_at: this.now(),
    };
    this.putEntry(session, id, entry);
    this.tellWithHead(target, session, {entries: {[id]: entry}});
    return true;
  }

  /** Take a round back from whoever it reached and hasn't changed it since. */
  private removeRound(me: string, session: Session, ownID: string): void {
    const own = session.entries?.[ownID];
    if (!own) {
      throw new Refusal(422, 'No such drink', {code: 'no_entry'});
    }
    const now = this.now();
    this.deleteEntry(me, session, ownID, now);
    Object.entries(own.round_targets ?? {}).forEach(([id, target]) => {
      const theirs = this.sessionsOf(target).find(
        candidate => candidate.entries?.[id],
      );
      const entry = theirs?.entries?.[id];
      if (
        theirs &&
        entry?.poured_by === me &&
        entry.round_id === own.round_id &&
        entry.edited_at === undefined
      ) {
        this.deleteEntry(target, theirs, id, now, true);
      }
    });
  }

  /**
   * A session written whole, as the edit screen saves it. The link and what
   * rounds put there are the server's, so the stored ones stand.
   */
  private updateSession(me: string, body: Json): Result {
    const id = String(body.sessionId);
    const stored = this.sessions[me][id] as Session | undefined;
    const sent = structuredClone(body.session) as Session;
    const entries: Record<string, Entry> = {};
    Object.entries(sent.entries ?? {}).forEach(([entryID, entry]) => {
      const {poured_by: by, round_targets: to, round_id: round, ...own} = entry;
      const there = stored?.entries?.[entryID];
      entries[entryID] = there?.deleted
        ? there
        : {...own, ...(there && pick(there, MARKERS))};
    });
    Object.entries(stored?.entries ?? {}).forEach(([entryID, entry]) => {
      if (!entries[entryID] && (entry.poured_by ?? entry.round_targets)) {
        entries[entryID] = entry;
      }
    });
    const next: Session = {
      ...sent,
      id,
      schema_version: 2,
      ongoing: sent.ongoing === true,
      visibility: sent.visibility ?? stored?.visibility ?? 'friends',
      type: sent.type ?? stored?.type ?? 'live',
      entries,
    };
    delete next.joined_id;
    delete next.shared;
    Object.assign(next, stored && pick(stored, ['joined_id', 'shared']));
    this.sessions[me][id] = next;
    const gone = Object.keys(stored?.entries ?? {}).filter(
      entryID => !entries[entryID],
    );
    this.tellSession(me, id, {
      ...next,
      entries: {
        ...Object.fromEntries(gone.map(entryID => [entryID, null])),
        ...entries,
      },
    });
    return {};
  }

  private deleteSession(me: string, sessionID: string): Result {
    const session = this.sessions[me][sessionID];
    if (session) {
      const joinedID = this.joinedIDOf(me, session);
      delete this.sessions[me][sessionID];
      if (joinedID) {
        this.takeOut(me, this.links[joinedID]);
      }
    }
    this.tellSession(me, sessionID, null);
    return {};
  }

  // Links

  /**
   * THE rule for who is in a link, which everything asks: the link names the
   * session, and the session names the link. The session, when both do.
   */
  private partOf(joinedID: string, person: string): Session | undefined {
    const member = this.links[joinedID]?.members[person];
    if (member?.status !== 'active') {
      return undefined;
    }
    const session = this.sessions[person][member.session_id];
    return session?.joined_id === joinedID ? session : undefined;
  }

  /** The link a session is in by the same rule */
  private joinedIDOf(owner: string, session: Session): string | undefined {
    const joinedID = session.joined_id;
    return joinedID && this.partOf(joinedID, owner)?.id === session.id
      ? joinedID
      : undefined;
  }

  private isLive(link: Link): boolean {
    return this.membersOf(link.id).some(
      person => this.partOf(link.id, person)?.ongoing,
    );
  }

  private isOpen(member: InvitedMember): boolean {
    return this.now() - member.invited_at < INVITE_LIFETIME;
  }

  private linkByCode(code: string): Link | undefined {
    return Object.values(this.links).find(link => link.code === code);
  }

  private newID(kind: string): string {
    this.idCount += 1;
    return `-Ne2e${kind}${String(this.idCount).padStart(15 - kind.length, '0')}`;
  }

  private newCode(): string {
    this.idCount += 1;
    const base = CODE_ALPHABET.length;
    const digits = [base * base, base, 1].map(
      place => CODE_ALPHABET[Math.floor(this.idCount / place) % base],
    );
    return `E2E${digits.join('')}`;
  }

  /** A member as people in the link get them, or nothing for one who isn't */
  private wireMember(link: Link, person: string): Json | undefined {
    const member = link.members[person];
    if (member?.status === 'invited') {
      return this.isOpen(member) ? {...member} : undefined;
    }
    const session = this.partOf(link.id, person);
    return session && member
      ? {...member, ...(!session.ongoing && {ended_at: session.end_time})}
      : undefined;
  }

  private wireCode(link: Link): Json {
    if (!this.isLive(link)) {
      return {join_code: null};
    }
    return link.code ? {join_code: link.code} : {};
  }

  private wholeLink(link: Link): OnyxUpdate {
    const people = Object.keys(link.members).filter(person =>
      this.wireMember(link, person),
    );
    return set(`joinedSessions_${link.id}`, {
      id: link.id,
      members: Object.fromEntries(
        people.map(person => [person, this.wireMember(link, person)]),
      ),
      member_profiles: Object.fromEntries(
        people.map(person => [person, this.profile(person)]),
      ),
      ...this.wireCode(link),
    });
  }

  /** The caller's session, for a change that makes or keeps a link */
  private linkable(me: string, sessionID: string): Session {
    const session = this.own(me, sessionID, 404);
    if (session.shared) {
      throw new Refusal(409, 'This session is shared', {
        code: 'own_session_shared',
      });
    }
    return session;
  }

  /** The link the session is in, or a new one with only them in it */
  private linkFor(me: string, session: Session): Link {
    const joinedID = this.joinedIDOf(me, session);
    if (joinedID) {
      return this.links[joinedID];
    }
    const link: Link = {
      id: this.newID('Joined'),
      created_at: this.now(),
      members: {},
    };
    this.links[link.id] = link;
    this.putMember(me, link, session, 'start');
    this.tellWithHead(me, session, {joined_id: link.id});
    return link;
  }

  private putMember(
    me: string,
    link: Link,
    session: Session,
    via: JoinedVia,
  ): void {
    link.members[me] = {
      status: 'active',
      session_id: session.id,
      joined_at: this.now(),
      joined_via: via,
    };
    this.write(session, {joined_id: link.id});
  }

  private code(me: string, sessionID: string, isReset: boolean): Result {
    const session = this.linkable(me, sessionID);
    if (!session.ongoing) {
      throw new Refusal(409, 'The session is over', {code: 'session_ended'});
    }
    const link = this.linkFor(me, session);
    if (!link.code || isReset) {
      link.code = this.newCode();
      link.code_by = me;
      this.tellLink(link, me, {join_code: link.code});
    }
    this.tell(me, this.wholeLink(link));
    return {sidecars: {joinedId: link.id, joinCode: link.code}};
  }

  /** Who is out behind a code, for somebody who isn't in it yet */
  private preview(code: string, isJoined: boolean): Result {
    const link = this.linkByCode(code);
    if (!isJoined || !link || !this.isLive(link)) {
      throw new Refusal(404, NOT_FOUND);
    }
    const people = this.membersOf(link.id);
    const joinedAt = (person: string) => {
      const member = link.members[person];
      return member.status === 'active' ? member.joined_at : Infinity;
    };
    const [longest] = [...people].sort((a, b) => joinedAt(a) - joinedAt(b));
    const person =
      link.code_by && people.includes(link.code_by) ? link.code_by : longest;
    return {
      sidecars: {
        joinedPreview: {
          start_time: link.created_at,
          member_count: people.length,
          person: {profile: this.profile(person)},
        },
      },
    };
  }

  private openInvites(me: string): Record<string, Json> {
    return Object.fromEntries(
      Object.entries(this.invites[me]).filter(([joinedID]) => {
        const member = this.links[joinedID]?.members[me];
        return member?.status === 'invited' && this.isOpen(member);
      }),
    );
  }

  private invite(me: string, sessionID: string, userIDs: string[]): Result {
    const session = this.linkable(me, sessionID);
    const link = this.linkFor(me, session);
    const now = this.now();
    const invited: string[] = [];
    const outcome = (uid: string): string => {
      const member = has(link.members, uid) ? link.members[uid] : undefined;
      if (uid === me || (member && this.partOf(link.id, uid))) {
        return 'already_member';
      }
      if (member?.status === 'invited' && this.isOpen(member)) {
        return 'already_invited';
      }
      if (!this.friends[me].has(uid)) {
        return 'unable';
      }
      link.members[uid] = {status: 'invited', invited_by: me, invited_at: now};
      this.invites[uid][link.id] = {
        joined_id: link.id,
        invited_by: me,
        invited_at: now,
        ...pick(session, ['name', 'start_time', 'timezone']),
        ...(session.ongoing ? {ongoing: true} : {end_time: session.end_time}),
      };
      this.tell(
        uid,
        merge('userDataList', {
          [uid]: {joined_invites: {[link.id]: this.invites[uid][link.id]}},
        }),
      );
      invited.push(uid);
      return 'invited';
    };
    const invites = Object.fromEntries(
      (userIDs ?? []).map(uid => [uid, outcome(uid)]),
    );
    if (invited.length > 0) {
      this.tellLink(link, me, {
        members: Object.fromEntries(
          invited.map(uid => [uid, link.members[uid]]),
        ),
        member_profiles: Object.fromEntries(
          invited.map(uid => [uid, this.profile(uid)]),
        ),
      });
    }
    this.tell(me, this.wholeLink(link));
    return {sidecars: {joinedId: link.id, invites}};
  }

  /** Forget somebody's invite, on both sides. */
  private dropInvite(link: Link, uid: string): void {
    delete link.members[uid];
    this.forgetInvite(link, uid);
  }

  private forgetInvite(link: Link, uid: string): void {
    if (!has(this.invites[uid], link.id)) {
      return;
    }
    delete this.invites[uid][link.id];
    this.tell(
      uid,
      merge('userDataList', {[uid]: {joined_invites: {[link.id]: null}}}),
    );
  }

  private cancelInvite(me: string, joinedID: string, uid: string): Result {
    if (!this.partOf(joinedID, me)) {
      throw new Refusal(404, NOT_FOUND);
    }
    const link = this.links[joinedID];
    const member = has(link.members, uid) ? link.members[uid] : undefined;
    if (member?.status !== 'invited') {
      return {};
    }
    if (member.invited_by !== me) {
      throw new Refusal(403, 'Only whoever sent an invite can take it back');
    }
    this.dropInvite(link, uid);
    const patch = {members: {[uid]: null}, member_profiles: {[uid]: null}};
    this.tellLink(link, me, patch);
    this.tell(me, merge(`joinedSessions_${joinedID}`, patch));
    return {};
  }

  private respond(me: string, joinedID: string, body: Json): Result {
    const link = this.links[joinedID] as Link | undefined;
    const member = link?.members[me];
    const isInvited = member?.status === 'invited' && this.isOpen(member);
    if (!link || (!isInvited && !this.partOf(joinedID, me))) {
      throw new Refusal(404, NOT_FOUND);
    }
    if (body.accept === true) {
      return this.join(me, link, 'invite', body);
    }
    if (isInvited) {
      this.dropInvite(link, me);
      this.tellLink(link, me, {
        members: {[me]: null},
        member_profiles: {[me]: null},
      });
    }
    return {};
  }

  /**
   * Bring a session of the caller's into the link: one they name, or one that's
   * started for it. Everything is checked before anything is written.
   */
  private join(me: string, link: Link, via: JoinedVia, body: Json): Result {
    const start = isObject(body.start) ? body.start : undefined;
    if (!body.sessionId && !start) {
      throw new Refusal(409, 'Say with which session', {
        code: 'own_session_required',
      });
    }
    const sessionID = String(body.sessionId ?? start?.sessionId);
    const named = body.sessionId ? this.linkable(me, sessionID) : undefined;
    if (!named) {
      this.checkStart(me, link, sessionID, via, start);
    }
    // The one that would have to leave: what's named, or what a start closes.
    const mover = named ?? this.liveSession(me);
    const currentID = mover && this.joinedIDOf(me, mover);
    if (currentID === link.id && named) {
      this.tell(me, this.wholeLink(link));
      return {sidecars: {joinedId: link.id, sessionId: sessionID}};
    }
    if (mover && currentID && currentID !== link.id) {
      const isAlone = this.membersOf(currentID).length === 1;
      if (!isAlone && body.leaveCurrent !== true) {
        throw new Refusal(409, 'Your session is joined with others', {
          code: 'leave_joined_required',
          current_joined_id: currentID,
        });
      }
    }
    this.checkDistance(link, me, {
      start: named?.start_time ?? Number(start?.start_time),
      end:
        named?.ongoing || (!named && start?.type !== 'edit')
          ? this.now()
          : (named?.end_time ?? Number(start?.end_time ?? start?.start_time)),
    });

    if (mover && currentID && currentID !== link.id) {
      this.leave(me, mover.id);
    }
    if (start && !named) {
      this.start(me, sessionID, start);
    }
    const before = this.partOf(link.id, me);
    if (before && before.id !== sessionID) {
      this.write(before, {joined_id: null});
      this.tellWithHead(me, before, {joined_id: null});
    }
    const session = this.own(me, sessionID);
    this.putMember(me, link, session, via);
    this.forgetInvite(link, me);
    this.tellWithHead(me, session, {joined_id: link.id});
    this.tell(me, this.wholeLink(link));
    const {ended_at: endedAt = null, ...member} =
      this.wireMember(link, me) ?? {};
    this.tellLink(link, me, {
      // With what they were before cleared: an invite's fields, an older end.
      members: {
        [me]: {
          ...member,
          ended_at: endedAt,
          invited_by: null,
          invited_at: null,
        },
      },
      member_profiles: {[me]: this.profile(me)},
      ...this.wireCode(link),
    });
    return {sidecars: {joinedId: link.id, sessionId: sessionID}};
  }

  private checkStart(
    me: string,
    link: Link,
    sessionID: string,
    via: JoinedVia,
    start: Json | undefined,
  ): void {
    if (has(this.sessions[me], sessionID)) {
      throw new Refusal(422, 'There is a session with this id already');
    }
    if (start?.type === 'edit' && (via !== 'invite' || this.isLive(link))) {
      throw new Refusal(422, 'Others are still out');
    }
    if (start?.type !== 'edit' && via === 'invite' && !this.isLive(link)) {
      throw new Refusal(409, 'Nobody is out any more', {code: 'session_ended'});
    }
    if (this.liveSession(me)?.shared) {
      throw new Refusal(409, 'This session is shared', {
        code: 'own_session_shared',
      });
    }
  }

  private checkDistance(
    link: Link,
    me: string,
    mine: {start: number; end: number},
  ): void {
    const gaps = this.membersOf(link.id)
      .filter(person => person !== me)
      .flatMap(person => this.partOf(link.id, person) ?? [])
      .map(session =>
        distance(mine, {
          start: session.start_time,
          end: session.ongoing ? this.now() : session.end_time,
        }),
      );
    if (gaps.length > 0 && Math.min(...gaps) > MAX_APART) {
      throw new Refusal(422, 'These were different days', {
        code: 'too_far_apart',
      });
    }
  }

  private leave(me: string, sessionID: string): Result {
    const session = this.own(me, sessionID, 404);
    const joinedID = this.joinedIDOf(me, session);
    if (joinedID) {
      this.write(session, {joined_id: null});
      this.tellWithHead(me, session, {joined_id: null});
      this.takeOut(me, this.links[joinedID]);
    }
    return {};
  }

  /** Take somebody out, with the invites they sent. The last one closes it. */
  private takeOut(me: string, link: Link): void {
    delete link.members[me];
    this.tell(
      me,
      set(`joinedSessions_${link.id}`, null),
      set(`joinedEntries_${link.id}`, null),
    );
    const isOver = this.membersOf(link.id).length === 0;
    const uninvited = Object.entries(link.members)
      .filter(
        ([, member]) =>
          member.status === 'invited' && (isOver || member.invited_by === me),
      )
      .map(([uid]) => uid);
    uninvited.forEach(uid => this.dropInvite(link, uid));
    if (isOver) {
      delete this.links[link.id];
      return;
    }
    const gone = Object.fromEntries([me, ...uninvited].map(uid => [uid, null]));
    this.tellLink(link, me, {
      members: gone,
      member_profiles: gone,
      ...(!this.isLive(link) && {join_code: null}),
    });
  }

  /** The parts of a link the viewer may see, for the joint page */
  private jointEntries(me: string, joinedID: string): Result {
    const parts = this.visibleParts(me, joinedID);
    const isMember = !!this.partOf(joinedID, me);
    if (!isMember && parts.length < 2) {
      throw new Refusal(404, NOT_FOUND);
    }
    const owners = parts.map(({owner}) => owner);
    const hidden = this.membersOf(joinedID).filter(
      person => !owners.includes(person),
    );
    return {
      read: [
        ...this.peopleUpdates(owners.filter(owner => owner !== me)),
        set(`joinedEntries_${joinedID}`, {
          as_of: this.now(),
          items: Object.fromEntries(
            parts.map(({owner, session}) => [
              itemID({owner, session}),
              toItem({joinedID, owner, session}),
            ]),
          ),
          ...(isMember &&
            hidden.length > 0 && {
              others: Object.fromEntries(
                hidden.map(person => [person, this.profile(person)]),
              ),
            }),
        }),
      ],
    };
  }
}
