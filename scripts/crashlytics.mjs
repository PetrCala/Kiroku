#!/usr/bin/env node
/**
 * Kiroku Crashlytics reader (zero-dependency, read-only).
 *
 * Lists the production iOS and Android apps' crashes, non-fatals and ANRs from
 * the Crashlytics REST API (v1alpha), and says whether a build may keep rolling
 * out. Its Crashlytics calls are all GET requests, and it never prints a token.
 *
 * Requires Node 18+ (global fetch), plus gpg when a service account key is only
 * present encrypted. No npm dependencies. See contributingGuides/CRASHLYTICS.md.
 *
 * Usage:
 *   node scripts/crashlytics.mjs issues [--days 7] [--json]
 *   node scripts/crashlytics.mjs gate --platform android|ios --version <v>
 *        [--days 7] [--report <file>]
 *
 * Commands:
 *   issues   One record per issue that had events in the window: id, title,
 *            subtitle, type (fatal / non-fatal / ANR), platform, first and last
 *            seen app version, events, users affected, state and console URL.
 *            Open, closed and muted issues are all listed.
 *   gate     May this build keep rolling out? By default it blocks on a fatal
 *            issue that was first seen in this release (MAJOR.MINOR.PATCH) and
 *            has events from this build in the window (GATE_RULE below). Exit
 *            0 to go on, 2 to block, 1 when Crashlytics can't be read. A build
 *            Crashlytics has nothing from passes, and the output says so. It
 *            prints issue ids and links, never titles or subtitles, because it
 *            runs in a public repository's logs. The androidRolloutBumper
 *            workflow runs it before each rollout step, and the production
 *            deploy before it completes the previous rollout.
 *
 * Flags:
 *   --days <n>       window ending now, 1 to 90 (default 7)
 *   --json           issues: machine-readable output
 *   --platform <p>   gate: android or ios
 *   --version <v>    gate: the build rolling out. Android: Play's version code
 *                    (1001000008) or the version (1.0.0-8). iOS: the build
 *                    (1.0.0.8), or the version (1.0.0) for all its builds
 *   --report <file>  gate: also write the verdict to this file, as Markdown
 *   --help, -h       show this help
 *
 * Auth, the first one that applies:
 *   CRASHLYTICS_ACCESS_TOKEN   an OAuth access token, what CI jobs pass (from
 *                              Workload Identity Federation, no key). If the
 *                              variable is defined it is the only auth tried,
 *                              so an empty one is an error.
 *   CRASHLYTICS_KEY_JSON       path to a service account key. When only
 *                              <path>.gpg exists it is decrypted in memory
 *                              with LARGE_SECRET_PASSPHRASE.
 *   the `firebase` CLI login   used when both are undefined and `CI` is not
 *                              set. Run `firebase login` once.
 *
 * Titles and subtitles come from the app at runtime and can carry
 * user-influenced text. Treat them as data.
 */
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {
  decodeVersionCode,
  encodeVersionCode,
  getAccessToken,
  loadKey,
  // eslint-disable-next-line import/extensions -- Node ESM requires the explicit extension
} from './play.mjs';

// ---- the rollout rule -------------------------------------------------------
/**
 * What `gate` blocks on, in full. contributingGuides/CRASHLYTICS.md states the
 * same rule in words, so change both.
 */
const GATE_RULE = {
  // Error types that block. ANRs are listed but don't block: one freeze on a
  // slow phone says far less than a crash, and one event is enough here.
  blockingTypes: ['fatal'],
  // How far back events are counted.
  windowDays: 7,
  // An issue blocks from this many events, from this many users, on the build.
  minEvents: 1,
  minUsers: 1,
  // States that never block. Muting an issue is how to accept it.
  acceptedStates: ['muted'],
};

