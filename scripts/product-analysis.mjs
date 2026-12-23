#!/usr/bin/env node
/**
 * Kiroku product analysis (zero-dependency, read-only).
 *
 * Pulls what an analysis needs from the database, the sign-in accounts and the
 * log, leaves out robots and test accounts, prints the standard cuts,
 * says what an experiment could detect, and reads one out. It can't write to
 * Kiroku: see scripts/product-analysis/request.mjs.
 *
 * Requires Node 18+ and `gcloud auth login`. No npm dependencies. How to use it
 * and how to read it: .claude/skills/product-analysis/SKILL.md.
 *
 * Usage:
 *   node scripts/product-analysis.mjs pull --rules <file> [--experiment-id <id>]... [--event-days <n>]
 *   node scripts/product-analysis.mjs summary
 *   node scripts/product-analysis.mjs power --metric <m> [--weeks 4] [--n <people>]
 *   node scripts/product-analysis.mjs power --n <people> --baseline <b> [--sd <s>] [--rho <r>]
 *   node scripts/product-analysis.mjs experiment <FLAG> [--entry <file>] [--plausible <points>]
 *   node scripts/product-analysis.mjs events [--days 28]
 *   node scripts/product-analysis.mjs clean [--dir <folder>]
 *
 * Commands:
 *   pull        Reads production and writes a reduced copy (hashed ids, dates,
 *               counts, flags) to a new private temporary folder. The other
 *               commands read the newest copy.
 *   summary     Activation, retention, activity, live or after the fact,
 *               logging delay, app versions. Groups under five print as <5.
 *   power       The smallest change each design could detect, and what to do
 *               instead when that is implausibly large.
 *   experiment  The readout of the experiment on a flag, in six parts.
 *   events      Counts, funnel and logging speed from product events.
 *   clean       Deletes the reduced copies.
 *
 * Flags:
 *   --env <e>            prod or dev (default prod)
 *   --json               machine-readable output, with the same groups hidden
 *   --dir <folder>       use this reduced copy instead of the newest one
 *   --rules <file>       pull: which accounts to leave out. The rules are private,
 *                        so they aren't in this repository: ask Petr for the
 *                        file. PRODUCT_ANALYSIS_RULES can hold the path instead
 *   --experiment-id <id> pull: also work out the groups for this id, for an
 *                        entry given by hand. Repeat it or separate with commas
 *   --event-days <n>     pull: how far back to read events, 0 to 180. Without it,
 *                        at least 90 days, further if the oldest experiment
 *                        started earlier, and 180 with --experiment-id
 *   --metric <m>         power: weeks_logged, sessions_per_week or still_logging
 *   --weeks <n>          power: length of the experiment, 1 to 26
 *   --n <people>         power: how many take part, both groups together
 *   --baseline <b>       power: today's level. A share from 0 to 1 without --sd
 *   --sd <s>             power: standard deviation between people
 *   --rho <r>            power: correlation of the same person's two periods
 *   --entry <file>       experiment: read the entry from a JSON file, not from
 *                        the config
 *   --plausible <points> experiment: the true effect to assume for the main
 *                        outcome, in percentage points
 *   --days <n>           events: 1 to 180
 *   --help, -h           show this help
 */
/* eslint-disable import/extensions -- Node's ESM loader needs the extension */
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {EXPERIMENT_ID, parseEntry} from './product-analysis/entry.mjs';
import {analyseEvents, formatEvents} from './product-analysis/events.mjs';
import {analyse, formatReport} from './product-analysis/experiment.mjs';
import {OUTCOMES} from './product-analysis/metrics.mjs';
import {
  analysePower,
  baselineByHand,
  formatPower,
  measureBaseline,
} from './product-analysis/power.mjs';
import {createReducer} from './product-analysis/reduce.mjs';
import {
  ENVIRONMENTS,
  createRequest,
  gcloudToken,
  readAccounts,
  readEvents,
  readNode,
} from './product-analysis/request.mjs';
import {
  assertOutsideGit,
  clean,
  load,
  save,
} from './product-analysis/store.mjs';
import {loadRules} from './product-analysis/rules.mjs';
import {analyseSummary, formatSummary} from './product-analysis/summary.mjs';
import {
  count,
  describePeople,
  formatPeople,
  toJson,
} from './product-analysis/cells.mjs';
/* eslint-enable import/extensions */

