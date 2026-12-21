#!/usr/bin/env node
/**
 * Kiroku boot performance reader (zero-dependency, read-only).
 *
 * Summarizes the production apps' `boot_splash` and `friends_open` traces from
 * the Firebase Performance BigQuery export. It lists the export's tables and
 * runs one SELECT that aggregates inside BigQuery, so no raw rows leave it. It
 * never prints a token.
 *
 * Requires Node 18+ (global fetch). No npm dependencies. See
 * contributingGuides/PERFORMANCE.md.
 *
 * Usage:
 *   node scripts/performance.mjs boot [--days 7] [--json]
 *   node scripts/performance.mjs friends [--days 7] [--json] [--all-devices]
 *
 * Commands:
 *   boot     One record per platform, app version, app state at mount and
 *            signed-in state: boot count, what released the splash, and p50 /
 *            p90 of every boot gate. Groups under 20 boots are dropped and
 *            only counted.
 *   friends  One record per platform, app version, source, open (first in the
 *            app run or a repeat) and saved list (yes or none): open count,
 *            what released the list, and p50 / p90 of every timing of opening
 *            the Friends tab. Robot and emulator devices are left out. Groups
 *            under 5 opens are dropped and only counted.
 *
 * Flags:
 *   --days <n>      window ending now, 1 to 90 (default 7)
 *   --json          machine-readable output
 *   --all-devices   friends only: keep the robot and emulator devices too
 *   --help, -h      show this help
 *
 * Auth:
 *   PERFORMANCE_ACCESS_TOKEN   an OAuth access token, for unattended jobs. If
 *                              the variable is defined it is the only auth
 *                              tried, so an empty one is an error.
 *   the local login            used when the variable is undefined and `CI` is
 *                              not set: `gcloud auth login`, otherwise
 *                              `firebase login`.
 */
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
// Node's ESM loader needs the extension.
// eslint-disable-next-line import/extensions
import {accessToken as firebaseAccessToken, cleanText} from './crashlytics.mjs';

const SCRIPT = fileURLToPath(import.meta.url);
const ROOT = path.join(path.dirname(SCRIPT), '..');
const PROJECT = 'alcohol-tracker-db';
const DATASET = 'firebase_performance';
const BASE = `https://bigquery.googleapis.com/bigquery/v2/projects/${PROJECT}`;
const AUTH_HINT =
  'Hint: check that the account or token has not expired and has BigQuery Data Viewer on the firebase_performance dataset and BigQuery Job User on the project. See contributingGuides/PERFORMANCE.md.';
const TIMEOUT_MS = 60000;
const QUERY_WAIT_MS = 30000;
const MAX_POLLS = 10;
/** A runaway guard far above what one window of boot traces should scan. */
const MAX_BYTES_BILLED = String(20 * 1024 ** 3);
const MAX_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;
const MIN_BOOTS = 20;
const TRACE = 'boot_splash';
/** Contract key -> metric name in the trace (see src/libs/StartupMetrics). */
const GATES = {
  navigation: 'navigation_ms',
  auth: 'auth_ms',
  theme: 'theme_ms',
  onyxMigrated: 'onyx_migrated_ms',
  userData: 'user_data_ms',
  preferences: 'preferences_ms',
  coldStartRoute: 'cold_start_route_ms',
};
/**
 * The Friends tab trace (see src/libs/FriendsOpenMetrics). TestFlight and early
 * builds send few opens, so the group floor is far below the boot one.
 */
const FRIENDS_TRACE = 'friends_open';
const MIN_OPENS = 5;
/** Metric name in the trace, in the order a person reads an open. */
const FRIENDS_METRICS = [
  'tap_to_skeleton_ms',
  'tap_to_request_ms',
  'request_ms',
  'batch_reads',
  'tap_to_rows_ms',
  'rows_to_avatars_ms',
  'friends',
  'saved_list_age_min',
];
const FRIENDS_SOURCES = ['tab', 'notification', 'deeplink'];
const FRIENDS_OPENS = ['first_in_run', 'repeat'];
const FRIENDS_SAVED_LISTS = ['yes', 'none'];
const FRIENDS_RELEASES = ['saved_list', 'fetch', 'timeout', 'offline', 'none'];
/**
 * Devices the Friends tab analysis treated as robots: Android emulators, one
 * test phone model, and Android in the US. `--all-devices` keeps them. The
 * `boot` query has no such filter.
 */