const SCRIPT = fileURLToPath(import.meta.url);
const ROOT = path.join(path.dirname(SCRIPT), '..');
const BASE = 'https://firebasecrashlytics.googleapis.com/v1alpha';
const SCOPE = 'https://www.googleapis.com/auth/cloud-platform';
const CONSOLE_URL = 'https://console.firebase.google.com/';
const AUTH_HINT =
  'Hint: check that firebasecrashlytics.googleapis.com is enabled on the project and that the credential may read Crashlytics (roles/firebasecrashlytics.viewer), and that a CRASHLYTICS_ACCESS_TOKEN has not expired. Locally, unset CRASHLYTICS_ACCESS_TOKEN and CRASHLYTICS_KEY_JSON to use the `firebase` CLI login.';
const PLATFORMS = ['android', 'ios'];
const PAGE_SIZE = 100;
const MAX_PAGES = 50;
const TIMEOUT_MS = 30000;
const MAX_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;
const TYPES = {FATAL: 'fatal', NON_FATAL: 'non-fatal', ANR: 'ANR'};
const STATES = ['OPEN', 'CLOSED', 'MUTED'];
const L = (s = '') => console.log(s);

// ---- normalizer -------------------------------------------------------------
/**
 * Flattens untrusted text to one bounded line: no control or formatting
 * characters, so it cannot move the cursor or forge output lines.
 */
function cleanText(value, max = 300) {
  const text = String(value ?? '')
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > max ? `${text.slice(0, max - 3)}...` : text;
}

/** The link if it points into the Firebase console, otherwise null. */
function consoleLink(uri) {
  return typeof uri === 'string' &&
    uri.startsWith(CONSOLE_URL) &&
    !/[\s\p{Cc}\p{Cf}]/u.test(uri)
    ? uri
    : null;
}

/**
 * Turns the groups of a `topIssues` report into flat records. The API omits
 * zero-valued counts, but a group without an issue or metrics means the
 * response shape changed, so that throws instead of reporting zeros.
 */
function normalizeIssues(groups, platform) {
  return (groups ?? []).map(group => {
    const {issue} = group;
    const metrics = group.metrics?.[0];
    if (!issue?.id || !metrics) {
      throw new Error(
        'Unexpected topIssues response: a group has no issue id or metrics. The v1alpha API may have changed.',
      );
    }
    return {
      issueId: cleanText(issue.id, 100),
      title: cleanText(issue.title),
      subtitle: cleanText(issue.subtitle, 500),
      type: TYPES[issue.errorType] ?? 'unknown',
      platform,
      firstSeenVersion: cleanText(issue.firstSeenVersion, 100) || null,
      lastSeenVersion: cleanText(issue.lastSeenVersion, 100) || null,
      eventCount: Number(metrics.eventsCount ?? 0),
      usersAffected: Number(metrics.impactedUsersCount ?? 0),
      state: STATES.includes(issue.state)
        ? issue.state.toLowerCase()
        : 'unknown',
      consoleUrl: consoleLink(issue.uri),
    };
  });
}

/** Most users affected first, then most events. */
function sortIssues(issues) {
  return [...issues].sort(
    (a, b) =>
      b.usersAffected - a.usersAffected ||
      b.eventCount - a.eventCount ||
      a.issueId.localeCompare(b.issueId),
  );
}

function formatIssues({window, apps, issues}) {
  const day = iso => iso.slice(0, 10);
  const counts = apps.map(a => `${a.platform}: ${a.issueCount}`).join(', ');
  const lines = [
    `Crashlytics issues, last ${window.days} days (${day(window.startTime)} to ${day(window.endTime)})`,
    counts,
  ];
  for (const i of issues) {
    lines.push(
      '',
      `${i.type}  ${i.platform}  users ${i.usersAffected}  events ${i.eventCount}  ${i.state}  versions ${i.firstSeenVersion ?? '?'} to ${i.lastSeenVersion ?? '?'}`,
      `  ${i.title}`,
    );
    if (i.subtitle) {
      lines.push(`  ${i.subtitle}`);
    }
    lines.push(`  ${i.consoleUrl ?? i.issueId}`);
  }
  return lines.join('\n');
}