const SCRIPT = fileURLToPath(import.meta.url);
const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const STALE_MS = DAY_MS;
/** How far back events are read, and how long their log bucket keeps them. */
const EVENT_DAYS = 90;
const MOST_EVENT_DAYS = 180;
/** Cloud Logging's own bucket forgets sooner, whatever it is asked for. */
const DEFAULT_BUCKET_DAYS = 30;
const L = (s = '') => console.log(s);

// ---- arguments --------------------------------------------------------------
function number(name, {from, to, whole = false}) {
  return text => {
    const value = text?.trim() ? Number(text) : NaN;
    if (
      !(value >= from && value <= to) ||
      (whole && !Number.isInteger(value))
    ) {
      throw new Error(
        `${name} takes a ${whole ? 'whole ' : ''}number from ${from} to ${to}`,
      );
    }
    return value;
  };
}

function choice(name, allowed) {
  return text => {
    if (!allowed.includes(text)) {
      throw new Error(`${name} takes one of: ${allowed.join(', ')}`);
    }
    return text;
  };
}

function filled(name) {
  return value => {
    if (!value || value.startsWith('--')) {
      throw new Error(`${name} needs a value`);
    }
    return value;
  };
}

function experimentIds(value) {
  const ids = (value ?? '').split(',');
  if (!ids.every(id => EXPERIMENT_ID.test(id))) {
    throw new Error(
      '--experiment-id takes ids of lowercase letters, digits and underscores, starting with a letter',
    );
  }
  return ids;
}

const OPTIONS = {
  '--env': ['env', choice('--env', Object.keys(ENVIRONMENTS))],
  '--dir': ['dir', filled('--dir')],
  '--rules': ['rules', filled('--rules')],
  '--experiment-id': ['experimentIds', experimentIds],
  '--event-days': [
    'eventDays',
    number('--event-days', {from: 0, to: MOST_EVENT_DAYS, whole: true}),
  ],
  '--metric': ['metric', choice('--metric', Object.keys(OUTCOMES))],
  '--weeks': ['weeks', number('--weeks', {from: 1, to: 26, whole: true})],
  '--n': ['n', number('--n', {from: 10, to: 1e7, whole: true})],
  '--baseline': ['baseline', number('--baseline', {from: 1e-6, to: 1e9})],
  '--sd': ['sd', number('--sd', {from: 1e-9, to: 1e9})],
  '--rho': ['rho', number('--rho', {from: -0.99, to: 0.99})],
  '--entry': ['entry', filled('--entry')],
  '--plausible': ['plausible', number('--plausible', {from: 0.1, to: 100})],
  '--days': ['days', number('--days', {from: 1, to: 180, whole: true})],
};
/** The flags each command takes, `--json` and `--help` aside. */
const COMMANDS = {
  pull: ['--env', '--rules', '--experiment-id', '--event-days'],
  summary: ['--env', '--dir'],
  power: [
    '--env',
    '--dir',
    '--metric',
    '--weeks',
    '--n',
    '--baseline',
    '--sd',
    '--rho',
  ],
  experiment: ['--env', '--dir', '--entry', '--plausible'],
  events: ['--env', '--dir', '--days'],
  clean: ['--dir'],
};