const ROBOT_FILTER = `IFNULL(device_name, '') NOT LIKE 'Google sdk_gphone%'
    AND IFNULL(device_name, '') != 'OnePlus OnePlus8Pro'
    AND NOT (platform = 'android' AND IFNULL(country, '') = 'US')`;
const RELEASES = ['gates', 'authDataCap', 'forceHide', 'none'];
const APP_STATES = ['active', 'background'];
const SIGNED_IN = {yes: true, no: false};
const VERSION = '^[0-9]{1,4}([.][0-9]{1,6}){0,3}(-[0-9]{1,6})?$';
const L = (s = '') => console.log(s);

// ---- SQL --------------------------------------------------------------------
/** The value of one custom attribute of the current row. */
function attribute(key) {
  return `(SELECT value FROM UNNEST(custom_attributes) WHERE key = '${key}' LIMIT 1)`;
}

/**
 * The one query. `tables` is `[{platform, table}]`; the result is a single
 * JSON string `{suppressedGroups, groups}`.
 *
 * The export writes a trace as one DURATION_TRACE row and each custom metric as
 * its own TRACE_METRIC row, which repeats the trace's custom attributes. Both
 * kinds group by the same dimensions, so no row needs to be joined to another.
 */
function buildQuery(tables) {
  const events = tables
    .map(
      ({platform, table}) => `  SELECT '${platform}' AS platform, event_type,
    event_name, app_display_version, custom_attributes,
    trace_info.metric_info.metric_value AS value
  FROM \`${PROJECT}.${DATASET}.${table}\`
  WHERE event_timestamp >= @from AND event_timestamp < @to
    AND ((event_type = 'DURATION_TRACE' AND event_name = '${TRACE}')
      OR (event_type = 'TRACE_METRIC' AND parent_trace_name = '${TRACE}'))`,
    )
    .join('\n  UNION ALL\n');

  const isBoot = "event_type = 'DURATION_TRACE'";
  const isMetric = name =>
    `event_type = 'TRACE_METRIC' AND event_name = '${name}'`;
  const quantile = (name, percent) =>
    `APPROX_QUANTILES(IF(${isMetric(name)}, value, NULL), 100)[OFFSET(${percent})]`;

  const columns = [
    `COUNTIF(${isBoot}) AS boots`,
    ...RELEASES.map(
      release =>
        `COUNTIF(${isBoot} AND released_by = '${release}') AS released_${release}`,
    ),
    `COUNTIF(${isBoot} AND released_by = 'authDataCap') AS at_cap`,
    `COUNTIF(${isMetric('hidden_ms')}) AS hidden_present`,
    `${quantile('hidden_ms', 50)} AS hidden_p50`,
    `${quantile('hidden_ms', 90)} AS hidden_p90`,
    ...Object.entries(GATES).flatMap(([gate, metric]) => [
      `COUNTIF(${isMetric(metric)}) AS ${gate}_present`,
      `COUNTIF(${isMetric(metric)} AND released_by = 'authDataCap') AS ${gate}_present_at_cap`,
      `${quantile(metric, 50)} AS ${gate}_p50`,
      `${quantile(metric, 90)} AS ${gate}_p90`,
    ]),
  ];

  return `WITH events AS (
${events}
),
tagged AS (
  SELECT platform, event_type, event_name, value,
    IF(REGEXP_CONTAINS(app_display_version, r'${VERSION}'), app_display_version, 'other') AS app_version,
    CASE ${attribute('app_state_at_mount')}
      WHEN 'active' THEN 'active' WHEN 'background' THEN 'background'
      ELSE 'other' END AS app_state,
    CASE ${attribute('signed_in')}
      WHEN 'yes' THEN 'yes' WHEN 'no' THEN 'no'
      ELSE 'unknown' END AS signed_in,
    ${attribute('released_by')} AS released_by
  FROM events
),
grouped AS (
  SELECT platform, app_version, app_state, signed_in,
    ${columns.join(',\n    ')}
  FROM tagged
  GROUP BY platform, app_version, app_state, signed_in
  HAVING boots > 0
)
SELECT TO_JSON_STRING(STRUCT(
  COUNTIF(boots < ${MIN_BOOTS}) AS suppressedGroups,
  ARRAY_AGG(IF(boots >= ${MIN_BOOTS}, grouped, NULL) IGNORE NULLS) AS \`groups\`
)) AS report
FROM grouped`;
}

