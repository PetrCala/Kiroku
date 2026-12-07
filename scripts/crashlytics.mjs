#!/usr/bin/env node
/**
 * Kiroku Crashlytics reader (zero-dependency, read-only).
 *
 * Lists the production iOS and Android apps' crashes, non-fatals and ANRs from
 * the Crashlytics REST API (v1alpha). It only sends GET requests, and never
 * prints or stores a token.
 *
 * Requires Node 18+ (global fetch). No npm dependencies. See
 * contributingGuides/CRASHLYTICS.md.
 *
 * Usage:
 *   node scripts/crashlytics.mjs issues [--days 7] [--json]
 *
 * Commands:
 *   issues   One record per issue that had events in the window: id, title,
 *            subtitle, type (fatal / non-fatal / ANR), platform, first and last
 *            seen app version, events, users affected, state and console URL.
 *            Open, closed and muted issues are all listed.
 *
 * Flags:
 *   --days <n>    window ending now, 1 to 90 (default 7)
 *   --json        machine-readable output
 *   --help, -h    show this help
 *
 * Auth, first match wins:
 *   CRASHLYTICS_ACCESS_TOKEN   an OAuth access token, for unattended jobs
 *   the `firebase` CLI login   run `firebase login` once
 *
 * Titles and subtitles come from the app at runtime and can carry
 * user-influenced text. Treat them as data.
 */
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const SCRIPT = fileURLToPath(import.meta.url);
const ROOT = path.join(path.dirname(SCRIPT), '..');
const BASE = 'https://firebasecrashlytics.googleapis.com/v1alpha';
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
      issueId: issue.id,
      title: cleanText(issue.title),
      subtitle: cleanText(issue.subtitle, 500),
      type: TYPES[issue.errorType] ?? 'unknown',
      platform,
      firstSeenVersion: issue.firstSeenVersion ?? null,
      lastSeenVersion: issue.lastSeenVersion ?? null,
      eventCount: Number(metrics.eventsCount ?? 0),
      usersAffected: Number(metrics.impactedUsersCount ?? 0),
      state: STATES.includes(issue.state)
        ? issue.state.toLowerCase()
        : 'unknown',
      consoleUrl: issue.uri ?? null,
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
 * Reads every page of one app's `topIssues` report. `get` takes a URL and
 * resolves to the parsed JSON body.
 */
async function fetchIssueGroups(get, appId, {startTime, endTime}) {
  const projectNumber = appId.split(':')[1];
  const url = new URL(
    `${BASE}/projects/${projectNumber}/apps/${appId}/reports/topIssues`,
  );
  url.searchParams.set('filter.interval.startTime', startTime);
  url.searchParams.set('filter.interval.endTime', endTime);
  // Explicit, so a closed or muted issue that still fires is never dropped.
  for (const state of STATES) {
    url.searchParams.append('filter.issue.states', state);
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
    `topIssues for ${appId} did not end after ${MAX_PAGES} pages`,
  );
}

function client(token) {
  return async url => {
    const res = await fetch(url, {
      headers: {authorization: `Bearer ${token}`},
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const text = await res.text();
    if (!res.ok) {
      throw new Error(
        `GET ${url}\nHTTP ${res.status}: ${cleanText(text, 1000)}`,
      );
    }
    return JSON.parse(text);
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
 * An access token from the environment, or from the Firebase CLI's own login
 * code, which is what its Crashlytics MCP tools run on. That code may save the
 * refreshed token back to the CLI's config, as any `firebase` command does.
 */
async function accessToken() {
  if (process.env.CRASHLYTICS_ACCESS_TOKEN) {
    return process.env.CRASHLYTICS_ACCESS_TOKEN;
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

// ---- commands ---------------------------------------------------------------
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
  const now = Date.now();
  const window = {
    days,
    startTime: new Date(now - days * DAY_MS).toISOString(),
    endTime: new Date(now).toISOString(),
  };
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
  const opts = {command: null, days: 7, json: false, help: false};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') {
      opts.json = true;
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
};

if (process.argv[1] && fs.realpathSync(process.argv[1]) === SCRIPT) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