/** The command and its options. Anything it doesn't know is an error. */
function parseArgs(argv) {
  const opts = {command: null, env: 'prod', json: false, help: false};
  const given = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') {
      opts.json = true;
    } else if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (Object.hasOwn(OPTIONS, arg)) {
      const [key, read] = OPTIONS[arg];
      i += 1;
      const value = read(argv[i]);
      opts[key] = Array.isArray(value)
        ? [...(opts[key] ?? []), ...value]
        : value;
      given.push(arg);
    } else if (!arg.startsWith('-') && !opts.command) {
      opts.command = arg;
    } else if (
      !arg.startsWith('-') &&
      opts.command === 'experiment' &&
      !opts.flag
    ) {
      opts.flag = arg;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  if (opts.help || !opts.command) {
    return opts;
  }
  if (!Object.hasOwn(COMMANDS, opts.command)) {
    throw new Error(`Unknown command: ${opts.command}`);
  }
  const wrong = given.find(arg => !COMMANDS[opts.command].includes(arg));
  if (wrong) {
    throw new Error(`${wrong} does not apply to ${opts.command}`);
  }
  if (
    opts.command === 'experiment' &&
    !/^[A-Z][A-Z0-9_]*$/.test(opts.flag ?? '')
  ) {
    throw new Error('experiment needs the name of a flag, like SESSION_FEED');
  }
  if (opts.command === 'power') {
    const byHand = ['baseline', 'sd', 'rho'].some(k => opts[k] !== undefined);
    if (opts.metric ? byHand : !opts.baseline || !opts.n) {
      throw new Error(
        'power takes either --metric (from the pulled data) or --n and --baseline (by hand)',
      );
    }
    if (!opts.metric && opts.weeks) {
      throw new Error('--weeks goes with --metric');
    }
    if (!opts.metric && opts.sd === undefined && opts.baseline >= 1) {
      throw new Error('Without --sd, --baseline is a share between 0 and 1');
    }
  }
  return opts;
}

// ---- commands ---------------------------------------------------------------
/**
 * How far back to read events: at least the usual days, and further when the
 * oldest experiment started earlier, because a readout doesn't use events that
 * cover only a part of it.
 */
function daysOfEvents(experiments, ids, now) {
  if (ids.length) {
    // One given by hand: there's no telling here when it started.
    return MOST_EVENT_DAYS;
  }
  const starts = Object.values(experiments).map(({steps}) => steps[0].at);
  const days = Math.ceil((now - Math.min(now, ...starts)) / DAY_MS) + 1;
  return Math.min(MOST_EVENT_DAYS, Math.max(EVENT_DAYS, days));
}

/** Reads everything through `request` and returns the reduced copy. */
async function collect(request, {env, now, rules, ids = [], eventDays: asked}) {
  // First of all, because it refuses rules that can't be used.
  const reducer = createReducer({env, now, rules, experimentIds: ids});
  // One source at a time, each reduced before the next is read: the raw data
  // is only ever in memory, and never all of it.
  const experiments = reducer.addConfig(
    await readNode(request, env, 'config/experiments'),
    await readNode(request, env, 'config/feature_flags'),
  );
  const eventDays = asked ?? daysOfEvents(experiments, ids, now);
  reducer.addUsers(await readNode(request, env, 'users'));
  await readAccounts(request, env, page => reducer.addAccounts(page));
  reducer.addSessions(await readNode(request, env, 'user_drinking_sessions'));
  reducer.addStatus(await readNode(request, env, 'user_status'));
  reducer.addUpdateLog(await readNode(request, env, 'user_update_log'));
  if (eventDays > 0) {
    const since = now - eventDays * DAY_MS;
    const source = await readEvents(request, env, since, page =>
      reducer.addEvents(page),
    );
    reducer.setEventSource(
      source,
      source === 'default'
        ? Math.max(since, now - DEFAULT_BUCKET_DAYS * DAY_MS)
        : since,
    );
  }
  return reducer.finish();
}

async function pullCommand({
  env,
  rules: rulesFile,
  experimentIds: ids,
  eventDays,
  json,
}) {
  // Before anything is read: there has to be somewhere safe to put it, and it
  // has to be known whom to leave out.
  assertOutsideGit();
  const rules = loadRules(rulesFile);
  const request = createRequest({
    token: gcloudToken(),
    project: ENVIRONMENTS[env].project,
  });
  const data = await collect(request, {
    env,
    now: Date.now(),
    rules,
    ids,
    eventDays,
  });
  const dir = save(data);
  const skipped = Object.fromEntries(
    Object.entries(data.skipped).map(([why, n]) => [why, count(n)]),
  );
  const since =
    data.events.since === null
      ? null
      : new Date(data.events.since * MINUTE_MS).toISOString();
  if (json) {
    L(
      JSON.stringify(
        {
          dir,
          ...describePeople(data),
          experiments: Object.keys(data.experiments),
          malformedExperiments: data.malformed,
          experimentIds: data.ids,
          sessionsSkipped: skipped,
          eventLines: data.events.read,
          eventsSince: since,
        },
        null,
        2,
      ),
    );
    return;
  }
  const running = Object.entries(data.experiments).map(
    ([flag, {id, status}]) => `${flag} (${id}, ${status})`,
  );
  [
    ...formatPeople(describePeople(data)),
    `Experiments in the config: ${running.join(', ') || 'none'}`,
    ...(data.malformed.length
      ? [`Malformed, so they can't be read out: ${data.malformed.join(', ')}`]
      : []),
    `Sessions skipped: ${skipped.unreadable} that make no sense, ${skipped.oddSessionId} with an id that has no usable time`,
    since === null
      ? 'Product events: not read'
      : `Product events: ${data.events.read} lines since ${since.slice(0, 10)}`,
    '',
    `The reduced copy is in ${dir}`,
    'It holds hashed ids, dates and counts, readable by you only.',
    'Delete it when you are done: node scripts/product-analysis.mjs clean',
  ].forEach(line => L(line));
}