// ---- mapping ----------------------------------------------------------------
function numberOrNull(value) {
  return value === null || value === undefined ? null : Number(value);
}

/**
 * One aggregated row as a group of the JSON contract. Every boot sends
 * `hidden_ms`, so a group without it means the export no longer looks the way
 * the query assumes, and that throws instead of reporting every gate missing.
 */
function toGroup(row) {
  const boots = Number(row.boots);
  if (!Number(row.hidden_present)) {
    throw new Error(
      'Unexpected export shape: boot traces have no matching hidden_ms metric rows.',
    );
  }
  const atCap = Number(row.at_cap);
  return {
    platform: row.platform,
    appVersion: new RegExp(VERSION).test(row.app_version)
      ? row.app_version
      : 'other',
    appStateAtMount: APP_STATES.includes(row.app_state)
      ? row.app_state
      : 'other',
    signedIn: SIGNED_IN[row.signed_in] ?? null,
    boots,
    releasedBy: Object.fromEntries(
      RELEASES.map(release => [release, Number(row[`released_${release}`])]),
    ),
    hiddenMs: {
      p50: numberOrNull(row.hidden_p50),
      p90: numberOrNull(row.hidden_p90),
    },
    gates: Object.fromEntries(
      Object.keys(GATES).map(gate => [
        gate,
        {
          p50: numberOrNull(row[`${gate}_p50`]),
          p90: numberOrNull(row[`${gate}_p90`]),
          missing: Math.max(0, boots - Number(row[`${gate}_present`])),
          missingAtCap: Math.max(
            0,
            atCap - Number(row[`${gate}_present_at_cap`]),
          ),
        },
      ]),
    ),
  };
}

/** By platform, newest version first, then the biggest group. */
function sortGroups(groups) {
  return [...groups].sort(
    (a, b) =>
      a.platform.localeCompare(b.platform) ||
      b.appVersion.localeCompare(a.appVersion, 'en', {numeric: true}) ||
      b.boots - a.boots,
  );
}

/**
 * The `--json` document. `result` is the query's parsed JSON, or null when
 * there is no export to query.
 */
function toReport(window, result) {
  return {
    window,
    exportFound: result !== null,
    minBoots: MIN_BOOTS,
    suppressedGroups: Number(result?.suppressedGroups ?? 0),
    groups: sortGroups((result?.groups ?? []).map(toGroup)),
  };
}

function formatReport({window, exportFound, suppressedGroups, groups}) {
  const day = iso => iso.slice(0, 10);
  const lines = [
    `Boot timeline, last ${window.days} days (${day(window.from)} to ${day(window.to)})`,
  ];
  if (!exportFound) {
    lines.push('No data yet: there is no Performance export to query.');
    return lines.join('\n');
  }
  if (suppressedGroups) {
    lines.push(
      `${suppressedGroups} groups under ${MIN_BOOTS} boots are not shown.`,
    );
  }
  if (!groups.length) {
    lines.push(`No group has ${MIN_BOOTS} boots in this window.`);
  }
  const row = cells =>
    `    ${cells[0].padEnd(16)}${cells
      .slice(1)
      .map(cell => cell.padStart(9))
      .join('')}`;
  const text = value => String(value ?? '-');
  let heading;
  for (const group of groups) {
    const next = `${group.platform} ${group.appVersion}`;
    if (next !== heading) {
      heading = next;
      lines.push('', heading);
    }
    const signedIn = {true: 'signed in', false: 'signed out', null: 'unknown'};
    const released = RELEASES.map(r => `${r} ${group.releasedBy[r]}`).join(
      ', ',
    );
    lines.push(
      `  ${group.appStateAtMount}, ${signedIn[group.signedIn]}: ${group.boots} boots (${released})`,
      row(['ms', 'p50', 'p90', 'missing', 'at cap']),
      row(['hidden', text(group.hiddenMs.p50), text(group.hiddenMs.p90)]),
      ...Object.entries(group.gates).map(([name, gate]) =>
        row([
          name,
          text(gate.p50),
          text(gate.p90),
          text(gate.missing),
          text(gate.missingAtCap),
        ]),
      ),
    );
  }
  return lines.join('\n');
}

