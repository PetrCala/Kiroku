/**
 * @jest-environment node
 */
/* eslint-disable @typescript-eslint/naming-convention -- keys are SQL column names */

/**
 * Guards `scripts/performance.mjs`, the read-only boot performance reader (see
 * contributingGuides/PERFORMANCE.md).
 *
 * The script is an ESM `.mjs` outside the Jest transform, so its exports are
 * exercised in a child Node process. Every value here is made up.
 */

import {spawnSync} from 'child_process';
import {join} from 'path';
import {pathToFileURL} from 'url';
import {BOOT_GATES} from '@libs/BootGate';
import getFriendsOpenTrace from '@libs/FriendsOpenMetrics/getFriendsOpenTrace';
import {getBootTimelineTrace} from '@libs/StartupMetrics/index.native';

jest.mock('react-native-performance', () => ({}));
jest.mock('@libs/Environment/Environment', () => ({}));
jest.mock('@libs/Firebase/FirebasePerformance', () => ({}));

const SCRIPT = join(__dirname, '..', '..', 'scripts', 'performance.mjs');

type Gate = {
  p50: number | null;
  p90: number | null;
  missing: number;
  missingAtCap: number;
};

type Report = {
  window: {days: number; from: string; to: string};
  exportFound: boolean;
  minBoots: number;
  suppressedGroups: number;
  groups: Array<{
    platform: string;
    appVersion: string;
    appStateAtMount: string;
    signedIn: boolean | null;
    boots: number;
    releasedBy: Record<string, number>;
    hiddenMs: {p50: number | null; p90: number | null};
    gates: Record<string, Gate>;
  }>;
};

const WINDOW = {
  days: 7,
  from: '2026-01-01T00:00:00.000Z',
  to: '2026-01-08T00:00:00.000Z',
};
const APPS = [
  {platform: 'ios', id: 'com.example.app'},
  {platform: 'android', id: 'com.example_app'},
];

