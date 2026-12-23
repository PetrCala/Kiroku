/**
 * @jest-environment node
 */
/* eslint-disable @typescript-eslint/naming-convention -- keys are database field names */

/**
 * Guards what `scripts/product-analysis.mjs` promises about production data: it
 * can only read, raw data never reaches the disk, and the reduced copy holds no
 * trace of who anybody is. Every value here is made up.
 */

import {spawnSync} from 'child_process';
import {createHash} from 'crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'fs';
import {tmpdir} from 'os';
import {basename, join} from 'path';
import {pathToFileURL} from 'url';

const SCRIPTS = join(__dirname, '..', '..', 'scripts');
const FOLDER = join(SCRIPTS, 'product-analysis');
const PROD =
  'https://alcohol-tracker-db-default-rtdb.europe-west1.firebasedatabase.app';
const LOGS = 'https://logging.googleapis.com/v2/entries:list';
const ACCOUNTS =
  'https://identitytoolkit.googleapis.com/v1/projects/alcohol-tracker-db/accounts:batchGet';
const FIELDS =
  'nextPageToken,users(localId,createdAt,email,displayName,providerUserInfo/providerId)';

/** Runs `body` in a child process with the named modules in scope. */
function run<T>(body: string, input: unknown = null): T {
  const load = (name: string, file: string) =>
    `import * as ${name} from ${JSON.stringify(pathToFileURL(file).href)};`;
  const code = `
    ${load('main', join(SCRIPTS, 'product-analysis.mjs'))}
    ${load('net', join(FOLDER, 'request.mjs'))}
    ${load('store', join(FOLDER, 'store.mjs'))}
    ${load('reduce', join(FOLDER, 'reduce.mjs'))}
    import fs from 'node:fs';
    const input = JSON.parse(fs.readFileSync(0, 'utf8'));
    ${body}
  `;
  const child = spawnSync(
    process.execPath,
    ['--input-type=module', '-e', code],
    {input: JSON.stringify(input), encoding: 'utf8'},
  );
  if (child.status !== 0) {
    throw new Error(child.stderr);
  }
  return JSON.parse(child.stdout) as T;
}

/** A private folder for one test, outside the repository. */
let base = '';
beforeEach(() => {
  base = realpathSync(mkdtempSync(join(tmpdir(), 'analysis-test-')));
});
afterEach(() => {
  rmSync(base, {recursive: true, force: true});
});