function open({env, dir}) {
  const {data, dir: from} = load({env, dir});
  if (Date.now() - data.readAt > STALE_MS) {
    console.error(
      `Note: ${from} was read over a day ago. Run \`pull\` for fresh data.`,
    );
  }
  return data;
}

function show(report, format, json) {
  L(json ? toJson(report) : format(report));
}

function experimentCommand(opts) {
  const data = open(opts);
  const {flag} = opts;
  let raw = data.experiments[flag];
  if (opts.entry) {
    raw = JSON.parse(fs.readFileSync(opts.entry, 'utf8'));
  } else if (!raw) {
    throw new Error(
      data.malformed.includes(flag)
        ? `The entry for ${flag} is malformed, so it can't be read out. The app may still follow it (docs/experiments.md 2.3).`
        : `No experiment on ${flag} in the config of ${opts.env}. Give the entry by hand with --entry.`,
    );
  }
  const {entry, problems} = parseEntry(raw);
  if (!entry) {
    throw new Error(`The entry can't be used: ${problems.join('; ')}.`);
  }
  const report = analyse({
    data,
    flag,
    entry,
    ...(opts.plausible !== undefined && {plausible: opts.plausible / 100}),
  });
  if (!opts.json) {
    L(formatReport(report));
    return;
  }
  // Inside, times are minutes since 1970. A reader of the JSON gets dates.
  const iso = minutes => new Date(minutes * MINUTE_MS).toISOString();
  const {start, end, periods, ...timeline} = report.timeline;
  show(
    {
      ...report,
      ...(report.events && {
        events: {
          ...report.events,
          since: report.events.since === null ? null : iso(report.events.since),
        },
      }),
      timeline: {
        ...timeline,
        ...(periods && {
          start: iso(start),
          end: iso(end),
          periods: periods.map(({from, weeks}) => ({from: iso(from), weeks})),
        }),
      },
    },
    null,
    true,
  );
}

function powerCommand(opts) {
  const input = opts.metric
    ? {
        ...measureBaseline(open(opts), opts.metric, opts.weeks ?? 4),
        ...(opts.n && {n: opts.n}),
      }
    : baselineByHand(opts);
  show(analysePower(input), formatPower, opts.json);
}

function cleanCommand({dir, json}) {
  const result = clean({dir});
  if (json) {
    L(JSON.stringify(result, null, 2));
    return;
  }
  result.deleted.forEach(folder => L(`Deleted ${folder}`));
  result.kept.forEach(folder =>
    L(`Deleted the data in ${folder}, but the folder holds other files`),
  );
  if (!result.deleted.length && !result.kept.length) {
    L('Nothing to delete.');
  }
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

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help || !opts.command) {
    usage();
    return;
  }
  const commands = {
    pull: () => pullCommand(opts),
    summary: () => show(analyseSummary(open(opts)), formatSummary, opts.json),
    power: () => powerCommand(opts),
    experiment: () => experimentCommand(opts),
    events: () =>
      show(analyseEvents(open(opts), opts.days ?? 28), formatEvents, opts.json),
    clean: () => cleanCommand(opts),
  };
  await commands[opts.command]();
}

export {collect, parseArgs};

if (process.argv[1] && fs.realpathSync(process.argv[1]) === SCRIPT) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