/** Runs `body` in a Node process with the script's exports as `lib`. */
function run<T>(body: string, input: unknown = null): T {
  const code = `
    import * as lib from ${JSON.stringify(pathToFileURL(SCRIPT).href)};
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

const toReport = (result: unknown) =>
  run<Report>(
    `console.log(JSON.stringify(lib.toReport(input.window, input.result)));`,
    {window: WINDOW, result},
  );

const query = () =>
  run<string>(`console.log(JSON.stringify(lib.buildQuery(input)));`, [
    {platform: 'ios', table: 'com_example_app_IOS'},
    {platform: 'android', table: 'com_example_app_ANDROID'},
  ]);

/** A made-up aggregated row, as the query returns one. */
function row(overrides: Record<string, unknown> = {}) {
  const gates = Object.fromEntries(
    BOOT_GATES.flatMap(gate => [
      [`${gate}_present`, 40],
      [`${gate}_present_at_cap`, 5],
      [`${gate}_p50`, 100],
      [`${gate}_p90`, 200],
    ]),
  );
  return {
    platform: 'ios',
    app_version: '9.9.9',
    app_state: 'active',
    signed_in: 'yes',
    boots: 40,
    released_gates: 35,
    released_authDataCap: 5,
    released_forceHide: 0,
    released_none: 0,
    at_cap: 5,
    hidden_present: 40,
    hidden_p50: 800,
    hidden_p90: 1500,
    ...gates,
    ...overrides,
  };
}

describe('command line', () => {
  const parse = (argv: string[]) =>
    run<Record<string, unknown>>(
      `console.log(JSON.stringify(lib.parseArgs(input)));`,
      argv,
    );

  it('defaults to a 7 day window', () => {
    expect(parse(['boot'])).toEqual({
      command: 'boot',
      days: 7,
      json: false,
      allDevices: false,
      help: false,
    });
  });

  it('reads --all-devices', () => {
    expect(parse(['friends', '--all-devices'])).toMatchObject({
      command: 'friends',
      allDevices: true,
    });
  });

  it('reads the flags', () => {
    expect(parse(['boot', '--days', '28', '--json'])).toMatchObject({
      days: 28,
      json: true,
    });
  });

  it.each([['0'], ['91'], ['seven']])('rejects --days %s', days => {
    expect(() => parse(['boot', '--days', days])).toThrow(
      '--days takes a whole number',
    );
  });

  it.each([['--wat'], ['extra']])('rejects the argument %s', arg => {
    expect(() => parse(['boot', arg])).toThrow(`Unknown argument: ${arg}`);
  });
});

describe('buildQuery', () => {
  it('reads each app table once, inside the window', () => {
    const sql = query();
    expect(sql).toContain(
      "SELECT 'ios' AS platform, event_type,\n    event_name",
    );
    expect(sql).toContain(
      '`alcohol-tracker-db.firebase_performance.com_example_app_IOS`',
    );
    expect(sql).toContain(
      '`alcohol-tracker-db.firebase_performance.com_example_app_ANDROID`',
    );
    expect(sql.match(/event_timestamp >= @from/g)).toHaveLength(2);
    expect(sql.match(/UNION ALL/g)).toHaveLength(1);
  });

  it('asks for every metric the app sends for a gate', () => {
    const readyAt = Object.fromEntries(BOOT_GATES.map(gate => [gate, 1]));
    const {metrics} = getBootTimelineTrace({
      readyAt,
      releasedAt: 1,
      releasedBy: 'gates',
      hiddenAt: 1,
      signedIn: 'yes',
      migrationResult: 'completed',
      appStateAtMount: 'active',
      backgroundMs: 0,
      mountMsSinceProcessStart: 1,
    });
    const sql = query();
    // Metrics outside the contract.
    const unread = [
      'released_ms',
      'background_ms',
      'mount_since_process_start_ms',
    ];
    Object.keys(metrics)
      .filter(name => !unread.includes(name))
      .forEach(name => expect(sql).toContain(`event_name = '${name}'`));
  });

  it('suppresses small groups inside BigQuery and returns one value', () => {
    const sql = query();
    expect(sql).toContain('COUNTIF(boots < 20) AS suppressedGroups');
    expect(sql).toContain('IF(boots >= 20, grouped, NULL) IGNORE NULLS');
    expect(sql).toContain('SELECT TO_JSON_STRING(');
    expect(sql).toContain('AS `groups`');
  });
});

describe('toReport', () => {
  it('maps an aggregated row to the contract', () => {
    const report = toReport({
      suppressedGroups: 2,
      groups: [
        row({
          userData_present: 36,
          userData_present_at_cap: 1,
          preferences_present: 0,
          preferences_present_at_cap: 0,
          preferences_p50: null,
          preferences_p90: null,
        }),
      ],
    });
    expect(report).toMatchObject({
      window: WINDOW,
      exportFound: true,
      minBoots: 20,
      suppressedGroups: 2,
    });
    const [group] = report.groups;
    expect(group).toMatchObject({
      platform: 'ios',
      appVersion: '9.9.9',
      appStateAtMount: 'active',
      signedIn: true,
      boots: 40,
      releasedBy: {gates: 35, authDataCap: 5, forceHide: 0, none: 0},
      hiddenMs: {p50: 800, p90: 1500},
    });
    expect(Object.keys(group.gates)).toEqual([...BOOT_GATES]);
    expect(group.gates.userData).toEqual({
      p50: 100,
      p90: 200,
      missing: 4,
      missingAtCap: 4,
    });
    expect(group.gates.preferences).toEqual({
      p50: null,
      p90: null,
      missing: 40,
      missingAtCap: 5,
    });
  });

  it.each([
    ['yes', true],
    ['no', false],
    ['unknown', null],
    ['something', null],
  ])('maps signed_in %s to %s', (value, expected) => {
    const report = toReport({groups: [row({signed_in: value})]});
    expect(report.groups[0].signedIn).toBe(expected);
  });

  it('does not pass unknown attribute values through', () => {
    const [group] = toReport({
      groups: [row({app_state: 'inactive', app_version: 'free text'})],
    }).groups;
    expect(group.appStateAtMount).toBe('other');
    expect(group.appVersion).toBe('other');
  });

  it('lists the newest version first', () => {
    const report = toReport({
      groups: [
        row({app_version: '1.0.9'}),
        row({app_version: '1.0.10'}),
        row({platform: 'android'}),
      ],
    });
    expect(report.groups.map(g => `${g.platform} ${g.appVersion}`)).toEqual([
      'android 9.9.9',
      'ios 1.0.10',
      'ios 1.0.9',
    ]);
  });

  it('reads a window with no group as found and empty', () => {
    expect(toReport({suppressedGroups: 0, groups: null})).toMatchObject({
      exportFound: true,
      groups: [],
    });
  });

  it('throws when boots have no metric rows', () => {
    expect(() => toReport({groups: [row({hidden_present: 0})]})).toThrow(
      'Unexpected export shape',
    );
  });

  it('reports a missing export as no data', () => {
    expect(toReport(null)).toEqual({
      window: WINDOW,
      exportFound: false,
      minBoots: 20,
      suppressedGroups: 0,
      groups: [],
    });
  });
});

/** A made-up aggregated row of the friends query. */
function friendsRow(overrides: Record<string, unknown> = {}) {
  const metrics = Object.fromEntries(
    [
      'tap_to_skeleton_ms',
      'tap_to_request_ms',
      'request_ms',
      'batch_reads',
      'tap_to_rows_ms',
      'rows_to_avatars_ms',
      'friends',
      'saved_list_age_min',
    ].flatMap(metric => [
      [`${metric}_present`, 10],
      [`${metric}_p50`, 100],
      [`${metric}_p90`, 200],
    ]),
  );
  return {
    platform: 'ios',
    app_version: '9.9.9',
    source: 'tab',
    open_kind: 'repeat',
    saved_list: 'yes',
    opens: 10,
    released_saved_list: 8,
    released_fetch: 2,
    released_timeout: 0,
    released_offline: 0,
    released_none: 0,
    batch_reads_many: 1,
    ...metrics,
    ...overrides,
  };
}

const friendsQuery = (allDevices = false) =>
  run<string>(
    `console.log(JSON.stringify(lib.buildFriendsQuery(input.tables, {allDevices: input.allDevices})));`,
    {
      tables: [
        {platform: 'ios', table: 'com_example_app_IOS'},
        {platform: 'android', table: 'com_example_app_ANDROID'},
      ],
      allDevices,
    },
  );

const toFriendsReport = (result: unknown) =>
  run<{
    exportFound: boolean;
    minOpens: number;
    suppressedGroups: number;
    groups: Array<{
      platform: string;
      appVersion: string;
      source: string;
      open: string;
      savedList: string | null;
      opens: number;
      releasedBy: Record<string, number>;
      batchReadsMany: number;
      metrics: Record<
        string,
        {p50: number | null; p90: number | null; n: number}
      >;
    }>;
  }>(
    `console.log(JSON.stringify(lib.toFriendsReport(input.window, input.result)));`,
    {window: WINDOW, result},
  );

describe('buildFriendsQuery', () => {
  it('reads each app table once, for the friends_open trace only', () => {
    const sql = friendsQuery();
    expect(sql).toContain(
      '`alcohol-tracker-db.firebase_performance.com_example_app_IOS`',
    );
    expect(sql).toContain(
      '`alcohol-tracker-db.firebase_performance.com_example_app_ANDROID`',
    );
    expect(sql.match(/event_timestamp >= @from/g)).toHaveLength(2);
    expect(sql.match(/event_name = 'friends_open'/g)).toHaveLength(2);
    expect(sql.match(/parent_trace_name = 'friends_open'/g)).toHaveLength(2);
    expect(sql).not.toContain('boot_splash');
  });

  it('reads every metric and attribute the trace carries', () => {
    const {metrics, attributes} = getFriendsOpenTrace({
      source: 'tab',
      open: 'repeat',
      network: 'wifi',
      skeletonAt: 1,
      rowsAt: 2,
      avatarsAt: 3,
      requestStartAt: [1],
      requestEndAt: [2],
      details: {
        saved_list: 'yes',
        released_by: 'fetch',
        friends: 1,
        saved_list_age_min: 1,
      },
    });
    const sql = friendsQuery();
    Object.keys(metrics).forEach(name =>
      expect(sql).toContain(`event_name = '${name}'`),
    );
    // `network` is in the trace for a reader that wants it, not in the groups.
    Object.keys(attributes)
      .filter(name => name !== 'network')
      .forEach(name => expect(sql).toContain(`key = '${name}'`));
  });

  it('leaves out robot and emulator devices unless asked to keep them', () => {
    expect(friendsQuery()).toContain("NOT LIKE 'Google sdk_gphone%'");
    expect(friendsQuery()).toContain("platform = 'android'");
    expect(friendsQuery(true)).not.toContain('sdk_gphone');
  });

  it('suppresses groups under 5 opens inside BigQuery and returns one value', () => {
    const sql = friendsQuery();
    expect(sql).toContain('COUNTIF(opens < 5) AS suppressedGroups');
    expect(sql).toContain('IF(opens >= 5, grouped, NULL) IGNORE NULLS');
    expect(sql).toContain('SELECT TO_JSON_STRING(');
    expect(sql).toContain('AS `groups`');
  });
});

describe('toFriendsReport', () => {
  it('maps an aggregated row to the contract', () => {
    const report = toFriendsReport({
      suppressedGroups: 3,
      groups: [
        friendsRow({
          tap_to_skeleton_ms_present: 0,
          tap_to_skeleton_ms_p50: null,
          tap_to_skeleton_ms_p90: null,
        }),
      ],
    });
    expect(report).toMatchObject({
      exportFound: true,
      minOpens: 5,
      suppressedGroups: 3,
    });
    const [group] = report.groups;
    expect(group).toMatchObject({
      platform: 'ios',
      appVersion: '9.9.9',
      source: 'tab',
      open: 'repeat',
      savedList: 'yes',
      opens: 10,
      releasedBy: {saved_list: 8, fetch: 2, timeout: 0, offline: 0, none: 0},
      batchReadsMany: 1,
    });
    expect(group.metrics.tap_to_rows_ms).toEqual({p50: 100, p90: 200, n: 10});
    expect(group.metrics.tap_to_skeleton_ms).toEqual({
      p50: null,
      p90: null,
      n: 0,
    });
  });

  it('does not pass unknown attribute values through', () => {
    const [group] = toFriendsReport({
      groups: [
        friendsRow({
          app_version: 'free text',
          source: 'carrier pigeon',
          open_kind: 'other',
          saved_list: 'unknown',
        }),
      ],
    }).groups;
    expect(group).toMatchObject({
      appVersion: 'other',
      source: 'other',
      open: 'other',
      savedList: null,
    });
  });

  it('splits a version by source, open and saved list, in reading order', () => {
    const report = toFriendsReport({
      groups: [
        friendsRow({saved_list: 'none'}),
        friendsRow({open_kind: 'first_in_run'}),
        friendsRow({source: 'deeplink'}),
        friendsRow({app_version: '9.9.10'}),
        friendsRow({platform: 'android'}),
      ],
    });
    expect(
      report.groups.map(
        g =>
          `${g.platform} ${g.appVersion} ${g.source} ${g.open} ${g.savedList}`,
      ),
    ).toEqual([
      'android 9.9.9 tab repeat yes',
      'ios 9.9.10 tab repeat yes',
      'ios 9.9.9 tab first_in_run yes',
      'ios 9.9.9 tab repeat none',
      'ios 9.9.9 deeplink repeat yes',
    ]);
  });

  it('throws when opens have no metric rows', () => {
    expect(() =>
      toFriendsReport({groups: [friendsRow({batch_reads_present: 0})]}),
    ).toThrow('Unexpected export shape');
  });

  it('reports a missing export as no data', () => {
    expect(toFriendsReport(null)).toMatchObject({
      exportFound: false,
      suppressedGroups: 0,
      groups: [],
    });
  });
});

describe('formatFriendsReport', () => {
  const format = (result: unknown) =>
    run<string>(
      `console.log(JSON.stringify(lib.formatFriendsReport(lib.toFriendsReport(input.window, input.result))));`,
      {window: WINDOW, result},
    );

  it('prints one block per version with a line per group and metric', () => {
    const text = format({
      suppressedGroups: 2,
      groups: [friendsRow(), friendsRow({saved_list: 'none'})],
    });
    expect(text.match(/^ios 9\.9\.9$/gm)).toHaveLength(1);
    expect(text).toContain('2 groups under 5 opens are not shown.');
    expect(text).toContain(
      'tab, repeat, saved list: 10 opens, 1 with more than one read (saved_list 8, fetch 2, timeout 0, offline 0, none 0)',
    );
    expect(text).toContain('tab, repeat, no saved list: 10 opens');
    expect(text).toMatch(/tap_to_rows_ms\s+100\s+200\s+10/);
  });

  it('says there is no data yet without an export', () => {
    expect(format(null)).toContain('No data yet');
  });
});

describe('formatReport', () => {
  const format = (result: unknown) =>
    run<string>(
      `console.log(JSON.stringify(lib.formatReport(lib.toReport(input.window, input.result))));`,
      {window: WINDOW, result},
    );

  it('prints one block per platform and version', () => {
    const text = format({
      suppressedGroups: 1,
      groups: [row(), row({signed_in: 'no'})],
    });
    expect(text.match(/^ios 9\.9\.9$/gm)).toHaveLength(1);
    expect(text).toContain('1 groups under 20 boots are not shown.');
    expect(text).toContain(
      'active, signed out: 40 boots (gates 35, authDataCap 5, forceHide 0, none 0)',
    );
  });

  it('says there is no data yet without an export', () => {
    expect(format(null)).toContain('No data yet');
  });
});

describe('findTables', () => {
  /** The tables found when the table list behaves as `request` does. */
  const find = (request: string) =>
    run<{tables: unknown[]; warnings: string[]}>(
      `
        const warnings = [];
        const tables = await lib.findTables(${request}, input, w => warnings.push(w));
        console.log(JSON.stringify({tables, warnings}));
      `,
      APPS,
    );
  const listing = (...ids: string[]) =>
    `async () => (${JSON.stringify({
      tables: ids.map(tableId => ({tableReference: {tableId}})),
    })})`;
  const failing = (status: number) =>
    `async () => { throw Object.assign(new Error('HTTP ${status}'), {status: ${status}}); }`;

  it('matches each app to its table', () => {
    expect(
      find(listing('com_example_app_ANDROID', 'com_example_app_IOS', 'other'))
        .tables,
    ).toEqual([
      {platform: 'ios', table: 'com_example_app_IOS'},
      {platform: 'android', table: 'com_example_app_ANDROID'},
    ]);
  });

  it('finds nothing without the dataset', () => {
    expect(find(failing(404))).toEqual({tables: [], warnings: []});
  });

  it('finds nothing in an empty dataset', () => {
    expect(find(listing())).toEqual({tables: [], warnings: []});
  });

  it('warns about a dataset with only unrecognized tables', () => {
    const {tables, warnings} = find(listing('com_example_other_IOS'));
    expect(tables).toEqual([]);
    expect(warnings[0]).toContain('com_example_other_IOS');
  });

  it('does not hide an access error as a missing export', () => {
    expect(() => find(failing(403))).toThrow('HTTP 403');
  });
});

describe('runQuery', () => {
  const ask = (responses: unknown[]) =>
    run<{result: unknown; calls: Array<{url: string; body?: unknown}>}>(
      `
        const calls = [];
        const result = await lib.runQuery(
          async (url, body) => { calls.push({url, body}); return input.responses[calls.length - 1]; },
          [{platform: 'ios', table: 'com_example_app_IOS'}],
          input.window,
        );
        console.log(JSON.stringify({result, calls}));
      `,
      {responses, window: WINDOW},
    );
  const done = {
    jobComplete: true,
    rows: [{f: [{v: '{"suppressedGroups":1,"groups":null}'}]}],
  };

  it('passes the window as parameters and waits for a slow job', () => {
    const {result, calls} = ask([
      {jobComplete: false, jobReference: {jobId: 'job', location: 'EU'}},
      done,
    ]);
    expect(result).toEqual({suppressedGroups: 1, groups: null});
    expect(calls[0].body).toMatchObject({
      useLegacySql: false,
      queryParameters: [
        {name: 'from', parameterValue: {value: WINDOW.from}},
        {name: 'to', parameterValue: {value: WINDOW.to}},
      ],
    });
    expect(calls[1].url).toContain('/queries/job?location=EU');
    expect(calls[1].body).toBeUndefined();
  });

  it('throws on a response without a result', () => {
    expect(() => ask([{jobComplete: true}])).toThrow('no result row');
  });
});

describe('client', () => {
  it('names the request and hints at access without printing the token', () => {
    const message = run<string>(`
      const request = lib.client('secret-token', async () => new Response('denied', {status: 403}));
      console.log(JSON.stringify(await request('https://example.test/q', {}).catch(e => e.message)));
    `);
    expect(message).toContain('POST https://example.test/q\nHTTP 403: denied');
    expect(message).toContain('BigQuery Job User');
    expect(message).not.toContain('secret-token');
  });
});

describe('auth', () => {
  /**
   * Runs the command with only these variables. The empty PATH means that a
   * regression cannot reach a real login from this test.
   */
  const boot = (env: Record<string, string>) =>
    spawnSync(process.execPath, [SCRIPT, 'boot'], {
      encoding: 'utf8',
      env: {...env, NODE_ENV: 'test', PATH: ''},
    });

  it('fails on an empty token instead of using a local login', () => {
    const child = boot({PERFORMANCE_ACCESS_TOKEN: ' '});
    expect(child.status).toBe(1);
    expect(child.stderr.trim()).toBe(
      'PERFORMANCE_ACCESS_TOKEN is set but empty.',
    );
  });

  it('does not use a local login under CI', () => {
    const child = boot({CI: 'true'});
    expect(child.status).toBe(1);
    expect(child.stderr).toContain('CI is set');
  });

  it('does not print a malformed token', () => {
    const child = boot({PERFORMANCE_ACCESS_TOKEN: 'secret\ntoken'});
    expect(child.status).toBe(1);
    expect(child.stderr).not.toContain('secret');
  });
});