describe('product analysis: the network', () => {
  const REFUSED: Array<[string, string, string, unknown?]> = [
    ['a write', 'PUT', `${PROD}/users.json`, {}],
    ['a partial write', 'PATCH', `${PROD}/config/experiments.json`, {}],
    ['a delete', 'DELETE', `${PROD}/users.json`],
    ['a POST to the database', 'POST', `${PROD}/users.json`, {}],
    ['a method in lowercase', 'delete', `${PROD}/users.json`],
    ['a GET with a body', 'GET', `${PROD}/users.json`, {a: 1}],
    ['another node', 'GET', `${PROD}/feedback.json`],
    ['one person', 'GET', `${PROD}/users/abc.json`],
    ['the whole database', 'GET', `${PROD}/.json`],
    ['a path that climbs', 'GET', `${PROD}/users/../bugs.json`],
    ['an encoded path', 'GET', `${PROD}/users%2Fabc.json`],
    [
      'a write dressed as a read',
      'GET',
      `${PROD}/users.json?x-http-method-override=DELETE`,
    ],
    ['another host', 'GET', 'https://example.com/users.json'],
    ['a host that only looks right', 'GET', `${PROD}.example.com/users.json`],
    ['another port', 'GET', `${PROD}:8443/users.json`],
    ['no encryption', 'GET', `${PROD.replace('https', 'http')}/users.json`],
    [
      'a name and password in the address',
      'GET',
      `${PROD.replace('https://', 'https://a:b@')}/users.json`,
    ],
    [
      'accounts of another project',
      'GET',
      `${ACCOUNTS.replace('alcohol-tracker-db', 'other')}?fields=${FIELDS}`,
    ],
    ['accounts with every field', 'GET', `${ACCOUNTS}?maxResults=1000`],
    [
      'accounts with what the sign-in provider knows about them',
      'GET',
      `${ACCOUNTS}?fields=${FIELDS.replace('/providerId', '')}`,
    ],
    [
      'accounts with password hashes',
      'GET',
      `${ACCOUNTS}?fields=users(passwordHash)`,
    ],
    ['an account update', 'POST', ACCOUNTS.replace(':batchGet', ':update'), {}],
    ['a log write', 'POST', LOGS.replace('list', 'write'), {}],
    [
      'a log delete',
      'DELETE',
      LOGS.replace('entries:list', 'projects/a/logs/b'),
    ],
    ['a log search with parameters', 'POST', `${LOGS}?alt=media`, {}],
  ];

  test('refuses everything that is not on the list, before sending it', () => {
    const {refused, sent} = run<{refused: boolean[]; sent: number}>(
      `let sent = 0;
       const request = net.createRequest({
         token: 'made-up', project: 'p',
         send: async () => { sent += 1; return new Response('{}'); },
       });
       const refused = [];
       for (const [, method, url, body] of input) {
         refused.push(await request(method, url, body ?? undefined).then(
           () => false, error => error.message.startsWith('Refused: ')));
       }
       console.log(JSON.stringify({refused, sent}));`,
      REFUSED,
    );
    expect(REFUSED.filter((_, i) => !refused[i]).map(([what]) => what)).toEqual(
      [],
    );
    expect(sent).toBe(0);
  });

  test('sends the reads it needs, with no header a caller could choose', () => {
    type Sent = {
      url: string;
      method: string;
      headers: Record<string, string>;
      redirect: string;
    };
    const sent = run<Sent[]>(
      `const sent = [];
       const request = net.createRequest({
         token: 'made-up', project: 'p',
         send: async (url, {method, headers, redirect}) => {
           sent.push({url, method, headers, redirect});
           return new Response('{}');
         },
       });
       for (const env of ['prod', 'dev']) {
         for (const node of net.NODES) { await net.readNode(request, env, node); }
         await net.readAccounts(request, env, () => {});
         await net.readEvents(request, env, 0, () => {});
       }
       console.log(JSON.stringify(sent));`,
    );
    expect(sent).toHaveLength(2 * (6 + 1 + 1));
    expect(
      sent.filter(({method}) => method !== 'GET').map(({url}) => url),
    ).toEqual([LOGS, LOGS]);
    sent.forEach(({headers, redirect}) => {
      expect(
        Object.keys(headers)
          .filter(name => name !== 'content-type')
          .sort(),
      ).toEqual(['authorization', 'x-goog-user-project']);
      expect(redirect).toBe('error');
    });
  });

  test('nothing else in the tool reaches the network or runs a program', () => {
    const files = [
      join(SCRIPTS, 'product-analysis.mjs'),
      ...readdirSync(FOLDER).map(name => join(FOLDER, name)),
    ];
    const reaching = files.filter(file =>
      /\bfetch\b|child_process|node:(http|https|net|tls|dgram|http2)|XMLHttpRequest|WebSocket|firebase-admin/.test(
        readFileSync(file, 'utf8'),
      ),
    );
    expect(reaching.map(file => basename(file))).toEqual(['request.mjs']);
    const source = readFileSync(join(FOLDER, 'request.mjs'), 'utf8');
    expect(source.match(/execFileSync\(/g)).toHaveLength(1);
    expect(source).toContain("'gcloud', ['auth', 'print-access-token']");
  });

  test('waits and asks again when it is told to slow down', () => {
    expect(
      run<{waits: number; answer: unknown}>(
        `let calls = 0; let waits = 0;
         const request = net.createRequest({
           token: 'made-up', project: 'p',
           wait: async () => { waits += 1; },
           send: async () => (calls += 1) < 3
             ? new Response('slow down', {status: 429})
             : new Response('{"entries":[]}'),
         });
         const answer = await request('POST', ${JSON.stringify(LOGS)}, {});
         console.log(JSON.stringify({waits, answer}));`,
      ),
    ).toEqual({waits: 2, answer: {entries: []}});
  });

  test('an error never shows the token or the people in the answer', () => {
    const message = run<string>(
      `const request = net.createRequest({
         token: 'tok-SECRET', project: 'p',
         send: async () => new Response('{"name": "Person SECRET"'),
       });
       console.log(JSON.stringify(await request('GET', ${JSON.stringify(`${PROD}/users.json`)}).catch(e => e.message)));`,
    );
    expect(message).toContain('not JSON');
    expect(message).not.toContain('SECRET');
  });
});

// ---- a made-up export -------------------------------------------------------
const NOW = Date.UTC(2026, 11, 1, 12);
const HOUR = 3600000;
const DAY = 24 * HOUR;
const PUSH_CHARS =
  '-0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz';

/** A session id as the app makes them, created at `ms`. */
function pushId(ms: number, tail = 'SECRETidxxxx'): string {
  let id = '';
  let rest = ms;
  for (let i = 0; i < 8; i += 1) {
    id = PUSH_CHARS[rest % 64] + id;
    rest = Math.floor(rest / 64);
  }
  return id + tail;
}
const uid = (name: string) => `SECRETuid${name}`.padEnd(28, 'x');
const hash = (id: string) =>
  createHash('sha256').update(id).digest('hex').slice(0, 12);

const SESSION_TEXT = {
  name: 'SECRET session name',
  note: 'SECRET note',
  caption: 'SECRET caption',
  timezone: 'Europe/Prague',
  photos: {p1: {path: 'SECRET/photo.jpg', added_by: uid('ann')}},
};
/** Logged at 10:00 on 20 November, for the night of the 18th. */
const PAST_ID = pushId(Date.UTC(2026, 10, 20, 9));
const LIVE_ID = pushId(Date.UTC(2026, 10, 22, 1));

/**
 * Whom to leave out. The real rules are private: these are invented and say
 * nothing about them. ProductAnalysisRules.test.ts has the rest.
 */
const RULES = {
  format: 1,
  rules: {
    robot: {any: [{fact: 'timezone', isOneOf: ['Antarctica/Troll']}]},
    robotSecond: {any: [{fact: 'addressName', hasWord: ['marmalade']}]},
    test: {
      again: true,
      all: [
        {fact: 'providers', anyOf: ['carrier-pigeon']},
        {fact: 'sessions', under: 3},
      ],
    },
  },
};

const EXPORT = {
  users: {
    [uid('ann')]: {
      agreed_to_terms_at: 1,
      email: 'SECRET@mail.example',
      profile: {
        display_name: 'SECRET Ann',
        first_name: 'SECRET',
        photo_url: 'https://SECRET',
      },
      friends: {[uid('ben')]: true},
      private_data: {gender: 'SECRET'},
      timezone: {selected: 'Europe/Prague', automatic: true},
      invite_code: 'SECRETcode',
    },
    [uid('ben')]: {
      agreed_to_terms_at: 1,
      profile: {display_name: 'SECRET Ben'},
    },
    [uid('admin')]: {agreed_to_terms_at: 1, role: 'admin'},
    [uid('robot')]: {
      agreed_to_terms_at: 1,
      profile: {display_name: 'SECRET Robot'},
      timezone: {selected: 'Antarctica/Troll'},
    },
    [uid('gone')]: {agreed_to_terms_at: 1},
  },
  accounts: [
    {
      localId: uid('ann'),
      createdAt: String(NOW - 60 * DAY),
      email: 'SECRET.ann@mail.example',
      displayName: 'SECRET Ann',
      providerUserInfo: [{providerId: 'telegraph', email: 'SECRET@mail'}],
    },
    {
      localId: uid('ben'),
      createdAt: String(NOW - 50 * DAY),
      email: 'SECRET.ben@mail.example',
    },
    {
      localId: uid('admin'),
      createdAt: String(NOW - 50 * DAY),
      email: 'SECRET.admin@mail.example',
    },
    {
      localId: uid('robot'),
      createdAt: String(NOW - 50 * DAY),
      email: 'SECRET.robot@mail.example',
    },
    {
      localId: uid('tester'),
      createdAt: String(NOW - 50 * DAY),
      email: 'SECRET.tester@mail.example',
      providerUserInfo: [{providerId: 'carrier-pigeon'}],
    },
    {
      localId: uid('second'),
      createdAt: String(NOW - 50 * DAY),
      email: 'SECRET.marmalade@mail.example',
    },
    {
      localId: uid('seed'),
      createdAt: String(NOW - 50 * DAY),
      email: 'SECRET.seed@mail.example',
    },
    {
      localId: 'SECRET-odd',
      createdAt: String(NOW - 50 * DAY),
      email: 'SECRET.odd@mail.example',
    },
  ],
  user_drinking_sessions: {
    [uid('ann')]: {
      // An older session: two beers in two shapes, and what isn't a drink.
      [PAST_ID]: {
        ...SESSION_TEXT,
        type: 'edit',
        start_time: Date.UTC(2026, 10, 18, 0),
        drinks: {
          1000: {beer: 1, wine: 0},
          2000: {beer: {count: 1, volume_ml: 500}, other: null},
        },
      },
      // Schema 2: three drinks, and one deleted. It began after midnight.
      [LIVE_ID]: {
        ...SESSION_TEXT,
        type: 'live',
        schema_version: 2,
        start_time: Date.UTC(2026, 10, 22, 1),
        entries: {
          e1: {
            ts: 1,
            key: 'beer',
            count: 2,
            author_uid: uid('ann'),
            target_uid: uid('ann'),
          },
          e2: {ts: 2, key: 'wine', count: 1, author_uid: uid('ben')},
          e3: {ts: 3, key: 'wine', count: 4, deleted: true},
        },
      },
    },
    [uid('seed')]: {SECRETseededsession: {start_time: NOW - DAY, type: 'live'}},
  },
  user_status: {
    [uid('ann')]: {last_online: NOW - DAY, latest_session: {note: 'SECRET'}},
  },
  user_update_log: {
    [uid('ann')]: {
      1: {
        ts: NOW - 5 * DAY,
        data: JSON.stringify([
          {
            key: 'cachedDrinkingSessions',
            value: {[uid('ann')]: {[PAST_ID]: null}},
          },
        ]),
      },
      2: {
        ts: NOW - 4 * DAY,
        data: JSON.stringify([
          {
            key: 'cachedDrinkingSessions',
            value: {[uid('ann')]: {[LIVE_ID]: SESSION_TEXT}},
          },
        ]),
      },
      3: {
        ts: NOW - 3 * DAY,
        data: [{key: 'cachedDrinkingSessions', onyxMethod: 'merge'}],
      },
      4: {ts: NOW - 2 * DAY, data: 'SECRET broken json'},
    },
  },
  'config/experiments': {
    SESSION_FEED: {
      id: 'feed_2027_01',
      status: 'running',
      treatment: 50,
      min_version: '1.0.6',
      started_at: NOW - 20 * DAY,
      planned_end_at: NOW + 8 * DAY,
      steps: [{at: NOW - 20 * DAY, treatment: 50}],
      comment: 'SECRET comment',
    },
    AA_CHECK: {id: 'SECRET malformed'},
  },
  'config/feature_flags': {SESSION_FEED: true, NOTE: 'SECRET'},
};

const line = (
  over: Record<string, unknown>,
  props: Record<string, unknown>,
  payload: Record<string, unknown> = {},
) => ({
  timestamp: new Date(NOW - DAY).toISOString(),
  insertId: 'SECRETinsert',
  jsonPayload: {
    message: 'product_event',
    uidHash: hash(uid('ann')),
    occurredAt: new Date(NOW - DAY).toISOString(),
    appVersion: '1.0.6-3',
    platform: 'ios',
    install: 'store',
    props,
    ...payload,
    ...over,
  },
});
const OPENED = line(
  {event: 'logging_opened', eventId: 'event-0001'},
  {mode: 'live', note: 'SECRET extra property'},
  {comment: 'SECRET'},
);
const LINES = [
  OPENED,
  // The phone sent it twice.
  OPENED,
  line({event: 'tab_viewed', eventId: 'event-0002'}, {tab: 'SECRET tab'}),
  line({event: 'SECRET_event', eventId: 'event-0003'}, {}),
  line(
    {
      event: 'app_opened',
      eventId: 'event-0004',
      appVersion: 'SECRET',
      platform: 'SECRET',
      install: 'SECRET',
    },
    {start: 'cold'},
  ),
  line(
    {event: 'app_opened', eventId: 'event-0005', uidHash: hash(uid('admin'))},
    {start: 'cold'},
  ),
];

type Reduced = {
  accounts: number;
  left: Record<string, number>;
  experiments: Record<string, unknown>;
  malformed: string[];
  flags: Record<string, boolean>;
  ids: string[];
  events: Record<string, unknown>;
  people: Array<{
    id: string;
    buckets: Record<string, number>;
    sessions: Array<Record<string, unknown>>;
    deletes: number[];
    events: Array<Record<string, unknown>>;
  }>;
};

/** Pulls the made-up export and returns the file's text and where it is. */
function pull(entries: unknown[] = LINES, bucketExists = true) {
  return run<{text: string; dir: string}>(
    `const answer = (url, body) => {
       const {host, pathname} = new URL(url);
       if (host.startsWith('identitytoolkit')) { return {users: input.data.accounts}; }
       if (host.startsWith('logging')) {
         const dedicated = body.resourceNames[0].includes('product-events');
         return dedicated && !input.bucketExists ? null : {entries: input.entries};
       }
       return input.data[pathname.slice(1, -'.json'.length)] ?? null;
     };
     const request = net.createRequest({
       token: 'tok-SECRET', project: 'p',
       send: async (url, {body}) => {
         const found = answer(url, body && JSON.parse(body));
         return found === null && url.includes('logging')
           ? new Response('{}', {status: 404})
           : new Response(JSON.stringify(found));
       },
     });
     const data = await main.collect(request, {
       env: 'prod', now: input.now, rules: input.rules, ids: ['aa_check_1'],
     });
     const dir = store.save(data, input.base);
     console.log(JSON.stringify({
       dir, text: fs.readFileSync(dir + '/' + store.DATA, 'utf8')}));`,
    {data: EXPORT, entries, bucketExists, base, now: NOW, rules: RULES},
  );
}

describe('product analysis: the reduced copy', () => {
  test('no name, address, id, text, place or photo gets into it', () => {
    const {text, dir} = pull();
    // The fake export is full of it, so the check below means something.
    expect(
      JSON.stringify([EXPORT, LINES]).split('SECRET').length,
    ).toBeGreaterThan(60);
    const written = readdirSync(dir)
      .map(name => readFileSync(join(dir, name), 'utf8'))
      .join('\n');
    expect(written).toContain(text);
    expect(written).not.toMatch(/secret/i);
    expect(written).not.toMatch(/@|https?:|Europe|Prague|telegraph/);
    // Nor what the rules look for.
    expect(written).not.toMatch(/Troll|marmalade|pigeon|isOneOf/);
    expect(written).not.toContain(PAST_ID.slice(0, 8));
  });

  test('keeps hashed ids, dates, counts and groups', () => {
    const data = JSON.parse(pull().text) as Reduced;
    expect(data.people).toHaveLength(2);
    const ann = data.people.find(({id}) => id === hash(uid('ann')));
    expect(ann?.buckets).toEqual({
      aa_check_1: expect.any(Number) as number,
      feed_2027_01: expect.any(Number) as number,
    });
    const nightOf = (y: number, m: number, d: number) =>
      Date.UTC(y, m, d) / DAY;
    expect(ann?.sessions).toEqual([
      {
        at: Date.UTC(2026, 10, 20, 9) / 60000,
        night: nightOf(2026, 10, 18),
        drinks: 2,
        kind: 'past',
        delay: 2,
      },
      {
        // 02:00 in Prague on the 22nd is still the night of the 21st.
        at: Date.UTC(2026, 10, 22, 1) / 60000,
        night: nightOf(2026, 10, 21),
        drinks: 3,
        kind: 'live',
      },
    ]);
    // One delete in the new form of the log and one in the old.
    expect(ann?.deletes).toEqual([
      (NOW - 5 * DAY) / 60000,
      (NOW - 3 * DAY) / 60000,
    ]);
  });

  test('counts everybody it leaves out, by reason', () => {
    const data = JSON.parse(pull().text) as Reduced;
    expect(data.accounts).toBe(8);
    expect(data.left).toEqual({
      accounts: 6,
      robot: 1,
      robotSecond: 1,
      admin: 1,
      test: 1,
      seeded: 1,
      oddId: 1,
      noSignIn: 1,
    });
  });

  describe('records that make no sense', () => {
    type Pulled = Reduced & {skipped: Record<string, number>};
    const good = pushId(NOW - 3 * DAY);
    const session = {start_time: NOW - 3 * DAY, type: 'live'};
    const reduceOne = (more: Record<string, unknown> = {}) =>
      run<Pulled>(
        `const reducer = reduce.createReducer({env: 'prod', now: input.now, rules: input.rules});
         reducer.addUsers(input.users);
         reducer.addAccounts(input.accounts);
         reducer.addSessions(input.sessions);
         reducer.addStatus(input.status);
         reducer.addUpdateLog(input.log);
         reducer.addEvents(input.lines);
         console.log(JSON.stringify(reducer.finish()));`,
        {
          now: NOW,
          rules: RULES,
          users: {[uid('x')]: {agreed_to_terms_at: 1}},
          accounts: [{localId: uid('x'), createdAt: String(NOW - 30 * DAY)}],
          sessions: {[uid('x')]: {[good]: session}},
          status: {},
          log: {},
          lines: [],
          ...more,
        },
      );

    test.each([
      ['a night far in the future', {start_time: 1e20}],
      ['a night the calendar can hold and no phone can', {start_time: 8.7e15}],
      ['a night before there were phones', {start_time: -1e13}],
      ['a time zone that is a number', {timezone: 7}, 2],
      ['no drinker could have had that', {drinks: {1000: {beer: 1e300}}}],
      ['drinks that are a word', {drinks: 'SECRET'}, 2],
      ['a session that is a word', 'SECRET'],
    ])('one session with %s stops nothing', (_, more, kept = 1) => {
      const bad = pushId(NOW - 2 * DAY);
      const data = reduceOne({
        sessions: {
          [uid('x')]: {
            [bad]: typeof more === 'string' ? more : {...session, ...more},
            [good]: session,
          },
        },
      });
      expect(data.people).toHaveLength(1);
      expect(data.people[0].sessions).toHaveLength(kept);
      expect(data.skipped).toEqual({unreadable: 2 - kept, oddSessionId: 0});
    });

    test('nor does a bad account, status, log entry or event', () => {
      const data = reduceOne({
        users: {
          [uid('x')]: {agreed_to_terms_at: 1, timezone: {selected: 7}},
          [uid('y')]: 'SECRET',
        },
        accounts: [
          {
            localId: uid('x'),
            createdAt: String(NOW - 30 * DAY),
            providerUserInfo: [{providerId: 'telegraph'}, {}],
          },
          {localId: uid('y'), createdAt: '1e20'},
          null,
        ],
        status: {[uid('x')]: {last_online: 1e20}, [uid('y')]: null},
        log: {[uid('x')]: {1: {ts: 1e20, data: 'null'}, 2: 'SECRET'}},
        lines: [null, line({event: 'app_opened', occurredAt: 1e20}, {})],
      });
      expect(data.people).toHaveLength(1);
      expect(data.people[0]).not.toHaveProperty('seen');
      expect(data.events).toMatchObject({read: 2, unknown: 2});
    });

    test('a clock a day ahead costs the session, not the person', () => {
      const ahead = pushId(NOW + 3 * DAY);
      const data = reduceOne({
        sessions: {[uid('x')]: {[ahead]: session, [good]: session}},
      });
      expect(data.left.seeded).toBe(0);
      expect(data.people[0].sessions).toHaveLength(1);
      expect(data.skipped).toEqual({unreadable: 0, oddSessionId: 1});
      // With no other session it's still somebody who logged, with a phone.
      const only = reduceOne({sessions: {[uid('x')]: {[ahead]: session}}});
      expect(only.left).toMatchObject({accounts: 0, seeded: 0});
      expect(only.people).toHaveLength(1);
    });

    test('an id the app cannot make is left out, and seeded if it has no other', () => {
      const mixed = reduceOne({
        sessions: {[uid('x')]: {session_1: session, [good]: session}},
      });
      expect(mixed.people[0].sessions).toHaveLength(1);
      expect(mixed.skipped).toEqual({unreadable: 0, oddSessionId: 1});
      const seeded = reduceOne({
        sessions: {[uid('x')]: {session_1: session, session_2: session}},
      });
      expect(seeded.people).toHaveLength(0);
      expect(seeded.left.seeded).toBe(1);
    });

    describe('of the rules it keeps from when somebody counts, and no more', () => {
      const nights = [20, 15, 10, 5].map(days => NOW - days * DAY);
      const sessions = {
        [uid('x')]: Object.fromEntries(
          nights.map(at => [pushId(at), {start_time: at, type: 'live'}]),
        ),
      };
      const account = (more: Record<string, unknown>) => ({
        accounts: [
          {
            localId: uid('x'),
            createdAt: String(NOW - 30 * DAY),
            email: 'jam@mail.example',
            displayName: 'Jam',
            ...more,
          },
        ],
        sessions,
      });
      const pigeon = {providerUserInfo: [{providerId: 'carrier-pigeon'}]};

      test('for a rule that is asked again, the third session here', () => {
        const [person] = reduceOne(account(pigeon)).people;
        expect(person).toMatchObject({countsFrom: nights[2] / 60000});
        const [other] = reduceOne(account({})).people;
        expect(other).not.toHaveProperty('countsFrom');
      });

      test('and nothing else tells which rules there were', () => {
        const {rules} = RULES;
        const others = {
          format: 1,
          rules: {
            robot: {any: [{fact: 'timezone', startsWith: ['Mars/']}]},
            robotSecond: {any: [{fact: 'displayName', contains: ['toast']}]},
            test: rules.test,
          },
        };
        expect(reduceOne({...account(pigeon), rules: others})).toEqual(
          reduceOne(account(pigeon)),
        );
        expect(
          Object.keys(reduceOne(account(pigeon)).people[0]).sort(),
        ).toEqual([
          'buckets',
          'countsFrom',
          'deletes',
          'events',
          'id',
          'logFrom',
          'sessions',
          'signup',
        ]);
      });

      test.each([
        ['none', {}, []],
        [
          'an address in capitals',
          {email: 'X.MARMALADE@y.example'},
          ['robotSecond'],
        ],
        ['a word that only holds one', {email: 'marmalades@y.example'}, []],
        ['the word after the @', {email: 'x@marmalade.example'}, []],
        ['no @ at all', {email: 'marmalade'}, ['robotSecond']],
        ['two of them', {email: 'x@marmalade@y.example'}, ['robotSecond']],
      ])('reads an address: %s', (_, more, why) => {
        const {left} = reduceOne(account(more));
        expect(
          Object.keys(left).filter(key => key !== 'accounts' && left[key]),
        ).toEqual(why);
      });

      test('somebody left out for another reason is no robot as well', () => {
        const {left} = reduceOne({
          ...account({email: 'marmalade@y.example'}),
          users: {
            [uid('x')]: {
              role: 'admin',
              timezone: {selected: 'Antarctica/Troll'},
            },
          },
        });
        expect(left).toMatchObject({
          accounts: 1,
          admin: 1,
          robot: 0,
          robotSecond: 0,
        });
        // And one who fits both robot rules is counted under the first.
        expect(
          reduceOne({
            ...account({email: 'marmalade@y.example'}),
            users: {[uid('x')]: {timezone: {selected: 'Antarctica/Troll'}}},
          }).left,
        ).toMatchObject({accounts: 1, robot: 1, robotSecond: 0});
      });
    });
  });

  test('keeps an experiment the app would use, and names a malformed one', () => {
    const data = JSON.parse(pull().text) as Reduced;
    expect(Object.keys(data.experiments)).toEqual(['SESSION_FEED']);
    expect(data.malformed).toEqual(['AA_CHECK']);
    expect(data.flags).toEqual({SESSION_FEED: true});
  });

  test('counts an event once, and only events on the list', () => {
    const data = JSON.parse(pull().text) as Reduced;
    expect(data.events).toMatchObject({
      source: 'product-events',
      read: 6,
      repeated: 1,
      unknown: 2,
      leftOut: 1,
    });
    const events = data.people.flatMap(person => person.events);
    expect(events).toEqual([
      expect.objectContaining({event: 'logging_opened', mode: 'live'}),
      expect.objectContaining({
        event: 'app_opened',
        version: 'other',
        platform: 'other',
        install: 'other',
      }),
    ]);
  });

  test('looks for the bucket where the server makes it, and only there', () => {
    const asked = run<string[]>(
      `const asked = [];
       const request = async (method, url, body) => {
         asked.push(...body.resourceNames);
         return {entries: []};
       };
       await net.readEvents(request, 'dev', 0, () => {});
       console.log(JSON.stringify(asked));`,
    );
    expect(asked).toEqual([
      'projects/dev-alcohol-tracker-db/locations/europe-west1/buckets/product-events/views/_AllLogs',
    ]);
  });

  test('reads the default log bucket while there is none for events', () => {
    const data = JSON.parse(pull([], false).text) as Reduced;
    // That one forgets after 30 days, however far back it was asked.
    expect(data.events).toMatchObject({
      source: 'default',
      read: 0,
      since: (NOW - 30 * DAY) / 60000,
    });
  });

  test('reads events back to the start of the oldest experiment', () => {
    const sinceDays = (starts: number[], more: Record<string, unknown> = {}) =>
      run<number>(
        `const experiments = Object.fromEntries(input.starts.map((days, i) => {
           const at = input.now - days * 86400000;
           return ['FLAG_' + i, {id: 'made_' + i, status: 'running', treatment: 50,
             min_version: '1.0.6', started_at: at, steps: [{at, treatment: 50}]}];
         }));
         const request = async (method, url) =>
           url.includes('logging') ? {entries: []}
             : url.includes('config/experiments') ? experiments : {};
         const {events} = await main.collect(request,
           {env: 'prod', now: input.now, rules: input.rules, ...input.more});
         console.log(JSON.stringify((input.now / 60000 - events.since) / 1440));`,
        {starts, more, now: NOW, rules: RULES},
      );
    expect(sinceDays([])).toBe(90);
    expect(sinceDays([20])).toBe(90);
    expect(sinceDays([20, 120])).toBe(121);
    // The bucket holds no more than that.
    expect(sinceDays([200])).toBe(180);
    // Nobody can tell when one given by hand started.
    expect(sinceDays([], {ids: ['by_hand']})).toBe(180);
    expect(sinceDays([120], {eventDays: 7})).toBe(7);
  });
});

describe('product analysis: where it is kept', () => {
  const save = (where: string) =>
    run<string>(
      `let result;
       try { result = store.save({env: 'prod', readAt: 1, people: []}, input); }
       catch (error) { result = error.message; }
       console.log(JSON.stringify(result));`,
      where,
    );
  const clean = (args: Record<string, unknown> = {}) =>
    run<{deleted: string[]; kept: string[]; error?: string}>(
      `let result;
       try { result = store.clean(input); }
       catch (error) { result = {error: error.message}; }
       console.log(JSON.stringify(result));`,
      {base, ...args},
    );

  test('only this user can open the folder and the files', () => {
    const dir = save(base);
    /* eslint-disable no-bitwise -- the permission bits of a file mode */
    expect(statSync(dir).mode & 0o777).toBe(0o700);
    readdirSync(dir).forEach(name =>
      expect(statSync(join(dir, name)).mode & 0o777).toBe(0o600),
    );
    /* eslint-enable no-bitwise */
  });

  test.each([
    ['a repository', (at: string) => mkdirSync(join(at, '.git'))],
    [
      'a worktree, where .git is a file',
      (at: string) => writeFileSync(join(at, '.git'), 'gitdir: elsewhere'),
    ],
  ])('refuses a folder inside %s', (_, make) => {
    make(base);
    const inner = join(base, 'a', 'b');
    mkdirSync(inner, {recursive: true});
    expect(save(inner)).toMatch(/^Refused: .* inside a git work tree/);
    expect(readdirSync(inner)).toEqual([]);
  });

  test('clean deletes what the tool made and nothing else', () => {
    const made = [save(base), save(base)];
    // The right name but no marker, a marker by somebody else, and a link.
    const unmarked = join(base, 'kiroku-product-analysis-other');
    const foreign = join(base, 'kiroku-product-analysis-foreign');
    const target = join(base, 'elsewhere');
    [unmarked, foreign, target].forEach(dir => mkdirSync(dir));
    writeFileSync(join(unmarked, 'reduced.json'), 'mine');
    writeFileSync(join(foreign, '.kiroku-product-analysis'), '{"tool":"x"}');
    writeFileSync(
      join(target, '.kiroku-product-analysis'),
      '{"tool":"kiroku-product-analysis"}',
    );
    symlinkSync(target, join(base, 'kiroku-product-analysis-link'));

    expect(clean().deleted.sort()).toEqual([...made].sort());
    made.forEach(dir => expect(existsSync(dir)).toBe(false));
    expect(readdirSync(base).sort()).toEqual([
      'elsewhere',
      'kiroku-product-analysis-foreign',
      'kiroku-product-analysis-link',
      'kiroku-product-analysis-other',
    ]);
    expect(readdirSync(target)).toHaveLength(1);
    expect(clean({dir: unmarked}).error).toMatch(/^Refused/);
  });

  test.each(['', '/', '/.', '//', '/x/..'])(
    'a link to a folder it made is refused, written with "%s" at the end',
    ending => {
      const real = save(realpathSync(mkdtempSync(join(base, 'other-'))));
      const link = join(base, 'kiroku-product-analysis-link');
      symlinkSync(real, link);
      expect(clean({dir: `${link}${ending}`}).error).toMatch(/^Refused/);
      expect(readdirSync(real)).toHaveLength(2);
      expect(() =>
        run(`store.load({env: 'prod', dir: input});`, `${link}${ending}`),
      ).toThrow('is not a folder made by');
      // The folder itself is fine, however it is written.
      expect(clean({dir: `${real}/`}).deleted).toEqual([real]);
    },
  );

  test('clean without a folder leaves a link alone', () => {
    symlinkSync(save(base), join(base, 'kiroku-product-analysis-link'));
    expect(clean().deleted).toHaveLength(1);
  });

  test('clean leaves a file somebody put beside the data', () => {
    const dir = save(base);
    writeFileSync(join(dir, 'notes.txt'), 'mine');
    expect(clean()).toEqual({deleted: [], kept: [dir]});
    expect(readdirSync(dir).sort()).toEqual([
      '.kiroku-product-analysis',
      'notes.txt',
    ]);
  });
});