// ---- API --------------------------------------------------------------------
/**
 * Reads every page of one of an app's reports. `get` takes a URL and resolves
 * to the parsed JSON body; `filters` are more [name, value] query parameters.
 */
async function fetchReport(
  get,
  appId,
  report,
  {startTime, endTime},
  filters = [],
) {
  const projectNumber = appId.split(':')[1];
  const url = new URL(
    `${BASE}/projects/${projectNumber}/apps/${appId}/reports/${report}`,
  );
  url.searchParams.set('filter.interval.startTime', startTime);
  url.searchParams.set('filter.interval.endTime', endTime);
  for (const [name, value] of filters) {
    url.searchParams.append(name, value);
  }
  url.searchParams.set('pageSize', String(PAGE_SIZE));

  const groups = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const body = await get(url.toString());
    groups.push(...(body.groups ?? []));
    if (!body.nextPageToken) {
      return groups;
    }
    url.searchParams.set('pageToken', body.nextPageToken);
  }
  throw new Error(
    `${report} for ${appId} did not end after ${MAX_PAGES} pages`,
  );
}

/** The `topIssues` report, by default for every version. */
function fetchIssueGroups(get, appId, window, filters = []) {
  // States are named, so a closed or muted issue that still fires is never
  // dropped.
  const states = STATES.map(state => ['filter.issue.states', state]);
  return fetchReport(get, appId, 'topIssues', window, [...states, ...filters]);
}