// ---- friends ----------------------------------------------------------------
/**
 * The Friends tab query, built like the boot one: one SELECT, aggregated inside
 * BigQuery, one JSON string `{suppressedGroups, groups}` out. The export writes
 * an open as one DURATION_TRACE row and each metric as its own TRACE_METRIC row
 * that repeats the open's attributes, so a metric is grouped without a join.
 */
function buildFriendsQuery(tables, {allDevices = false} = {}) {
  const events = tables
    .map(
      ({platform, table}) => `  SELECT '${platform}' AS platform, event_type,
    event_name, app_display_version, custom_attributes, device_name, country,
    trace_info.metric_info.metric_value AS value
  FROM \`${PROJECT}.${DATASET}.${table}\`
  WHERE event_timestamp >= @from AND event_timestamp < @to
    AND ((event_type = 'DURATION_TRACE' AND event_name = '${FRIENDS_TRACE}')
      OR (event_type = 'TRACE_METRIC' AND parent_trace_name = '${FRIENDS_TRACE}'))`,
    )
    .join('\n  UNION ALL\n');

  const isOpen = "event_type = 'DURATION_TRACE'";
  const isMetric = name =>
    `event_type = 'TRACE_METRIC' AND event_name = '${name}'`;
  const quantile = (name, percent) =>
    `APPROX_QUANTILES(IF(${isMetric(name)}, value, NULL), 100)[OFFSET(${percent})]`;
  const oneOf = (key, allowed, other) =>
    `CASE ${attribute(key)} ${allowed
      .map(value => `WHEN '${value}' THEN '${value}'`)
      .join(' ')} ELSE '${other}' END`;

  const columns = [
    `COUNTIF(${isOpen}) AS opens`,
    ...FRIENDS_RELEASES.map(
      release =>
        `COUNTIF(${isOpen} AND released_by = '${release}') AS released_${release}`,
    ),
    `COUNTIF(${isMetric('batch_reads')} AND value > 1) AS batch_reads_many`,
    ...FRIENDS_METRICS.flatMap(metric => [
      `COUNTIF(${isMetric(metric)}) AS ${metric}_present`,
      `${quantile(metric, 50)} AS ${metric}_p50`,
      `${quantile(metric, 90)} AS ${metric}_p90`,
    ]),
  ];

  return `WITH events AS (
${events}
),
kept AS (
  SELECT * FROM events${allDevices ? '' : `\n  WHERE ${ROBOT_FILTER}`}
),
tagged AS (
  SELECT platform, event_type, event_name, value,
    IF(REGEXP_CONTAINS(app_display_version, r'${VERSION}'), app_display_version, 'other') AS app_version,
    ${oneOf('source', FRIENDS_SOURCES, 'other')} AS source,
    ${oneOf('open', FRIENDS_OPENS, 'other')} AS open_kind,
    ${oneOf('saved_list', FRIENDS_SAVED_LISTS, 'unknown')} AS saved_list,
    ${attribute('released_by')} AS released_by
  FROM kept
),
grouped AS (
  SELECT platform, app_version, source, open_kind, saved_list,
    ${columns.join(',\n    ')}
  FROM tagged
  GROUP BY platform, app_version, source, open_kind, saved_list
  HAVING opens > 0
)
SELECT TO_JSON_STRING(STRUCT(
  COUNTIF(opens < ${MIN_OPENS}) AS suppressedGroups,
  ARRAY_AGG(IF(opens >= ${MIN_OPENS}, grouped, NULL) IGNORE NULLS) AS \`groups\`
)) AS report
FROM grouped`;
}

/**
 * One aggregated row as a group of the friends JSON contract. Every open sends
 * `batch_reads`, so a group without it means the export no longer looks the way
 * the query assumes, and that throws instead of reporting every metric missing.
 */
