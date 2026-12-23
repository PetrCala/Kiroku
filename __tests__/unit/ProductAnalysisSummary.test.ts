/**
 * @jest-environment node
 */

/**
 * Guards the arguments, the standard cuts, `power` and `events` of
 * `scripts/product-analysis.mjs`. Everybody here is made up.
 */

import {spawnSync} from 'child_process';
import {readFileSync} from 'fs';
import {join} from 'path';
import {pathToFileURL} from 'url';

const SCRIPT = join(__dirname, '..', '..', 'scripts', 'product-analysis.mjs');
const FOLDER = join(__dirname, '..', '..', 'scripts', 'product-analysis');

/** Runs `body` in a child process with the modules in scope. */
function run<T>(body: string, input: unknown = null): T {
  const load = (name: string, file: string) =>
    `import * as ${name} from ${JSON.stringify(pathToFileURL(file).href)};`;
  const code = `
    ${load('main', SCRIPT)}
    ${load('cells', join(FOLDER, 'cells.mjs'))}
    ${load('power', join(FOLDER, 'power.mjs'))}
    ${load('summary', join(FOLDER, 'summary.mjs'))}
    ${load('events', join(FOLDER, 'events.mjs'))}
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

describe('product analysis: arguments', () => {
  const parse = (argv: string[]) =>
    run<Record<string, unknown> & {error?: string}>(
      `let result;
       try { result = main.parseArgs(input); }
       catch (error) { result = {error: error.message}; }
       console.log(JSON.stringify(result));`,
      argv,
    );

  test('reads what each command takes', () => {
    expect(parse(['summary'])).toMatchObject({
      command: 'summary',
      env: 'prod',
      json: false,
    });
    expect(
      parse([
        'pull',
        '--env',
        'dev',
        '--experiment-id',
        'a,b',
        '--experiment-id',
        'c',
      ]),
    ).toMatchObject({env: 'dev', experimentIds: ['a', 'b', 'c']});
    expect(
      parse(['experiment', 'SESSION_FEED', '--json', '--plausible', '5']),
    ).toMatchObject({flag: 'SESSION_FEED', json: true, plausible: 5});
  });

  test.each([
    [['--nope'], 'Unknown argument: --nope'],
    [['summary', 'extra'], 'Unknown argument: extra'],
    [['delete'], 'Unknown command: delete'],
    [['summary', '--days', '7'], '--days does not apply to summary'],
    [['pull', '--dir', '/tmp'], '--dir does not apply to pull'],
    [['summary', '--env', 'staging'], '--env takes one of: prod, dev'],
    [['events', '--days', '1.5'], '--days takes a whole number'],
    [['events', '--days'], '--days takes a whole number'],
    [['pull', '--experiment-id', 'Feed'], '--experiment-id takes ids'],
    [['experiment'], 'experiment needs the name of a flag'],
    [['experiment', 'feed'], 'experiment needs the name of a flag'],
    [['power'], 'power takes either --metric'],
    [['power', '--baseline', '0.5'], 'power takes either --metric'],
    [['power', '--metric', 'weeks_logged', '--sd', '1'], 'either --metric'],
    [['power', '--metric', 'drinks'], '--metric takes one of'],
    [['power', '--n', '100', '--baseline', '3'], 'is a share between 0 and 1'],
  ])('refuses %j', (argv, message) => {
    expect(parse(argv).error).toContain(message);
  });
});

describe('product analysis: small groups', () => {
  test('an average in the JSON does not say how many are behind it', () => {
    const {json} = run<{json: string}>(
      `console.log(JSON.stringify({json: cells.toJson(input)}));`,
      // 184/37: with all of its digits, 37 is the only size that fits.
      {with: 184 / 37, p: 0.00012345678, people: 1234567, at: '2026-12-01'},
    );
    expect(JSON.parse(json)).toEqual({
      with: 4.973,
      p: 0.0001235,
      people: 1234567,
      at: '2026-12-01',
    });
  });

  const parts = (counts: number[]) =>
    run<Array<number | string>>(
      'console.log(JSON.stringify(cells.parts(input)));',
      counts,
    );

  test('hides one to four people, and shows zero', () => {
    expect(parts([0, 40, 5])).toEqual([0, 40, 5]);
  });

  test('a total does not give the hidden one away', () => {
    // 3 alone could be had by subtracting the others from the total.
    expect(parts([40, 3, 12])).toEqual([40, '<5', 'held back']);
    // Two hidden cells that add up to 2 can only be 1 and 1, and to 8 only 4
    // and 4.
    expect(parts([40, 1, 1, 9])).toEqual([40, '<5', '<5', 'held back']);
    expect(parts([40, 4, 4, 9])).toEqual([40, '<5', '<5', 'held back']);
    expect(parts([40, 2, 3, 9])).toEqual([40, '<5', '<5', 9]);
    // 1 and 5 add up to 6, and nothing else does.
    expect(parts([1, 5, 30])).toEqual(['<5', 'held back', 'held back']);
  });

  test('with nothing else to hide behind, it does not say which is small', () => {
    const outside = (counts: number[]) =>
      run<Array<number | string>>(
        `console.log(JSON.stringify(cells.parts(input, {spare: [0, 1]})));`,
        counts,
      );
    // The first two are shown whatever happens.
    expect(outside([20, 20, 3, 12, 0])).toEqual([20, 20, '<5', 'held back', 0]);
    expect(outside([20, 20, 3, 0, 0])).toEqual([
      20,
      20,
      '<5',
      'held back',
      'held back',
    ]);
    // One in all: then it doesn't say which of them it is either.
    expect(outside([20, 20, 0, 1, 0])).toEqual([
      20,
      20,
      'held back',
      'held back',
      'held back',
    ]);
  });

  test('a rate says neither who few did it nor who few did not', () => {
    expect(
      run<string[]>(
        'console.log(JSON.stringify(input.map(([k, n]) => cells.rate(k, n))));',
        [
          [30, 60],
          [2, 60],
          [58, 60],
          [60, 60],
          [0, 60],
          [2, 4],
          [0, 0],
        ],
      ),
    ).toEqual(['50%', '<5 people', 'all but <5', '100%', '0%', '<5', '-']);
  });
});

// ---- made-up people ---------------------------------------------------------
const DAY = 24 * 60;
const NOW = Date.UTC(2026, 11, 1, 12) / 60000;

type Person = {
  id: string;
  signup: number;
  seen?: number;
  buckets: Record<string, number>;
  sessions: Array<Record<string, unknown> & {at: number}>;
  deletes: number[];
  logFrom: number;
  events: Array<Record<string, unknown>>;
};
let made = 0;
/** Somebody who signed up `days` ago and logged that many minutes later. */
function person(
  days: number,
  after: number[],
  more: Partial<Person> = {},
  session: Record<string, unknown> = {kind: 'live', drinks: 2},
): Person {
  made += 1;
  const signup = NOW - days * DAY;
  return {
    id: `made-up-${made}`,
    signup,
    buckets: {},
    sessions: after.map(minutes => ({
      at: signup + minutes,
      night: Math.floor((signup + minutes) / DAY),
      drinks: 2,
      ...session,
    })),
    deletes: [],
    logFrom: 0,
    events: [],
    ...more,
  };
}
const times = <T>(n: number, make: (i: number) => T) =>
  Array.from({length: n}, (_, i) => make(i));

const dataOf = (people: Person[], events: Record<string, unknown> = {}) => ({
  env: 'prod',
  readAt: NOW * 60000,
  accounts: people.length,
  left: {
    accounts: 0,
    noSignIn: 0,
    admin: 0,
    test: 0,
    seeded: 0,
    oddId: 0,
    robot: 0,
    robotSecond: 0,
  },
  experiments: {},
  malformed: [],
  flags: {},
  ids: [],
  events: {
    source: 'default',
    since: NOW - 90 * DAY,
    read: 0,
    repeated: 0,
    unknown: 0,
    leftOut: 0,
    ...events,
  },
  people,
});

type Cut = {
  title: string;
  definition: string;
  rows: Array<Array<string | number>>;
  empty?: string;
};
function cut(people: Person[], title: string): Cut {
  const cuts = run<Cut[]>(
    'console.log(JSON.stringify(summary.analyseSummary(input).cuts));',
    dataOf(people),
  );
  const found = cuts.find(item => item.title === title);
  if (!found) {
    throw new Error(`No cut named ${title}`);
  }
  return found;
}

describe('product analysis: summary', () => {
  test('who is left out is not what remains of the accounts', () => {
    const people = (kept: number, left: Record<string, number>) => {
      const data = dataOf(times(kept, () => person(50, [0])));
      const out = {...data.left, ...left};
      return run<{
        who: {
          people: number | string;
          signInAccounts: number | string;
          leftOut: Record<string, number | string>;
        };
        text: string;
      }>(
        `const who = cells.describePeople(input);
         console.log(JSON.stringify({who, text: cells.formatPeople(who).join(' ')}));`,
        {...data, accounts: kept + out.accounts, left: out},
      );
    };
    // 46 accounts less 43 people.
    const few = people(43, {accounts: 3, robot: 3});
    expect(few.who).toMatchObject({people: 43, signInAccounts: 'held back'});
    expect(few.who.leftOut).toMatchObject({accounts: '<5', robot: '<5'});
    expect(few.text).not.toContain('46');
    // 12 left out less 10 robots.
    expect(people(43, {accounts: 12, robot: 10, test: 2}).who).toMatchObject({
      signInAccounts: 55,
      leftOut: {accounts: 12, robot: 'held back', test: '<5', admin: 0},
    });
    // Reasons overlap, so here there is nothing to work out.
    expect(
      people(43, {accounts: 22, robot: 10, test: 9, seeded: 6, admin: 2}).who
        .leftOut,
    ).toMatchObject({robot: 10, test: 9, seeded: 6, admin: '<5'});
  });

  test('activation counts from sign-up, and only people watched that long', () => {
    const {rows} = cut(
      [
        ...times(10, () => person(100, [5])),
        ...times(10, () => person(100, [3 * DAY])),
        ...times(10, () => person(100, [])),
        // Two days old: too new for the 7-day column.
        ...times(10, () => person(2, [])),
      ],
      'Activation',
    );
    expect(rows).toEqual([
      ['Signed up', 'People', '10 minutes', '1 day', '7 days', 'Ever'],
      ['2026 H2', 40, '25%', '25%', '67%', '50%'],
      ['All', 40, '25%', '25%', '67%', '50%'],
    ]);
  });

  test.each([
    ['nobody at all', []],
    ['people who never logged', times(6, () => person(50, []))],
  ])('has something to print about %s', (_, people) => {
    const text = run<string>(
      'console.log(JSON.stringify(summary.formatSummary(summary.analyseSummary(input))));',
      dataOf(people),
    );
    expect(text).toContain('Delay between drinking and logging');
    expect(text).not.toMatch(/NaN|undefined|Infinity/);
  });

  test('retention counts from the first session, over whole windows', () => {
    const {rows} = cut(
      [
        ...times(10, () => person(50, [0, 3 * DAY, 10 * DAY])),
        ...times(10, () => person(50, [0, DAY / 2])),
        // First logged 20 days ago: not yet watched for all of day 8 to 30.
        ...times(5, () => person(20, [0, 9 * DAY])),
      ],
      'Retention',
    );
    expect(rows[1]).toEqual([
      '2026 H2',
      25,
      '40% (25)',
      '50% (20)',
      '',
      '',
      '',
      '',
      '',
    ]);
  });

  test('a small cohort is hidden, and the total does not give it away', () => {
    const {rows} = cut(
      [
        ...times(3, () => person(700, [5])),
        ...times(20, () => person(300, [5])),
        ...times(30, () => person(50, [5])),
      ],
      'Activation',
    );
    expect(rows.slice(1).map(([name, n]) => [name, n])).toEqual([
      ['2024 H2', '<5'],
      ['2026 H1', 'held back'],
      ['2026 H2', 30],
      ['All', 53],
    ]);
    expect(rows[1].slice(2)).toEqual(['<5', '<5', '<5', '<5']);
    expect(rows[2].slice(2)).toEqual(times(4, () => 'held back'));
  });

  test('a pooled rate does not give a hidden one away', () => {
    // 12, 9 and 2 of 20 each: 38% of all 60 is 23, less 12 and 9.
    const half = (days: number, hits: number) =>
      times(20, i => person(days, i < hits ? [5] : []));
    const people = [...half(700, 12), ...half(300, 9), ...half(50, 2)];
    const {rows} = cut(people, 'Activation');
    expect(rows.slice(1).map(row => [row[1], row[2], row[5]])).toEqual([
      [20, 'held back', 'held back'],
      [20, '45%', '45%'],
      [20, '<5 people', '<5 people'],
      [60, '38%', '38%'],
    ]);
  });

  test('nor one that nearly everybody is in, or a window of retention', () => {
    // Three half-years. In the first month after, 18, 12 and 9 of 20 logged.
    const half = (days: number, hits: number) =>
      times(20, i => person(days, i < hits ? [0, 10 * DAY] : [0]));
    const people = [...half(700, 18), ...half(300, 12), ...half(100, 9)];
    const window = cut(people, 'Retention').rows.map(row => row[3]);
    expect(window).toEqual([
      'Day 8-30',
      'all but <5',
      'held back',
      '45% (20)',
      '65% (60)',
    ]);
  });

  test('the total goes when there is nothing left to hold back', () => {
    // 4 and 4 of 20 each: together 8, and only 4 and 4 make that.
    const people = [300, 50].flatMap(days =>
      times(20, i => person(days, i < 4 ? [5] : [])),
    );
    expect(cut(people, 'Activation').rows.map(row => row[2])).toEqual([
      '10 minutes',
      '<5 people',
      '<5 people',
      'held back',
    ]);
  });

  test('shares that add up to 100% do not give a hidden one away', () => {
    const late = (delay: number) => ({kind: 'past', drinks: 1, delay});
    const {rows} = cut(
      [
        ...times(10, () => person(50, [0, 1, 2], {}, late(0))),
        ...times(8, () => person(50, [0, 1], {}, late(1))),
        ...times(6, () => person(50, [0], {}, late(2))),
        ...times(2, () =>
          person(
            50,
            times(4, i => i),
            {},
            late(3),
          ),
        ),
      ],
      'Delay between drinking and logging',
    );
    expect(rows.map(row => row[1])).toEqual([
      'Sessions',
      '0%',
      '50%',
      '27%',
      'held back',
      '<5',
      '0%',
      '0%',
    ]);
  });

  test('a share of sessions that few people logged is not shown', () => {
    const {rows} = cut(
      [
        ...times(10, () => person(50, [0, 1], {}, {kind: 'past', drinks: 1})),
        ...times(2, () => person(50, [0, 1], {}, {kind: 'live', drinks: 1})),
      ],
      'Live or after the fact',
    );
    expect(rows[1]).toEqual(['2026 H2', 24, 12, '<5 people', '<5 people']);
  });

  test('two tables together do not give a small month away', () => {
    // Now is 1 December. First sessions in October, September and August 2026.
    const people = [
      ...times(20, () => person(50, [5])),
      ...times(3, () => person(80, [5])),
      ...times(9, () => person(110, [5])),
      ...times(40, () => person(300, [5])),
    ];
    // Retention says 32 for the half-year: 32 - 20 - 9 would be the hidden 3.
    expect(cut(people, 'Retention').rows[2].slice(0, 2)).toEqual([
      '2026 H2',
      32,
    ]);
    expect(
      cut(people, 'Active by month').rows.map(([name, , first]) => [
        name,
        first,
      ]),
    ).toEqual([
      ['Month', 'First time'],
      ['2026-02', 40],
      ['2026-08', 'held back'],
      ['2026-09', '<5'],
      ['2026-10', 20],
    ]);
  });

  test('the months do not give a hidden half-year away', () => {
    const people = [
      ...times(3, () => person(700, [5])),
      ...times(20, () => person(300, [5])),
      ...times(30, () => person(50, [5])),
    ];
    const sizes = cut(people, 'Retention').rows.map(row => row[1]);
    expect(sizes).toEqual(['People', '<5', 'held back', 30, 53]);
    const months = cut(people, 'Active by month').rows;
    expect(months.map(row => row[2])).toContain('held back');
  });

  test('live share, pooled and per person', () => {
    const {rows} = cut(
      [
        ...times(5, () =>
          person(
            50,
            times(9, i => i * DAY),
          ),
        ),
        ...times(5, () =>
          person(50, [0], {}, {kind: 'past', drinks: 1, delay: 1}),
        ),
      ],
      'Live or after the fact',
    );
    expect(rows[1]).toEqual(['2026 H2', 50, 10, '90%', '50%']);
  });

  test('delay counts only sessions entered afterwards', () => {
    const late = {kind: 'past', drinks: 1, delay: 1};
    const {rows} = cut(
      [
        ...times(5, () =>
          person(
            50,
            times(5, i => i * DAY),
            {},
            late,
          ),
        ),
        ...times(5, () => person(50, [0])),
      ],
      'Delay between drinking and logging',
    );
    expect(rows.find(([name]) => name === 'next day')).toEqual([
      'next day',
      '100%',
      5,
    ]);
  });

  test('says that versions are unknown without events', () => {
    expect(cut([person(50, [0])], 'App versions').empty).toContain(
      'off by default',
    );
  });

  test('prints every definition beside its numbers', () => {
    const text = run<string>(
      'console.log(JSON.stringify(summary.formatSummary(summary.analyseSummary(input))));',
      dataOf(times(10, () => person(100, [5]))),
    );
    expect(text).toContain('Only people whose account is at least that old');
    expect(text).toContain('is not the effect of anything');
  });
});

describe('product analysis: power', () => {
  type Design = {design: string; smallest: number | null; needs: number | null};

  test('by hand, it is the table of docs/experiments.md 5', () => {
    const found = run<Design[][]>(
      `console.log(JSON.stringify([50, 100, 200].map(n => [
         ...power.designs(power.baselineByHand({n, baseline: 0.5, rho: 0.5})),
         ...power.designs(power.baselineByHand({n, baseline: 10, sd: 1, rho: 0.5})),
       ])));`,
    );
    const smallest = found.map(rows => rows.map(row => row.smallest));
    // 25, 50 and 100 a group: a share of 50% has to become 86%, 77%, 69%.
    expect(smallest.map(row => Math.round(100 * (row[0] ?? 0)))).toEqual([
      36, 27, 19,
    ]);
    // An average has to move by 0.81, 0.57, 0.40 standard deviations.
    expect(smallest.map(row => row[3]?.toFixed(2))).toEqual([
      '0.81',
      '0.57',
      '0.40',
    ]);
    // CUPED leaves 1 - r squared of the variance.
    expect((smallest[2][4] ?? 0) / (smallest[2][3] ?? 1)).toBeCloseTo(
      Math.sqrt(0.75),
      10,
    );
    // A swap needs (1 - r) / 2 of the people a plain split does.
    const needs = run<Design[]>(
      `console.log(JSON.stringify(power.designs(
         power.baselineByHand({n: 100, baseline: 1, sd: 1, rho: 0.5}))));`,
    ).map(row => row.needs ?? 0);
    expect(needs[2] / needs[0]).toBeCloseTo(0.25, 2);
  });

  test('a change with no room for it is not a number', () => {
    const [plain] = run<Design[]>(
      'console.log(JSON.stringify(power.designs(power.baselineByHand({n: 40, baseline: 0.9}))));',
    );
    expect(plain.smallest).toBeNull();
  });

  test('from data: a share that few people make up is not printed', () => {
    // Everybody is active, and two of twenty logged in the last two weeks.
    const people = times(20, i =>
      person(200, [140 * DAY, ...(i < 2 ? [195 * DAY] : [])]),
    );
    expect(() =>
      run(`power.measureBaseline(input, 'still_logging', 4);`, dataOf(people)),
    ).toThrow('Under five people did, or under five did not');
  });

  test('from data: the correlation makes the difference, and advice follows', () => {
    // Half log every week, half never do: the past says it all.
    const people = times(60, i =>
      person(
        300,
        i % 2
          ? times(42, week => (week * 7 + 3) * DAY)
          : [200 * DAY + 60, 210 * DAY],
      ),
    ).map((somebody, i) => ({
      ...somebody,
      // Everybody was active before the weeks looked at.
      sessions: [
        ...somebody.sessions,
        {at: NOW - 40 * DAY - i, night: 0, drinks: 1},
      ].sort((a, b) => a.at - b.at),
    }));
    const {report, text} = run<{
      report: {n: number; r: number; designs: Design[]};
      text: string;
    }>(
      `const report = power.analysePower(power.measureBaseline(input, 'weeks_logged', 4));
       console.log(JSON.stringify({report, text: power.formatPower(report)}));`,
      dataOf(people),
    );
    expect(report.n).toBe(60);
    expect(report.r).toBeGreaterThan(0.9);
    const [plain, adjusted] = report.designs;
    expect(adjusted.smallest).toBeLessThan((plain.smallest ?? 0) / 2);
    expect(text).toContain('Smallest true change found four times in five');
    const weak = run<string>(
      'console.log(JSON.stringify(power.formatPower(power.analysePower(power.baselineByHand({n: 100, baseline: 0.5})))));',
    ).replace(/\s+/g, ' ');
    expect(weak).toContain('What to do instead, best first');
    expect(weak).toContain('staged rollout');
  });
});

describe('product analysis: events', () => {
  const read = (people: Person[], more: Record<string, unknown> = {}) =>
    run<{report: Record<string, unknown>; text: string}>(
      `const report = events.analyseEvents(input, 28);
       console.log(JSON.stringify({report, text: events.formatEvents(report)}));`,
      dataOf(people, more),
    );
  const event = (name: string, more: Record<string, unknown> = {}) => ({
    event: name,
    at: NOW - DAY,
    version: '1.0.6-3',
    platform: 'ios',
    install: 'store',
    ...more,
  });

  test('no events is not a finding about anybody', () => {
    const {text, report} = read(times(10, () => person(50, [0])));
    expect(report.found).toBe(false);
    expect(text).toContain('events are off by default');
    expect(text).not.toContain('Opened');
  });

  test('counts people, hides small groups and leaves out test builds', () => {
    const people = [
      ...times(6, i =>
        person(50, [0], {
          events: [
            event('logging_opened', {mode: 'live'}),
            event('logging_first_drink', {mode: 'live', seconds: 10 + i}),
            event('logging_finished', {
              mode: 'live',
              outcome: i < 5 ? 'discarded' : 'saved',
              seconds: 60,
            }),
          ],
        }),
      ),
      ...times(2, () =>
        person(50, [0], {events: [event('tab_viewed', {tab: 'home'})]}),
      ),
      ...times(9, () =>
        person(50, [0], {
          events: [event('app_opened', {start: 'cold', install: 'internal'})],
        }),
      ),
    ];
    const {report, text} = read(people);
    expect(report.people).toBe(8);
    expect(report.counts).toEqual(
      expect.arrayContaining([
        {event: 'logging_opened', times: 6, people: 6},
        {event: 'tab_viewed', times: '<5', people: '<5'},
        {event: 'app_opened', times: 0, people: 0},
      ]),
    );
    expect(report.logging).toEqual([
      expect.objectContaining({
        mode: 'live',
        peopleWhoGaveUpOnce: 'all but <5',
        secondsToFirstDrink: {people: 6, median: 12.5, p25: 11.25, p75: 13.75},
      }),
      expect.objectContaining({mode: 'past', secondsToFirstDrink: null}),
    ]);
    expect(report.versions).toEqual([{version: 'ios 1.0.6-3', people: 8}]);
    expect(text).toContain('They chose to share this');
  });

  test('the lines read do not give a hidden event away', () => {
    const people = [
      ...times(6, () =>
        person(50, [0], {
          events: [
            event('app_opened', {start: 'cold'}),
            event('logging_opened', {mode: 'live'}),
          ],
        }),
      ),
      ...times(2, () =>
        person(50, [0], {events: [event('logging_opened', {mode: 'past'})]}),
      ),
      ...times(3, () =>
        person(50, [0], {events: [event('tab_viewed', {tab: 'home'})]}),
      ),
    ];
    const {report} = read(people, {read: 20, leftOut: 3});
    // 20 lines less 3, 6 openings and 8 of logging would be the tabs.
    expect(report.lines).toMatchObject({
      read: 20,
      fromAccountsLeftOut: 'held back',
    });
    // 8 of logging less the 6 live ones would be the ones after the fact.
    expect(report.counts).toEqual(
      expect.arrayContaining([
        {event: 'app_opened', times: 6, people: 6},
        {event: 'logging_opened', times: 'held back', people: 'held back'},
      ]),
    );
    expect(report.logging).toEqual([
      expect.objectContaining({opened: {times: 6, people: 6}}),
      expect.objectContaining({opened: {times: '<5', people: '<5'}}),
    ]);
  });

  test('events that were not pulled are not events that are off', () => {
    const none = {source: null, since: null};
    const {text} = read(
      times(10, () => person(50, [0])),
      none,
    );
    expect(text).toContain('Events were not pulled');
    expect(text).not.toContain('off by default');
  });
});

describe('product analysis: the skill', () => {
  const folder = join(
    __dirname,
    '..',
    '..',
    '.claude',
    'skills',
    'product-analysis',
  );

  test('says how far back a pull reads events', () => {
    // What it does is tested with the pull itself: 90 days, 121, 180.
    const texts = [join(folder, 'SKILL.md'), SCRIPT].map(file =>
      readFileSync(file, 'utf8').replace(/\n[ *]*/g, ' '),
    );
    texts.forEach(text => {
      expect(text).toMatch(/at least 90 days/);
      expect(text).toMatch(/180 with .?--experiment-id/);
    });
  });

  test('says nothing about how many people use Kiroku', () => {
    const text = ['SKILL.md', 'reference.md']
      .map(name => readFileSync(join(folder, name), 'utf8'))
      .join('\n');
    // An example by hand takes a placeholder, not a number.
    expect(text.match(/--n \S+/g)).toEqual(['--n <people>']);
    expect(
      text.match(/(?<![<\d,.])\d[\d,.]* (people|users|accounts)\b/g),
    ).toBeNull();
  });
});