/** A `get` for `fetchIssueGroups`. Every failure names the URL. */
function client(token, send = fetch) {
  return async url => {
    const fail = reason => new Error(`GET ${url}\n${reason}`);
    let res;
    let text;
    try {
      res = await send(url, {
        headers: {authorization: `Bearer ${token}`},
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
      throw fail(`HTTP ${res.status}: ${cleanText(text, 1000)}${hint}`);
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

// ---- auth -------------------------------------------------------------------
/** The install directory of the `firebase` CLI found on PATH. */
function firebaseToolsDir() {
  for (const dir of (process.env.PATH ?? '').split(path.delimiter)) {
    const bin = path.join(dir, 'firebase');
    if (!dir || !fs.existsSync(bin)) {
      continue;
    }
    let current = path.dirname(fs.realpathSync(bin));
    while (current !== path.dirname(current)) {
      const manifest = path.join(current, 'package.json');
      if (
        fs.existsSync(manifest) &&
        JSON.parse(fs.readFileSync(manifest, 'utf8')).name === 'firebase-tools'
      ) {
        return current;
      }
      current = path.dirname(current);
    }
  }
  return null;
}

/**
 * An access token from the environment, from a service account key, or from the
 * Firebase CLI's own login code, which is what its Crashlytics MCP tools run
 * on. That code may save the refreshed token back to the CLI's config, as any
 * `firebase` command does.
 *
 * The CLI login can write to the project, so it is never a fallback for a job:
 * a defined but unusable variable, or none at all under `CI`, is an error.
 */
async function accessToken(env = process.env) {
  if (env.CRASHLYTICS_ACCESS_TOKEN !== undefined) {
    const token = env.CRASHLYTICS_ACCESS_TOKEN.trim();
    if (!token) {
      throw new Error('CRASHLYTICS_ACCESS_TOKEN is set but empty.');
    }
    // fetch quotes a bad header value in its error, which would print the token.
    if (!/^[!-~]+$/.test(token)) {
      throw new Error(
        'CRASHLYTICS_ACCESS_TOKEN has characters a token cannot have.',
      );
    }
    return token;
  }
  if (env.CRASHLYTICS_KEY_JSON !== undefined) {
    if (!env.CRASHLYTICS_KEY_JSON.trim()) {
      throw new Error('CRASHLYTICS_KEY_JSON is set but empty.');
    }
    return getAccessToken(await loadKey(env.CRASHLYTICS_KEY_JSON), SCOPE);
  }
  if (env.CI !== undefined) {
    throw new Error(
      'CI is set, so set CRASHLYTICS_KEY_JSON or CRASHLYTICS_ACCESS_TOKEN. The `firebase` CLI login is not used in unattended jobs.',
    );
  }
  const dir = firebaseToolsDir();
  if (!dir) {
    throw new Error(
      'No auth: install the firebase CLI with npm or Homebrew and run `firebase login`, or set CRASHLYTICS_ACCESS_TOKEN.',
    );
  }
  const require = createRequire(path.join(dir, 'package.json'));
  const auth = require(path.join(dir, 'lib', 'auth.js'));
  const account = auth.getProjectDefaultAccount(ROOT);
  if (!account?.tokens?.refresh_token) {
    throw new Error('The firebase CLI is not logged in. Run `firebase login`.');
  }
  const token = await auth.getAccessToken(account.tokens.refresh_token, []);
  return token.access_token;
}

// ---- rollout gate -----------------------------------------------------------
/** The release a version is in: 1.0.3-17, 1.0.3.17 and 1.0.3 are all 1.0.3. */
function releaseOf(version) {
  return (
    /^(\d+\.\d+\.\d+)(?:[-.]\d+)?$/.exec(String(version ?? ''))?.[1] ?? null
  );
}

/**
 * Every way to write the build asked about. Play's version code 1001000317 and
 * the version 1.0.3-17 are the same Android build, so either one is matched
 * against both of Crashlytics' fields.
 */
function versionAliases(platform, version) {
  const forms =
    platform === 'android'
      ? [version, decodeVersionCode(version), encodeVersionCode(version)]
      : [version];
  return [...new Set(forms.filter(Boolean))];
}

/**
 * Finds a build among the versions of a `topVersions` report. `aliases` match a
 * build number (Android's version code, iOS's 1.0.3.17) or a version (1.0.3-17,
 * 1.0.3). Returns the builds that match, how many events they had, and every
 * version in the report.
 */
function matchBuilds(groups, aliases) {
  const known = (groups ?? []).map(group => ({
    // Sent back to the API as a filter, so kept exactly as it came.
    displayName: group.version?.displayName,
    displayVersion: group.version?.displayVersion,
    buildVersion: group.version?.buildVersion,
    eventCount: Number(group.metrics?.[0]?.eventsCount ?? 0),
  }));
  // Versions that can't be read would match nothing, and so pass the gate.
  if (
    known.some(v => !v.displayName) ||
    (known.length && !known.some(v => v.displayVersion && v.buildVersion))
  ) {
    throw new Error(
      'Unexpected topVersions response: a version has no name, or none has a version and a build. The v1alpha API may have changed.',
    );
  }
  const builds = known.filter(
    v => aliases.includes(v.buildVersion) || aliases.includes(v.displayVersion),
  );
  return {builds, known};
}

/**
 * The decision, with no I/O. `issues` are the ones with events on the build
 * inside the window, `release` is its MAJOR.MINOR.PATCH. The rollout may go on
 * when `blocking` is empty. Throws on an issue it can't place, so an answer it
 * can't read holds the rollout instead of passing it.
 */
function judgeRollout(issues, release, rule = GATE_RULE) {
  const verdict = {
    blocking: [],
    accepted: [],
    belowThreshold: [],
    olderRelease: [],
    newAnrs: [],
  };
  for (const issue of issues) {
    const canBlock = rule.blockingTypes.includes(issue.type);
    const firstRelease = releaseOf(issue.firstSeenVersion);
    if (
      (canBlock && !firstRelease) ||
      (issue.type === 'unknown' && firstRelease === release)
    ) {
      throw new Error(
        `Cannot judge issue ${issue.issueId}: type ${issue.type}, first seen in ${issue.firstSeenVersion ?? 'no version'}.`,
      );
    }
    if (!canBlock) {
      if (issue.type === 'ANR' && firstRelease === release) {
        verdict.newAnrs.push(issue);
      }
    } else if (firstRelease !== release) {
      verdict.olderRelease.push(issue);
    } else if (rule.acceptedStates.includes(issue.state)) {
      verdict.accepted.push(issue);
    } else if (
      // A listed issue happened at least once, whatever its counts say.
      Math.max(issue.eventCount, 1) < rule.minEvents ||
      Math.max(issue.usersAffected, 1) < rule.minUsers
    ) {
      verdict.belowThreshold.push(issue);
    } else {
      verdict.blocking.push(issue);
    }
  }
  return verdict;
}

/** Reads what Crashlytics has on a build and judges it. */
async function checkRollout(
  get,
  {platform, appId, version, window},
  rule = GATE_RULE,
) {
  const {builds, known} = matchBuilds(
    await fetchReport(get, appId, 'topVersions', window),
    versionAliases(platform, version),
  );
  const asked = {platform, version, window, rule, builds, known};
  if (!builds.length) {
    return {...asked, release: null, ...judgeRollout([], null, rule)};
  }
  const release = releaseOf(builds[0].displayVersion);
  if (!release) {
    throw new Error(
      `Crashlytics calls ${cleanText(version, 100)} "${cleanText(builds[0].displayVersion, 100)}", which is not a version this script can read.`,
    );
  }
  const groups = await fetchIssueGroups(
    get,
    appId,
    window,
    builds.map(b => ['filter.version.displayNames', b.displayName]),
  );
  // Events but no issues means the version filter no longer works.
  if (!groups.length && builds.some(b => b.eventCount > 0)) {
    throw new Error(
      `Crashlytics counts events for ${cleanText(version, 100)} but lists no issue for it.`,
    );
  }
  const issues = normalizeIssues(groups, platform);
  return {...asked, release, ...judgeRollout(issues, release, rule)};
}

/**
 * The verdict as Markdown. It goes into public logs and a public issue, so it
 * names issues by id and link and never quotes their titles or subtitles.
 */
function formatGate(result) {
  const {platform, version, window, rule, builds, known, release} = result;
  const code = text => `\`${cleanText(text, 100).replace(/`/g, '')}\``;
  const blocked = result.blocking.length > 0;
  let state = blocked ? 'BLOCK' : 'PASS';
  if (!builds.length) {
    state = 'PASS (no data)';
  }
  const asked = builds.length
    ? builds.map(b => code(b.displayName)).join(', ')
    : code(version);
  const lines = [
    `**Rollout gate: ${state}**, ${platform} ${asked}, last ${window.days} days`,
    '',
  ];
  if (!builds.length) {
    const seen = known.slice(0, 10).map(v => code(v.displayName));
    lines.push(
      `Crashlytics has nothing from ${code(version)}: either this build has no events yet, or its version does not match. Nothing to judge, so the rollout may go on.`,
      '',
      `Versions it does report: ${seen.join(', ') || 'none at all'}`,
    );
    return lines.join('\n');
  }
  lines.push(
    `Rule: block on a ${rule.blockingTypes.join(' or ')} issue first seen in ${release} with at least ${rule.minEvents} event(s) from ${rule.minUsers} user(s) on this build. Issues marked ${rule.acceptedStates.join(' or ')} don't count.`,
  );
  const row = i => {
    const id = /^[\w-]+$/.test(i.issueId) ? i.issueId : '(unreadable id)';
    const name = i.consoleUrl ? `[${id}](<${i.consoleUrl}>)` : id;
    return `- ${i.type} ${name}: first seen ${code(i.firstSeenVersion ?? '?')}, events ${i.eventCount}, users ${i.usersAffected}, ${i.state}`;
  };
  if (blocked) {
    lines.push('', ...sortIssues(result.blocking).map(row));
  }
  lines.push(
    '',
    `Not blocking: ${result.accepted.length} accepted, ${result.belowThreshold.length} under the threshold, ${result.olderRelease.length} from an earlier release.`,
  );
  if (result.newAnrs.length) {
    lines.push(
      '',
      `New ANRs in ${release}, which don't block:`,
      '',
      ...sortIssues(result.newAnrs).map(row),
    );
  }
  return lines.join('\n');
}

// ---- commands ---------------------------------------------------------------
function windowOf(days, now = Date.now()) {
  return {
    days,
    startTime: new Date(now - days * DAY_MS).toISOString(),
    endTime: new Date(now).toISOString(),
  };
}

function productionApps() {
  const plist = fs.readFileSync(
    path.join(ROOT, 'ios', 'config', 'GoogleService-Info.prod.plist'),
    'utf8',
  );
  const ios = plist.match(
    /<key>GOOGLE_APP_ID<\/key>\s*<string>([^<]+)<\/string>/,
  )?.[1];
  const services = JSON.parse(
    fs.readFileSync(
      path.join(
        ROOT,
        'android',
        'app',
        'src',
        'production',
        'google-services.json',
      ),
      'utf8',
    ),
  );
  const android = services.client?.[0]?.client_info?.mobilesdk_app_id;
  if (!ios || !android) {
    throw new Error(
      'Could not read the production app ids from the Firebase config files',
    );
  }
  return [
    {platform: 'ios', appId: ios},
    {platform: 'android', appId: android},
  ];
}

async function issuesCommand({days, json}) {
  const window = windowOf(days ?? 7);
  const get = client(await accessToken());
  const results = await Promise.all(
    productionApps().map(async app => {
      const groups = await fetchIssueGroups(get, app.appId, window);
      return {app, issues: normalizeIssues(groups, app.platform)};
    }),
  );
  const report = {
    window,
    apps: results.map(r => ({...r.app, issueCount: r.issues.length})),
    issues: sortIssues(results.flatMap(r => r.issues)),
  };
  L(json ? JSON.stringify(report, null, 2) : formatIssues(report));
}

/** Resolves to the exit code: 0 to go on, 2 to block. Anything thrown is 1. */
async function gateCommand({platform, version, days, report, json}) {
  if (!PLATFORMS.includes(platform)) {
    throw new Error('gate needs --platform android or --platform ios');
  }
  if (!/^\d[\d.-]*$/.test(version ?? '')) {
    throw new Error(
      'gate needs --version, a version code or a version, e.g. 1001000008 or 1.0.0-8',
    );
  }
  if (json) {
    throw new Error('--json is for `issues`; gate writes Markdown');
  }
  const app = productionApps().find(a => a.platform === platform);
  const result = await checkRollout(client(await accessToken()), {
    ...app,
    version,
    window: windowOf(days ?? GATE_RULE.windowDays),
  });
  const text = formatGate(result);
  if (report) {
    fs.writeFileSync(report, `${text}\n`);
  }
  L(text);
  if (!result.builds.length && process.env.GITHUB_ACTIONS === 'true') {
    L(
      `::warning title=Rollout gate saw no data::Crashlytics has nothing from ${platform} ${version}.`,
    );
  }
  return result.blocking.length ? 2 : 0;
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
  const opts = {command: null, days: null, json: false, help: false};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') {
      opts.json = true;
    } else if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (['--platform', '--version', '--report'].includes(arg)) {
      i += 1;
      if (!argv[i] || argv[i].startsWith('--')) {
        throw new Error(`${arg} needs a value`);
      }
      opts[arg.slice(2)] = argv[i];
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
  if (opts.command === 'gate') {
    process.exitCode = await gateCommand(opts);
    return;
  }
  if (opts.command !== 'issues') {
    throw new Error(`Unknown command: ${opts.command}`);
  }
  await issuesCommand(opts);
}

export {
  cleanText,
  normalizeIssues,
  sortIssues,
  formatIssues,
  fetchIssueGroups,
  parseArgs,
  client,
  accessToken,
  GATE_RULE,
  releaseOf,
  versionAliases,
  matchBuilds,
  judgeRollout,
};

if (process.argv[1] && fs.realpathSync(process.argv[1]) === SCRIPT) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