function toFriendsGroup(row) {
  if (!Number(row.batch_reads_present)) {
    throw new Error(
      'Unexpected export shape: friends_open traces have no matching batch_reads metric rows.',
    );
  }
  const known = (value, allowed) => (allowed.includes(value) ? value : 'other');
  return {
    platform: row.platform,
    appVersion: new RegExp(VERSION).test(row.app_version)
      ? row.app_version
      : 'other',
    source: known(row.source, FRIENDS_SOURCES),
    open: known(row.open_kind, FRIENDS_OPENS),
    savedList: FRIENDS_SAVED_LISTS.includes(row.saved_list)
      ? row.saved_list
      : null,
    opens: Number(row.opens),
    releasedBy: Object.fromEntries(
      FRIENDS_RELEASES.map(release => [
        release,
        Number(row[`released_${release}`]),
      ]),
    ),
    // Opens that read the batch endpoint more than once.
    batchReadsMany: Number(row.batch_reads_many),
    metrics: Object.fromEntries(
      FRIENDS_METRICS.map(metric => [
        metric,
        {
          p50: numberOrNull(row[`${metric}_p50`]),
          p90: numberOrNull(row[`${metric}_p90`]),
          n: Number(row[`${metric}_present`]),
        },
      ]),
    ),
  };
}

/** By platform, newest version first, then source, open, saved list. */
function sortFriendsGroups(groups) {
  const rank = (list, value) => {
    const at = list.indexOf(value);
    return at < 0 ? list.length : at;
  };
  return [...groups].sort(
    (a, b) =>
      a.platform.localeCompare(b.platform) ||
      b.appVersion.localeCompare(a.appVersion, 'en', {numeric: true}) ||
      rank(FRIENDS_SOURCES, a.source) - rank(FRIENDS_SOURCES, b.source) ||
      rank(FRIENDS_OPENS, a.open) - rank(FRIENDS_OPENS, b.open) ||
      rank(FRIENDS_SAVED_LISTS, a.savedList) -
        rank(FRIENDS_SAVED_LISTS, b.savedList) ||
      b.opens - a.opens,
  );
}

/** The friends `--json` document. `result` is null when there is no export. */
function toFriendsReport(window, result, {allDevices = false} = {}) {
  return {
    window,
    exportFound: result !== null,
    allDevices,
    minOpens: MIN_OPENS,
    suppressedGroups: Number(result?.suppressedGroups ?? 0),
    groups: sortFriendsGroups((result?.groups ?? []).map(toFriendsGroup)),
  };
}

function formatFriendsReport({
  window,
  exportFound,
  allDevices,
  suppressedGroups,
  groups,
}) {
  const day = iso => iso.slice(0, 10);
  const lines = [
    `Friends tab opens, last ${window.days} days (${day(window.from)} to ${day(window.to)})${allDevices ? ', all devices' : ''}`,
  ];
  if (!exportFound) {
    lines.push('No data yet: there is no Performance export to query.');
    return lines.join('\n');
  }
  if (suppressedGroups) {
    lines.push(
      `${suppressedGroups} groups under ${MIN_OPENS} opens are not shown.`,
    );
  }
  if (!groups.length) {
    lines.push(`No group has ${MIN_OPENS} opens in this window.`);
  }
  const row = cells =>
    `    ${cells[0].padEnd(20)}${cells
      .slice(1)
      .map(cell => cell.padStart(9))
      .join('')}`;
  const text = value => String(value ?? '-');
  const saved = {yes: 'saved list', none: 'no saved list', null: 'unknown'};
  let heading;
  for (const group of groups) {
    const next = `${group.platform} ${group.appVersion}`;
    if (next !== heading) {
      heading = next;
      lines.push('', heading);
    }
    const released = FRIENDS_RELEASES.map(
      r => `${r} ${group.releasedBy[r]}`,
    ).join(', ');
    lines.push(
      `  ${group.source}, ${group.open}, ${saved[group.savedList]}: ${group.opens} opens, ${group.batchReadsMany} with more than one read (${released})`,
      row(['ms', 'p50', 'p90', 'opens']),
      ...Object.entries(group.metrics).map(([name, metric]) =>
        row([name, text(metric.p50), text(metric.p90), text(metric.n)]),
      ),
    );
  }
  return lines.join('\n');
}

// ---- API --------------------------------------------------------------------
/**
 * A BigQuery request: GET without a body, POST with one. Every failure names
 * the URL, and an HTTP failure carries its `status`.
 */
function client(token, send = fetch) {
  return async (url, body) => {
    const method = body ? 'POST' : 'GET';
    const fail = reason => new Error(`${method} ${url}\n${reason}`);
    let res;
    let text;
    try {
      res = await send(url, {
        method,
        headers: {
          authorization: `Bearer ${token}`,
          ...(body && {'content-type': 'application/json'}),
        },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      text = await res.text();
    } catch (error) {
      const {cause} = error;
      throw fail(
        `Request failed: ${cleanText(cause?.message || cause?.code || error.message)}`,
      );
    }
    if (!res.ok) {
      const hint = [401, 403].includes(res.status) ? `\n${AUTH_HINT}` : '';
      const error = fail(`HTTP ${res.status}: ${cleanText(text, 1000)}${hint}`);
      error.status = res.status;
      throw error;
    }
    try {
      return JSON.parse(text);
    } catch {
      throw fail(
        `HTTP ${res.status}: the body is not JSON: ${cleanText(text, 200)}`,
      );
    }
  };
}

/**
 * The export's table for each app, as `[{platform, table}]`. Empty when the
 * dataset or the tables do not exist yet. A table is named after the app id
 * with its punctuation as underscores, then the platform.
 */
async function findTables(request, apps, warn = console.error) {
  let body;
  try {
    body = await request(`${BASE}/datasets/${DATASET}/tables?maxResults=1000`);
  } catch (error) {
    if (error.status === 404) {
      return [];
    }
    throw error;
  }
  const names = (body.tables ?? [])
    .map(t => t.tableReference?.tableId)
    .filter(name => /^\w+$/.test(name ?? ''));
  const key = name => name.replace(/\W/g, '_').toLowerCase();
  const tables = apps.flatMap(({platform, id}) => {
    const table = names.find(n => key(n) === key(`${id}_${platform}`));
    return table ? [{platform, table}] : [];
  });
  if (!tables.length && names.length) {
    // Not an error, but a wrong naming assumption must not pass unnoticed.
    warn(
      `${DATASET} has tables, but none for the production apps: ${cleanText(names.join(', '))}`,
    );
  }
  return tables;
}

/**
 * Runs the query over `tables` and returns its parsed JSON result. `build` makes
 * the SQL from the tables; it is the boot query unless given another.
 */
async function runQuery(request, tables, {from, to}, build = buildQuery) {
  const timestamp = (name, value) => ({
    name,
    parameterType: {type: 'TIMESTAMP'},
    parameterValue: {value},
  });
  let body = await request(`${BASE}/queries`, {
    query: build(tables),
    useLegacySql: false,
    parameterMode: 'NAMED',
    queryParameters: [timestamp('from', from), timestamp('to', to)],
    maximumBytesBilled: MAX_BYTES_BILLED,
    timeoutMs: QUERY_WAIT_MS,
  });
  for (let poll = 0; !body.jobComplete && poll < MAX_POLLS; poll += 1) {
    const {jobId, location} = body.jobReference;
    const url = new URL(`${BASE}/queries/${jobId}`);
    url.searchParams.set('location', location);
    url.searchParams.set('timeoutMs', String(QUERY_WAIT_MS));
    body = await request(url.toString());
  }
  if (!body.jobComplete) {
    throw new Error('The BigQuery query did not finish in time.');
  }
  const report = body.rows?.[0]?.f?.[0]?.v;
  if (!report) {
    throw new Error('Unexpected BigQuery response: no result row.');
  }
  return JSON.parse(report);
}

// ---- auth -------------------------------------------------------------------
/** The token of the `gcloud` login, or null without a usable one. */
function gcloudToken() {
  try {
    return (
      execFileSync('gcloud', ['auth', 'print-access-token'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        timeout: TIMEOUT_MS,
      }).trim() || null
    );
  } catch {
    return null;
  }
}

/**
 * An access token from the environment, or from the local `gcloud` or
 * `firebase` login. Those logins can write to the project, so they are never a
 * fallback for a job: a defined but unusable variable, or a missing one under
 * `CI`, is an error.
 */
async function accessToken(env = process.env) {
  if (env.PERFORMANCE_ACCESS_TOKEN !== undefined) {
    const token = env.PERFORMANCE_ACCESS_TOKEN.trim();
    if (!token) {
      throw new Error('PERFORMANCE_ACCESS_TOKEN is set but empty.');
    }
    // fetch quotes a bad header value in its error, which would print the token.
    if (!/^[!-~]+$/.test(token)) {
      throw new Error(
        'PERFORMANCE_ACCESS_TOKEN has characters a token cannot have.',
      );
    }
    return token;
  }
  if (env.CI !== undefined) {
    throw new Error(
      'CI is set, so set PERFORMANCE_ACCESS_TOKEN. The local logins are not used in unattended jobs.',
    );
  }
  // An empty environment makes the Crashlytics reader use the CLI login only.
  return gcloudToken() ?? firebaseAccessToken({});
}

// ---- commands ---------------------------------------------------------------
function productionApps() {
  const read = (...parts) => fs.readFileSync(path.join(ROOT, ...parts), 'utf8');
  const ios = read('ios', 'config', 'GoogleService-Info.prod.plist').match(
    /<key>BUNDLE_ID<\/key>\s*<string>([^<]+)<\/string>/,
  )?.[1];
  const android = JSON.parse(
    read('android', 'app', 'src', 'production', 'google-services.json'),
  ).client?.[0]?.client_info?.android_client_info?.package_name;
  if (!ios || !android) {
    throw new Error(
      'Could not read the production app ids from the Firebase config files',
    );
  }
  return [
    {platform: 'ios', id: ios},
    {platform: 'android', id: android},
  ];
}

async function bootCommand({days, json}) {
  const now = Date.now();
  const window = {
    days,
    from: new Date(now - days * DAY_MS).toISOString(),
    to: new Date(now).toISOString(),
  };
  const request = client(await accessToken());
  const tables = await findTables(request, productionApps());
  const result = tables.length ? await runQuery(request, tables, window) : null;
  const report = toReport(window, result);
  L(json ? JSON.stringify(report, null, 2) : formatReport(report));
}

async function friendsCommand({days, json, allDevices}) {
  const now = Date.now();
  const window = {
    days,
    from: new Date(now - days * DAY_MS).toISOString(),
    to: new Date(now).toISOString(),
  };
  const request = client(await accessToken());
  const tables = await findTables(request, productionApps());
  const result = tables.length
    ? await runQuery(request, tables, window, rows =>
        buildFriendsQuery(rows, {allDevices}),
      )
    : null;
  const report = toFriendsReport(window, result, {allDevices});
  L(json ? JSON.stringify(report, null, 2) : formatFriendsReport(report));
}

// ---- main -------------------------------------------------------------------
function usage() {
  L(
    fs
      .readFileSync(SCRIPT, 'utf8')
      .split('*/')[0]
      .split('\n')
      .filter(l => l.startsWith(' *'))
      .map(l => l.slice(3))
      .join('\n'),
  );
}

function parseArgs(argv) {
  const opts = {
    command: null,
    days: 7,
    json: false,
    allDevices: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') {
      opts.json = true;
    } else if (arg === '--all-devices') {
      opts.allDevices = true;
    } else if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg === '--days') {
      i += 1;
      opts.days = Number(argv[i]);
      if (
        !Number.isInteger(opts.days) ||
        opts.days < 1 ||
        opts.days > MAX_DAYS
      ) {
        throw new Error(`--days takes a whole number from 1 to ${MAX_DAYS}`);
      }
    } else if (!arg.startsWith('-') && !opts.command) {
      opts.command = arg;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help || !opts.command) {
    usage();
    return;
  }
  if (opts.command === 'friends') {
    await friendsCommand(opts);
    return;
  }
  if (opts.command !== 'boot') {
    throw new Error(`Unknown command: ${opts.command}`);
  }
  if (opts.allDevices) {
    throw new Error('--all-devices only applies to the friends command');
  }
  await bootCommand(opts);
}

export {
  parseArgs,
  buildQuery,
  buildFriendsQuery,
  toReport,
  toFriendsReport,
  formatReport,
  formatFriendsReport,
  findTables,
  runQuery,
  client,
  accessToken,
};

if (process.argv[1] && fs.realpathSync(process.argv[1]) === SCRIPT) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
