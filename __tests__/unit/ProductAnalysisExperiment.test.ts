/**
 * @jest-environment node
 */
/* eslint-disable @typescript-eslint/naming-convention -- keys are database field names */

/**
 * Guards how `scripts/product-analysis.mjs` reads out an experiment
 * (docs/experiments.md 2.2 and 6.2). Everybody here is made up.
 */

import {spawnSync} from 'child_process';
import {join} from 'path';
import {pathToFileURL} from 'url';

const FOLDER = join(__dirname, '..', '..', 'scripts', 'product-analysis');

/** Runs `body` in a child process with the readout's modules in scope. */
function run<T>(body: string, input: unknown = null): T {
  const load = (name: string, file: string) =>
    `import * as ${name} from ${JSON.stringify(pathToFileURL(join(FOLDER, file)).href)};`;
  const code = `
    ${load('entry', 'entry.mjs')}
    ${load('experiment', 'experiment.mjs')}
    ${load('metrics', 'metrics.mjs')}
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

// ---- made-up people ---------------------------------------------------------
const MINUTE = 60000;
const DAY = 24 * 60;
const WEEK = 7 * DAY;
const READ = Date.UTC(2027, 1, 28) / MINUTE;
const START = READ - 4 * WEEK - 60;
const ID = 'made_up_1';

type Session = {at: number; night: number; drinks: number; kind: string};
type Event = {event: string; at: number; install: string} & Record<
  string,
  unknown
>;
type Person = {
  id: string;
  signup: number;
  buckets: Record<string, number>;
  sessions: Session[];
  deletes: number[];
  logFrom: number;
  events: Event[];
  countsFrom?: number | null;
};

/** A small repeatable generator: made-up data has to be the same every run. */
function randomFrom(seed: number) {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

type Habit = {
  /** Chance of logging in a week, before the start and since */
  before: number;
  after: (person: {bucket: number; week: number}) => number;
  drinks?: (person: {bucket: number}) => number;
};

/** `n` people spread evenly over the buckets, each logging by `habit`. */
function crowd(n: number, habit: Habit, seed = 7): Person[] {
  const random = randomFrom(seed);
  return Array.from({length: n}, (_, i) => {
    const bucket = Math.floor(((i * 7919) % n) * (10000 / n));
    // People differ, and stay who they are.
    const taste = 0.4 * (random() - 0.5);
    const sessions: Session[] = [];
    for (let week = -12; week < 4; week += 1) {
      const chance =
        taste + (week < 0 ? habit.before : habit.after({bucket, week}));
      // Everybody logs in the week before the start, so everybody is active.
      if (random() < chance || week === -1) {
        const at = START + week * WEEK + Math.floor(random() * (WEEK - 1));
        sessions.push({
          at,
          night: Math.floor(at / DAY),
          drinks: week < 0 ? 4 : (habit.drinks?.({bucket}) ?? 4),
          kind: 'past',
        });
      }
    }
    return {
      id: `person${i}`,
      signup: START - 400 * DAY,
      buckets: {[ID]: bucket},
      sessions,
      deletes: [],
      logFrom: 0,
      events: [],
    };
  });
}

const dataOf = (people: Person[], more: Record<string, unknown> = {}) => ({
  env: 'prod',
  readAt: READ * MINUTE,
  accounts: people.length + 40,
  left: {
    accounts: 40,
    noSignIn: 0,
    admin: 0,
    test: 10,
    seeded: 0,
    oddId: 0,
    robot: 30,
    robotSecond: 0,
  },
  experiments: {},
  malformed: [],
  flags: {},
  ids: [ID],
  events: {
    source: 'default',
    since: 0,
    read: 0,
    repeated: 0,
    unknown: 0,
    leftOut: 0,
  },
  people,
  ...more,
});

const entryOf = (more: Record<string, unknown> = {}) => ({
  id: ID,
  status: 'stopped',
  treatment: 50,
  min_version: '1.0.6',
  started_at: START * MINUTE,
  planned_end_at: (START + 4 * WEEK) * MINUTE,
  steps: [{at: START * MINUTE, treatment: 50}],
  stopped_at: READ * MINUTE,
  ...more,
});

type Result = {
  key: string;
  people: {treatment: number | string; control: number | string};
  estimate: number;
  lo: number;
  hi: number;
  p: number;
  with: number;
  without: number;
  tooFew?: boolean;
  fewDid?: boolean;
  notMeasured?: string;
  against?: boolean;
  info?: boolean;
};
type Report = {
  end: {planned: number | null; early: boolean; why: string | null};
  people: Record<string, number | string>;
  who: {people: number | string; signInAccounts: number | string};
  timeline: {
    design: string;
    weeks: number;
    notes: string[];
    periods: Array<{from: number; weeks: number}>;
  };
  split: {ratioP: number | null; problems: string[]; before: Result[]};
  outcomes?: Result[];
  safety?: Result[];
  exposed?: (Result & {ratioP: number; disagreeing: number | string}) | null;
  newcomers?: Result | null;
  sensitivity?: {smallest: number; power: number; overstates: number};
  verdict: {
    verdict: string | null;
    reasons: string[];
    notChecked?: Array<{key: string; why: string}>;
  };
};

/** The report and its text. */
function read(
  people: Person[],
  entry: Record<string, unknown> = {},
  more: Record<string, unknown> = {},
) {
  return run<{report: Report; text: string}>(
    `const report = experiment.analyse({
       data: input.data, flag: 'MADE_UP', entry: entry.parseEntry(input.entry).entry});
     console.log(JSON.stringify({report, text: experiment.formatReport(report)}));`,
    {data: dataOf(people, more), entry: entryOf(entry)},
  );
}

const steady: Habit = {before: 0.5, after: () => 0.5};
const inTreatment = (bucket: number) => bucket < 5000;
/** They log in more weeks, and no more drinks altogether. */
const helped: Habit = {
  before: 0.5,
  after: ({bucket}) => (inTreatment(bucket) ? 0.85 : 0.4),
  drinks: ({bucket}) => (inTreatment(bucket) ? 2 : 4),
};

describe('product analysis: the split', () => {
  test('puts every account where docs/experiments.md 2.2 says', () => {
    const vectors: Array<[string, string, number]> = [
      ['feed_2027_01', 'AbCdEfGhIjKlMnOpQrStUvWxYz01', 9186],
      ['feed_2027_02', 'AbCdEfGhIjKlMnOpQrStUvWxYz01', 2617],
      ['feed_2027_01', 'zzzzzzzzzzzzzzzzzzzzzzzzzzzz', 7201],
      ['feed_2027_01', '0000000000000000000000000000', 8840],
      ['aa_check_1', 'AbCdEfGhIjKlMnOpQrStUvWxYz01', 479],
      ['aa_check_1', 'k3Jd8sPq1LmZx7VbN5cR2tYw9HgF', 5851],
      ['a', '', 1946],
      ['a', 'b', 9259],
    ];
    expect(
      run<number[]>(
        'console.log(JSON.stringify(input.map(([id, account]) => entry.experimentBucket(id, account))));',
        vectors,
      ),
    ).toEqual(vectors.map(([, , bucket]) => bucket));
  });

  test.each([
    // In floating point 1.1 * 100 is a little over 110, 0.57 * 100 a little
    // under 57 and 33.33 * 100 a little under 3333.
    [1.1, 110],
    [0.57, 57],
    [33.33, 3333],
    [0, 0],
    [100, 10000],
  ])('a share of %d%% is the first %d buckets', (share, size) => {
    const groups = run<string[]>(
      `console.log(JSON.stringify([input.size - 1, input.size].map(bucket =>
         experiment.groupOf({buckets: {a: bucket}}, 'a',
           {share: input.share, last: input.share}))));`,
      {share, size},
    );
    expect(groups).toEqual(['treatment', 'control']);
  });

  test.each([
    ['nothing', {}, []],
    ['no planned end, which is allowed', {planned_end_at: undefined}, []],
    [
      'a start no calendar holds',
      {started_at: 1e20},
      ['started_at', 'planned_end_at'],
    ],
    ['a planned end that is no time', {planned_end_at: 'May'}, ['planned_end']],
    [
      'a planned end before the start',
      {planned_end_at: START * MINUTE},
      ['planned_end_at is not after the start'],
    ],
    ['an id in capitals', {id: 'Feed'}, ['id']],
    ['a share over 100', {treatment: 101}, ['treatment']],
    ['a share with three decimals', {treatment: 0.125}, ['treatment']],
    ['a build number', {min_version: '1.0.6-3'}, ['min_version']],
    ['an unknown status', {status: 'paused'}, ['status']],
    ['no steps', {steps: []}, ['steps']],
    ['no end to a stopped one', {stopped_at: undefined}, ['stopped_at']],
    [
      'a share that went down',
      {
        steps: [
          {at: 1, treatment: 80},
          {at: 2, treatment: 50},
        ],
      },
      ['steps'],
    ],
  ])('an entry with %s wrong', (_, more, words) => {
    const problems = run<string[]>(
      'console.log(JSON.stringify(entry.parseEntry(input).problems));',
      entryOf(more),
    );
    expect(problems).toHaveLength(words.length);
    words.forEach((word, i) => expect(problems[i]).toContain(word));
  });
});

describe('product analysis: what is measured', () => {
  const sessionAt = (days: number, drinks = 3) => ({
    at: START + days * DAY,
    night: Math.floor(START / DAY) + Math.floor(days),
    drinks,
    kind: 'past',
  });
  const measure = (key: string, sessions: Session[], weeks = 4) =>
    run<number>(
      `const {measure} = {...metrics.OUTCOMES, ...metrics.SAFETY}[input.key];
       console.log(JSON.stringify(measure(input.person, input.from, input.weeks)));`,
      {
        key,
        weeks,
        from: START,
        person: {signup: 0, sessions, deletes: [], logFrom: 0, events: []},
      },
    );

  test('a week counts once, however much is logged in it', () => {
    const busyWeek = [0, 1, 2, 6.9].map(day => sessionAt(day));
    expect(measure('weeks_logged', busyWeek)).toBe(1 / 4);
    expect(measure('sessions_per_week', busyWeek)).toBe(1);
    // The eighth day is the second week, and the 29th is outside.
    const sessions = [...busyWeek, sessionAt(7), sessionAt(28), sessionAt(-1)];
    expect(measure('weeks_logged', sessions)).toBe(2 / 4);
  });

  test('still logging looks at the last two weeks, or one of a short one', () => {
    expect(measure('still_logging', [sessionAt(13.9)])).toBe(0);
    expect(measure('still_logging', [sessionAt(14)])).toBe(1);
    expect(measure('still_logging', [sessionAt(6)], 2)).toBe(0);
    expect(measure('still_logging', [sessionAt(7)], 2)).toBe(1);
  });

  test('drinks count in the week of the night, not of the logging', () => {
    const lastYear = {
      ...sessionAt(3, 40),
      night: Math.floor(START / DAY) - 300,
    };
    expect(measure('drinks', [lastYear, sessionAt(5, 8)])).toBe(2);
  });

  test('a night logged once the time is over does not count any more', () => {
    const late = {...sessionAt(5, 40), at: START + 4 * WEEK};
    expect(measure('drinks', [late, sessionAt(5, 8)])).toBe(2);
    expect(measure('drinks_per_night', [late, sessionAt(5, 8)])).toBe(8);
  });

  test('drinks per logged night: sessions of one night belong together', () => {
    const nights = [sessionAt(1, 2), sessionAt(1.1, 4), sessionAt(5, 3)];
    expect(measure('drinks_per_night', nights)).toBe(4.5);
    // Somebody with more of the same nights gets the same number.
    const more = [...nights, sessionAt(9, 6), sessionAt(20, 3)];
    expect(measure('drinks_per_night', more)).toBe(4.5);
    // A session without a drink is no night of drinking.
    expect(
      measure('drinks_per_night', [sessionAt(1, 3), sessionAt(2, 0)]),
    ).toBe(3);
    expect(measure('drinks_per_night', [sessionAt(2, 0)])).toBeNull();
  });

  test('active is something logged in the 90 days before', () => {
    const activeAt = (days: number, signup = 0) =>
      run<boolean>(
        'console.log(JSON.stringify(metrics.activeAt(input.person, input.at)));',
        {at: START, person: {signup, sessions: [sessionAt(days)]}},
      );
    expect(activeAt(-90)).toBe(true);
    expect(activeAt(-90.1)).toBe(false);
    // Logging since the start says nothing about before it.
    expect(activeAt(0)).toBe(false);
    expect(activeAt(-1, START)).toBe(false);
  });
});

describe('product analysis: the verdict rule', () => {
  const main = {lo: -0.1, hi: 0.1, p: 0.9};
  const up = {lo: 0.01, hi: 0.2, p: 0.03};
  const down = {lo: -0.2, hi: -0.01, p: 0.03};
  const sound = {weeks: 4, splitProblems: [], safetyProblems: [], main};
  const drinks = {safetyProblems: ['drinks_per_night']};
  const deletes = {safetyProblems: ['deleted']};

  test.each([
    ['under one full week', {...sound, weeks: 0, main: up}, null],
    [
      'the split is off',
      {...sound, splitProblems: ['x'], main: up},
      'distrust',
    ],
    ['a group is too small', {...sound, main: {tooFew: true}}, 'unclear'],
    ['the interval holds zero', sound, 'unclear'],
    ['the interval is above zero', {...sound, main: up}, 'better'],
    ['the interval is below zero', {...sound, main: down}, 'worse'],
    ['only a safety check went wrong', {...sound, ...drinks}, 'worse'],
    [
      'better, but a safety check went wrong',
      {...sound, ...deletes, main: up},
      'worse',
    ],
    [
      'better, but with more drinks a night',
      {...sound, ...drinks, main: up},
      'worse',
    ],
    [
      'better, and over a quarter more drinks a night is possible',
      {...sound, main: up, mayDrinkMore: true},
      'unclear',
    ],
    [
      'worse, and over a quarter more drinks a night is possible',
      {...sound, main: down, mayDrinkMore: true},
      'worse',
    ],
    [
      'better, but nobody could compare the drinks a night',
      {...sound, main: up, notChecked: [{key: 'drinks_per_night'}]},
      'unclear',
    ],
    [
      'better, but nobody could compare the deleted sessions',
      {...sound, main: up, notChecked: [{key: 'deleted'}]},
      'unclear',
    ],
    [
      'better, without product events',
      {
        ...sound,
        main: up,
        notChecked: [{key: 'first_drink'}, {key: 'given_up'}],
      },
      'better',
    ],
    [
      'worse, whatever could not be compared',
      {...sound, main: down, notChecked: [{key: 'drinks_per_night'}]},
      'worse',
    ],
    // A better kept log holds more drinks even if nobody drank more.
    [
      'better, with more drinks a week',
      {...sound, main: up, drinksRose: true},
      'better',
    ],
    [
      'more drinks a week and nothing else',
      {...sound, drinksRose: true},
      'unclear',
    ],
    [
      'nobody differs',
      {...sound, main: {estimate: 0, lo: null, hi: null, p: 1}},
      'unclear',
    ],
    // Everybody in one group and nobody in the other: there is no interval.
    [
      'all of them with it, none without',
      {...sound, main: {estimate: 1, lo: null, hi: null, p: 0.0002}},
      'better',
    ],
    [
      'none of them with it, all without',
      {...sound, main: {estimate: -1, lo: null, hi: null, p: 0.0002}},
      'worse',
    ],
  ])('%s', (_, facts, expected) => {
    expect(
      run<{verdict: string | null}>(
        'console.log(JSON.stringify(experiment.decide(input)));',
        facts,
      ).verdict,
    ).toBe(expected);
  });
});

describe('product analysis: the readout', () => {
  test('says better when people keep their log in more weeks', () => {
    const {report, text} = read(crowd(200, helped));
    expect(report.verdict.verdict).toBe('better');
    expect(report.outcomes?.map(({key}) => key)).toEqual([
      'weeks_logged',
      'sessions_per_week',
      'still_logging',
    ]);
    const [main] = report.outcomes ?? [];
    expect(main.estimate).toBeGreaterThan(0.25);
    expect(main.lo).toBeGreaterThan(0);
    expect(main.lo).toBeLessThan(main.estimate);
    expect(main.hi).toBeGreaterThan(main.estimate);
    expect(text).toContain('Better: people logged something in more');
  });

  test('leaves out and counts older accounts that had stopped logging', () => {
    // They come back since the start, which is no reason to count them.
    const back = crowd(40, steady, 3).map((person, i) => ({
      ...person,
      id: `quiet${i}`,
      sessions: person.sessions.filter(({at}) => at >= START),
    }));
    const {report, text} = read([...crowd(120, steady), ...back]);
    expect(report.people).toMatchObject({
      treatment: 60,
      control: 60,
      quiet: 40,
    });
    expect(text).toMatch(/40 {2}older, logged nothing in those 90 days/);
  });

  test('says worse when they keep it in fewer', () => {
    const hurt: Habit = {
      before: 0.5,
      after: ({bucket}) => (inTreatment(bucket) ? 0.2 : 0.6),
    };
    expect(read(crowd(200, hurt)).report.verdict.verdict).toBe('worse');
  });

  test("says it can't tell when nothing changed, and never says no effect", () => {
    const {report, text} = read(crowd(120, steady));
    expect(report.verdict.verdict).toBe('unclear');
    expect(text).toContain("Can't tell: the true difference can be anywhere");
    expect(report.sensitivity?.smallest).toBeGreaterThan(0.05);
    expect(report.sensitivity?.overstates).toBeGreaterThan(1);
  });

  test('prints the six parts in their order', () => {
    const {text} = read(crowd(120, steady));
    const at = [
      '1. The setup',
      '2. Is the split sound?',
      '3. What it could have detected',
      '4. The outcome',
      '5. Safety checks',
      '6. Verdict',
    ].map(title => text.indexOf(`\n${title}`));
    expect(at.every(position => position > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(text).toMatch(/Left out: 40, namely 30 robots/);
    expect(text).toMatch(/0 robots by the second\s+rule/);
  });

  test('more drinks a night count against it, fewer never count for it', () => {
    const drinking = (treated: number): Habit => ({
      ...steady,
      drinks: ({bucket}) => (inTreatment(bucket) ? treated : 4),
    });
    const more = read(crowd(200, drinking(12))).report;
    expect(more.verdict).toMatchObject({
      verdict: 'worse',
      reasons: ['A safety check went up: drinks per logged night.'],
    });
    const fewer = read(crowd(200, drinking(1))).report;
    const drinks = fewer.safety?.find(({key}) => key === 'drinks_per_night');
    expect(drinks?.estimate).toBeLessThan(0);
    expect(drinks?.against).toBe(false);
    expect(fewer.verdict.verdict).toBe('unclear');
  });

  test('more of the same evenings logged is better, and says what it hides', () => {
    const {report, text} = read(crowd(200, {...helped, drinks: () => 4}));
    const weekly = report.safety?.find(({key}) => key === 'drinks');
    expect(weekly?.lo).toBeGreaterThan(0);
    expect(weekly).toMatchObject({info: true});
    expect(weekly?.against).toBeUndefined();
    expect(report.verdict.verdict).toBe('better');
    const flat = text.replace(/\s+/g, ' ');
    expect(flat.slice(flat.indexOf('6. Verdict'))).toContain(
      "The log can't tell more logging from more drinking.",
    );
    expect(flat).not.toContain('WENT THE WRONG WAY');
    // Who logs a night at all is decided after the start.
    expect(flat).toContain('Only people who logged a night');
  });

  test('more weeks logged never make up for more drinks a night', () => {
    const {report, text} = read(
      crowd(200, {
        ...helped,
        drinks: ({bucket}) => (inTreatment(bucket) ? 8 : 4),
      }),
    );
    expect(report.outcomes?.[0].lo).toBeGreaterThan(0);
    expect(report.verdict.verdict).toBe('worse');
    expect(text).toContain('WENT THE WRONG WAY');
  });

  test('better needs a quarter more drinks a night to be ruled out', () => {
    // Nights differ a lot, and people with it drink a little more in them. Too
    // little for the check to go off.
    const amounts = [1, 2, 3, 4, 5, 6, 7, 12];
    const {report, text} = read(
      crowd(60, helped).map((person, i) => ({
        ...person,
        sessions: person.sessions.map((session, k) => ({
          ...session,
          drinks:
            amounts[(3 * i + 5 * k) % 8] +
            (session.at >= START && inTreatment(person.buckets[ID]) ? 0.5 : 0),
        })),
      })),
    );
    const nightly = report.safety?.find(({key}) => key === 'drinks_per_night');
    expect(nightly?.against).toBe(false);
    expect(nightly?.hi).toBeGreaterThan(0.25 * (nightly?.without ?? 0));
    expect(report.outcomes?.[0].lo).toBeGreaterThan(0);
    expect(report.verdict.verdict).toBe('unclear');
    expect(text.replace(/\s+/g, ' ')).toContain(
      'drinks per logged night can be up by over a quarter',
    );
  });

  test('sessions logged after the end change nothing', () => {
    const people = crowd(200, steady);
    // Weeks later, people with it enter old nights of the time compared.
    const later = people.map(person =>
      inTreatment(person.buckets[ID])
        ? {
            ...person,
            sessions: [
              ...person.sessions,
              ...Array.from({length: 12}, (_, i) => ({
                at: READ + 100 + i,
                night: Math.floor(START / DAY) + 2 * i,
                drinks: 9,
                kind: 'past',
              })),
            ],
          }
        : person,
    );
    const now = read(people).report;
    const then = read(later, {}, {readAt: (READ + 3 * WEEK) * MINUTE}).report;
    expect(then.outcomes).toEqual(now.outcomes);
    expect(then.safety).toEqual(now.safety);
    expect(then.verdict).toEqual(now.verdict);
  });

  test('everybody logs every week with it and one week without: better', () => {
    // Within a group everybody does the same, so there is no interval.
    const all: Habit = {
      before: 0.5,
      after: ({bucket, week}) => (inTreatment(bucket) || week === 0 ? 2 : -1),
    };
    const {report, text} = read(crowd(80, all));
    expect(report.outcomes?.[0]).toMatchObject({estimate: 0.75, lo: null});
    expect(report.verdict).toMatchObject({verdict: 'better'});
    expect(text).not.toContain('nobody differs');
  });

  describe('a check that could not be made is not one that was passed', () => {
    const partSix = (text: string) =>
      text.slice(text.indexOf('6. Verdict')).replace(/\s+/g, ' ');

    test.each([
      ['nobody', 10000],
      ['three people', 9400],
    ])('%s without it logged a night', (_, from) => {
      // Those with it log a lot, and three times as much a night.
      const {report, text} = read(
        crowd(60, {
          before: 0.5,
          after: ({bucket}) =>
            inTreatment(bucket) || bucket >= from ? 0.9 : -1,
          drinks: ({bucket}) => (inTreatment(bucket) ? 12 : 4),
        }),
      );
      expect(report.outcomes?.[0].lo).toBeGreaterThan(0.3);
      expect(
        report.safety?.find(({key}) => key === 'drinks_per_night')?.tooFew,
      ).toBe(true);
      expect(report.verdict.verdict).toBe('unclear');
      expect(partSix(text)).toContain(
        'too few people to calculate drinks per logged night',
      );
      expect(partSix(text)).toContain('not one that was passed');
    });

    test('in a swap it takes a night in both periods', () => {
      const {report, text} = read(
        crowd(60, {
          before: 0.5,
          after: ({bucket, week}) =>
            inTreatment(bucket) === week < 2 ? 0.9 : -1,
        }),
        {swapped_at: (START + 2 * WEEK) * MINUTE},
      );
      expect(report.timeline.design).toBe('swap');
      expect(report.outcomes?.[0].lo).toBeGreaterThan(0.3);
      expect(report.verdict.verdict).toBe('unclear');
      expect(partSix(text)).toContain(
        'too few people to calculate drinks per logged night',
      );
    });

    test('nor deleted sessions the server no longer remembers', () => {
      const people = crowd(200, helped).map(person => ({
        ...person,
        logFrom: READ - DAY,
      }));
      const {report, text} = read(people);
      expect(report.verdict.verdict).toBe('unclear');
      expect(partSix(text)).toContain(
        'too few people to calculate sessions deleted per week',
      );
    });

    test('without product events the verdict stands and names what is missing', () => {
      const {report, text} = read(crowd(200, helped));
      expect(report.verdict).toMatchObject({
        verdict: 'better',
        notChecked: [
          {key: 'first_drink', why: 'none'},
          {key: 'given_up', why: 'none'},
        ],
      });
      expect(partSix(text)).toContain(
        'Not checked, because product events are off by default: time to the first drink (seconds), share of logging given up.',
      );
    });

    test('nor does it fall when only a few people share events', () => {
      const people = crowd(200, helped).map((person, i) => ({
        ...person,
        events:
          i < 6
            ? [
                {
                  event: 'logging_first_drink',
                  at: START + WEEK,
                  install: 'store',
                  seconds: 10,
                },
              ]
            : [],
      }));
      const {report, text} = read(people);
      expect(report.verdict).toMatchObject({
        verdict: 'better',
        notChecked: [
          {key: 'first_drink', why: 'tooFew'},
          {key: 'given_up', why: 'tooFew'},
        ],
      });
      expect(partSix(text)).toContain(
        'Not checked, because a group has under 5 people for it: time to the first drink (seconds), share of logging given up.',
      );
    });
  });

  describe('small numbers', () => {
    const others = (n: number, more: (person: Person) => Partial<Person>) =>
      crowd(n, steady, 3).map((person, i) => ({
        ...person,
        id: `other${i}`,
        ...more(person),
      }));
    const quiet = (n: number) => others(n, () => ({sessions: []}));
    const joined = (n: number) =>
      others(n, () => ({signup: START + DAY, sessions: []}));

    test('three quiet accounts are not what is left of the total', () => {
      const {report, text} = read([...crowd(40, steady), ...quiet(3)]);
      expect(report.people).toMatchObject({treatment: 20, control: 20});
      // Everything outside the groups is three people: no telling which.
      ['moved', 'quiet', 'testers', 'robots', 'joined'].forEach(kind =>
        expect(report.people[kind]).toBe('held back'),
      );
      expect(report.who.people).toBe('held back');
      expect(report.who.signInAccounts).toBe('held back');
      expect(text).not.toMatch(/\b43\b/);
      expect(text).not.toMatch(/\b83\b/);
    });

    test('with others to hide behind, the next smallest is held back', () => {
      const {report} = read([...crowd(40, steady), ...quiet(3), ...joined(12)]);
      expect(report.who.people).toBe(55);
      expect(report.people).toMatchObject({
        treatment: 20,
        control: 20,
        quiet: '<5',
        joined: 'held back',
        moved: 0,
      });
    });

    test('the line on new accounts does not undo that', () => {
      // One quiet account hidden behind twelve new ones, six in each group.
      const {report, text} = read([
        ...crowd(40, steady),
        ...quiet(1),
        ...joined(12),
      ]);
      expect(report.people).toMatchObject({quiet: '<5', joined: 'held back'});
      expect(report.newcomers).toMatchObject({
        people: {treatment: 'held back', control: 'held back'},
      });
      expect(text).toContain('held back with it, held back without');
    });

    test('a group under five is not given away by the other one', () => {
      // 8% of 40 people is four of them.
      const {report, text} = read(crowd(40, steady), {
        treatment: 8,
        steps: [{at: START * MINUTE, treatment: 8}],
      });
      expect(report.people).toMatchObject({
        treatment: '<5',
        control: 'held back',
      });
      // Its size could be read off the check of the shares as well.
      expect(report.split.ratioP).toBeNull();
      report.split.before.forEach(({people}) =>
        expect(people).toEqual({treatment: '<5', control: 'held back'}),
      );
      expect(text).not.toMatch(/\b3[67]\b/);
    });

    test('three who have no number are not what is left of the group', () => {
      // Three in each group logged nothing since the start.
      const silent = crowd(60, {before: 0.5, after: () => 2}).map(
        (person, _, all) => {
          const same = all.filter(
            other =>
              inTreatment(other.buckets[ID]) ===
              inTreatment(person.buckets[ID]),
          );
          return same.indexOf(person) < 3
            ? {
                ...person,
                sessions: person.sessions.filter(({at}) => at < START),
              }
            : person;
        },
      );
      const {report} = read(silent);
      expect(report.people).toMatchObject({treatment: 30, control: 30});
      const sizes = (key: string) =>
        [...(report.outcomes ?? []), ...(report.safety ?? [])].find(
          result => result.key === key,
        )?.people;
      expect(sizes('drinks_per_night')).toEqual({
        treatment: 'all but <5',
        control: 'all but <5',
      });
      expect(sizes('weeks_logged')).toEqual({treatment: 30, control: 30});
    });

    test('nor on a line that was not calculated', () => {
      // 27 of 30 with it logged since the start, and 3 of 30 without.
      const {report, text} = read(
        crowd(60, {
          before: 0.5,
          after: ({bucket}) => (bucket >= 400 && bucket < 5400 ? 2 : -1),
        }),
      );
      expect(report.people).toMatchObject({treatment: 30, control: 30});
      expect(
        report.safety?.find(({key}) => key === 'drinks_per_night')?.people,
      ).toEqual({treatment: 'all but <5', control: '<5'});
      expect(text).toContain('(all but <5 with it, <5 without)');
    });

    test('nor among those who reached the place that differs', () => {
      // 27 of 30 with it, and 15 of 30 without.
      const {report, text} = read(
        crowd(60, steady).map(person => {
          const bucket = person.buckets[ID];
          const reached = bucket >= 400 && bucket < 7400;
          return {
            ...person,
            events: reached
              ? [
                  {
                    event: 'experiment_exposed',
                    experiment: ID,
                    matches: true,
                    at: START + DAY,
                    install: 'store',
                  },
                ]
              : [],
          };
        }),
      );
      expect(report.exposed).toMatchObject({
        people: {treatment: 'all but <5', control: 15},
        // Its p-value and the 15 would give the other size.
        ratioP: null,
      });
      expect(text).toContain('all but <5 with it, 15 without; app and server');
      expect(text).not.toContain('27 with it');
    });

    test('nor by comparing two results, or from the degrees of freedom', () => {
      // 20 of 30 on each side finished logging something, and 18 of those had
      // put a drink in. So two of them threw it away before the first drink.
      const event = (name: string, more: Record<string, unknown>) => ({
        event: name,
        at: START + DAY,
        install: 'store',
        ...more,
      });
      const {report} = read(
        crowd(60, steady).map(person => {
          const place = Math.round((person.buckets[ID] % 5000) / (10000 / 60));
          return {
            ...person,
            events: [
              ...(place < 20
                ? [event('logging_finished', {outcome: 'saved'})]
                : []),
              ...(place < 18
                ? [event('logging_first_drink', {seconds: 10 + place})]
                : []),
            ],
          };
        }),
      );
      const sizes = Object.fromEntries(
        (report.safety ?? []).map(({key, people}) => [key, people]),
      );
      const shown = [sizes.first_drink, sizes.given_up];
      expect(shown).toContainEqual({
        treatment: 'held back',
        control: 'held back',
      });
      expect(JSON.stringify(report)).not.toContain('"df"');
    });

    test('nor is it read off a percentage of the group', () => {
      // Two of 20 in each group still log at the end.
      const people = crowd(40, steady).map((person, i) => ({
        ...person,
        sessions: [
          ...person.sessions.filter(({at}) => at < START + WEEK),
          ...(i < 4
            ? [{at: READ - WEEK, night: 0, drinks: 1, kind: 'past'}]
            : []),
        ],
      }));
      const {report, text} = read(people);
      const still = report.outcomes?.find(({key}) => key === 'still_logging');
      expect(still).toEqual({
        key: 'still_logging',
        name: 'still logging at the end',
        unit: 'share',
        people: {treatment: 20, control: 20},
        fewDid: true,
      });
      expect(text.replace(/\s+/g, ' ')).toContain(
        'still logging at the end: not shown, because under 5 people in a group did or did not',
      );
    });
  });

  test('who counts is settled by what was known at the start', () => {
    const since = (id: string, bucket: number, countsFrom: number | null) => ({
      ...crowd(1, {before: 1, after: () => 1})[0],
      id,
      buckets: {[ID]: bucket},
      countsFrom,
    });
    const {report} = read([
      ...crowd(120, steady),
      // Counting only since can be the doing of the change.
      ...Array.from({length: 6}, (_, i) =>
        since(`later${i}`, 100 + i, START + (i % 3) * WEEK),
      ),
      ...Array.from({length: 5}, (_, i) => since(`never${i}`, 200 + i, null)),
      ...Array.from({length: 8}, (_, i) =>
        since(`before${i}`, 9000 + i, START - 1),
      ),
    ]);
    expect(report.people).toMatchObject({
      treatment: 60,
      control: 68,
      robots: 11,
    });
  });

  test('shows no results when the split is off', () => {
    // Half of the control group is missing.
    const people = crowd(240, helped).filter(
      ({buckets}, i) => buckets[ID] < 5000 || i % 2,
    );
    const {report, text} = read(people);
    expect(report.split.ratioP).toBeLessThan(0.001);
    expect(report.verdict.verdict).toBe('distrust');
    expect(report.outcomes).toBeUndefined();
    expect(text).toContain("Don't trust this: the split is off");
    expect(text).toContain('Not shown: the split is off.');
  });

  test('the groups were different people before it started', () => {
    const people = crowd(200, steady).map(person =>
      person.buckets[ID] < 5000
        ? {
            ...person,
            sessions: person.sessions.filter(({at}) => at >= START - WEEK),
          }
        : person,
    );
    expect(read(people).report.split.problems.join()).toContain(
      'already differed before the start',
    );
  });

  test('a remote override on a running one leaves no two groups', () => {
    const running = {status: 'running', stopped_at: undefined};
    const flags = {flags: {MADE_UP: true}};
    expect(
      read(crowd(120, steady), running, flags).report.verdict.verdict,
    ).toBe('distrust');
    // Shipping the feature after the end is what an override is for.
    expect(read(crowd(120, steady), {}, flags).report.verdict.verdict).toBe(
      'unclear',
    );
  });

  test('gives no verdict and no results before one full week', () => {
    const at = (READ - 6 * DAY) * MINUTE;
    const {report, text} = read(crowd(200, helped), {
      status: 'running',
      stopped_at: undefined,
      started_at: at,
      steps: [{at, treatment: 50}],
    });
    expect(report.verdict.verdict).toBeNull();
    expect(report.outcomes).toBeUndefined();
    expect(text).toContain('No verdict yet.');
    expect(text).not.toMatch(/Better:|Worse:|Can't tell:/);
  });

  describe('the planned end', () => {
    const LOOK = 'A LOOK BEFORE THE END';
    const running = {status: 'running', stopped_at: undefined};
    const people = crowd(120, steady);
    const inDays = (days: number) => (READ + days * DAY) * MINUTE;
    const times = (text: string, part: string) => text.split(part).length - 1;

    test('read at the planned end, it is printed and nothing else is', () => {
      const {report, text} = read(people);
      expect(report.end).toMatchObject({early: false, why: null});
      expect(text).toContain('Planned end: 2027-02-27');
      expect(text).not.toContain(LOOK);
    });

    test('read before it, it says so in the setup and at the verdict', () => {
      const {report, text} = read(people, {
        ...running,
        planned_end_at: inDays(14),
      });
      expect(report.end.early).toBe(true);
      expect(times(text, LOOK)).toBe(2);
      expect(text.indexOf(LOOK)).toBeLessThan(text.indexOf('2. Is the split'));
      expect(text.lastIndexOf(LOOK)).toBeGreaterThan(
        text.indexOf('6. Verdict'),
      );
      expect(text.replace(/\s+/g, ' ')).toContain(
        'it was read on 2027-02-28 and is meant to run until 2027-03-14. The 5% error rate holds for one look at the planned end. Looking or stopping earlier raises it: five looks give about 15% false alarms.',
      );
    });

    test('stopped over a day before it is early for good', () => {
      const stopped = {stopped_at: inDays(-9), planned_end_at: inDays(-7)};
      const {report, text} = read(people, stopped);
      expect(report.end.why).toBe(
        'it was stopped on 2027-02-19 and was meant to run until 2027-02-21',
      );
      expect(times(text, LOOK)).toBe(2);
      expect(report.timeline.weeks).toBe(2);
    });

    test('stopped a few hours before it ran to the end, last week included', () => {
      const {report, text} = read(people, {
        planned_end_at: (START + 3 * WEEK) * MINUTE,
        stopped_at: (START + 3 * WEEK - 5 * 60) * MINUTE,
      });
      expect(report.end.early).toBe(false);
      expect(report.timeline.weeks).toBe(3);
      expect(text).not.toContain(LOOK);
    });

    test('everybody getting it before the end cuts it short as well', () => {
      const {report} = read(people, {
        treatment: 100,
        steps: [
          {at: START * MINUTE, treatment: 50},
          {at: (START + 2 * WEEK) * MINUTE, treatment: 100},
        ],
      });
      expect(report.end.early).toBe(true);
      expect(report.end.why).toContain('everybody got it on 2027-02-13');
    });

    test('running on past it changes nothing about the result', () => {
      const planned = {planned_end_at: (START + 2 * WEEK) * MINUTE};
      const onTime = {...planned, stopped_at: (START + 2 * WEEK) * MINUTE};
      const {report, text} = read(people, {...running, ...planned});
      expect(report.end.early).toBe(false);
      expect(report.timeline.weeks).toBe(2);
      expect(report.outcomes).toEqual(read(people, onTime).report.outcomes);
      expect(text).toContain('It ran on after its planned end.');
      expect(text).not.toContain(LOOK);
    });

    test('none on record is said, and a running one is still early', () => {
      const none = {planned_end_at: undefined};
      const {report, text} = read(people, none);
      expect(report.end).toMatchObject({planned: null, early: false});
      expect(text).toContain('Planned end: none on record');
      expect(text).toContain('No planned end is on record');
      expect(text).not.toContain(LOOK);
      expect(times(read(people, {...running, ...none}).text, LOOK)).toBe(2);
    });
  });

  test('under five people in a group is not calculated and not counted out', () => {
    const {report, text} = read(crowd(8, steady));
    expect(report.people).toMatchObject({treatment: '<5', control: '<5'});
    expect(report.outcomes?.every(({tooFew}) => tooFew)).toBe(true);
    expect(report.verdict.verdict).toBe('unclear');
    expect(text).toContain('a group has under 5 people');
  });

  test('leaves out and counts who changed group in a ramp', () => {
    const ramp = [0, 1, 2].map(i => ({
      at: (START + i * WEEK) * MINUTE,
      treatment: [10, 50, 90][i],
    }));
    const {report, text} = read(crowd(200, steady), {
      treatment: 90,
      steps: ramp,
    });
    expect(report.people).toMatchObject({
      treatment: 20,
      control: 20,
      moved: 160,
    });
    expect(text).toMatch(/160 {2}changed group when the share was raised/);
    // Raised after the last whole week: nobody moved within the time compared.
    const late = [
      {at: START * MINUTE, treatment: 50},
      {at: (READ - 10) * MINUTE, treatment: 90},
    ];
    expect(
      read(crowd(200, steady), {treatment: 90, steps: late}).report.people
        .moved,
    ).toBe(0);
  });

  test('stops comparing on the day everybody has it', () => {
    const {report} = read(crowd(200, steady), {
      treatment: 100,
      steps: [
        {at: START * MINUTE, treatment: 50},
        {at: (START + 2 * WEEK) * MINUTE, treatment: 100},
      ],
    });
    expect(report.timeline.weeks).toBe(2);
    expect(report.people).toMatchObject({
      treatment: 100,
      control: 100,
      moved: 0,
    });
    expect(report.timeline.notes.join()).toContain(
      'Everybody has had it since',
    );
  });

  describe('after the groups traded places', () => {
    const swapped = {swapped_at: (START + 2 * WEEK) * MINUTE};
    const hasIt = (bucket: number, week: number) =>
      inTreatment(bucket) === week < 2;

    test('compares each person with themselves', () => {
      const {report, text} = read(
        crowd(200, {
          before: 0.5,
          after: ({bucket, week}) => (hasIt(bucket, week) ? 0.8 : 0.4),
        }),
        swapped,
      );
      expect(report.timeline.design).toBe('swap');
      const [main] = report.outcomes ?? [];
      expect(main.estimate).toBeGreaterThan(0.25);
      expect(main.estimate).toBeLessThan(0.55);
      // Half of the change is the effect, for the interval as for the estimate.
      expect((main.lo + main.hi) / 2).toBeCloseTo(main.estimate, 1);
      expect(report.verdict.verdict).toBe('better');
      expect(text).toContain('each person compared with themselves');
    });

    test('a quieter second half for everybody is not an effect', () => {
      const {report} = read(
        crowd(200, {before: 0.6, after: ({week}) => (week < 2 ? 0.7 : 0.3)}),
        swapped,
      );
      expect(Math.abs(report.outcomes?.[0].estimate ?? 1)).toBeLessThan(0.1);
      expect(report.verdict.verdict).toBe('unclear');
    });

    test('compares the first period only while the second is under a week', () => {
      const {report} = read(crowd(200, steady), {
        swapped_at: (READ - 3 * DAY) * MINUTE,
      });
      expect(report.timeline).toMatchObject({design: 'split', weeks: 3});
      expect(report.timeline.notes.join()).toContain('traded places');
    });

    test('compares equally long periods, and says what it cut', () => {
      const {report, text} = read(crowd(200, steady), {
        swapped_at: (START + WEEK + 60) * MINUTE,
      });
      expect(report.timeline).toMatchObject({
        design: 'swap',
        weeks: 2,
        periods: [
          {from: START, weeks: 1},
          {from: START + WEEK + 60, weeks: 1},
        ],
      });
      expect(text.replace(/\s+/g, ' ')).toContain(
        'The periods were 1 and 2 whole weeks long. Only the first week of each is compared',
      );
    });

    test('its averages differ by the estimate, whatever the group sizes', () => {
      // A tenth has it first. Everybody logs far less in the second period.
      const {report} = read(
        crowd(200, {
          before: 0.5,
          after: ({bucket, week}) =>
            (week < 2 ? 0.8 : 0.2) + (bucket < 1000 === week < 2 ? 0.1 : 0),
        }),
        {
          ...swapped,
          treatment: 10,
          steps: [{at: START * MINUTE, treatment: 10}],
        },
      );
      expect(report.people).toMatchObject({treatment: 20, control: 180});
      const shown = report.outcomes?.filter(({fewDid}) => !fewDid) ?? [];
      expect(shown.map(({key}) => key)).toEqual([
        'weeks_logged',
        'sessions_per_week',
      ]);
      shown.forEach(result =>
        expect(result.with - result.without).toBeCloseTo(result.estimate, 9),
      );
    });
  });

  test('new accounts are a line of their own', () => {
    const joined = crowd(40, steady, 11).map((person, i) => ({
      ...person,
      id: `new${i}`,
      signup: START + DAY,
      sessions: person.sessions.filter(({at}) => at >= START + DAY),
    }));
    const {report} = read([...crowd(120, steady), ...joined]);
    expect(report.people).toMatchObject({
      treatment: 60,
      control: 60,
      quiet: 0,
    });
    expect(report.newcomers?.people).toEqual({treatment: 20, control: 20});
  });

  describe('with product events', () => {
    const event = (
      name: string,
      more: Record<string, unknown> = {},
    ): Event => ({
      event: name,
      at: START + WEEK,
      install: 'store',
      ...more,
    });

    test('adds the result among people who reached it, in both groups', () => {
      const people = crowd(200, helped).map((person, i) => ({
        ...person,
        events:
          i % 2
            ? []
            : [
                event('experiment_exposed', {experiment: ID, matches: true}),
                event('experiment_exposed', {experiment: 'another'}),
              ],
      }));
      const {report, text} = read(people);
      expect(report.people).toMatchObject({treatment: 100, control: 100});
      expect(report.exposed?.people).toEqual({treatment: 50, control: 50});
      expect(report.exposed?.estimate).toBeGreaterThan(0.2);
      expect(text).toContain('Only people who reached the place that differs');
      expect(text.replace(/\s+/g, ' ')).toContain(
        'Reaching it comes after the start, and only people who share usage data are known',
      );
    });

    test('a slower first drink counts against it', () => {
      const people = crowd(200, steady).map((person, i) => ({
        ...person,
        events: [
          event('logging_first_drink', {
            mode: 'live',
            seconds: (person.buckets[ID] < 5000 ? 30 : 10) + (i % 7),
          }),
        ],
      }));
      expect(read(people).report.verdict).toMatchObject({
        verdict: 'worse',
        reasons: ['A safety check went up: time to the first drink (seconds).'],
      });
    });

    test('says a check was not measured when there are none', () => {
      const {report, text} = read(crowd(120, steady));
      expect(
        report.safety?.filter(({notMeasured}) => notMeasured).map(c => c.key),
      ).toEqual(['first_drink', 'given_up']);
      expect(text).toContain('not measured, product events are off by default');
    });

    describe('that do not cover the whole time compared', () => {
      const people = crowd(200, steady).map((person, i) => ({
        ...person,
        events: [
          event('logging_first_drink', {
            seconds: (person.buckets[ID] < 5000 ? 30 : 10) + (i % 7),
          }),
          event('experiment_exposed', {experiment: ID, matches: false}),
          event('app_opened', {install: i < 20 ? 'internal' : 'store'}),
        ],
      }));
      const readWith = (events: Record<string, unknown>) =>
        read(people, {}, {events: {...dataOf([]).events, ...events}});

      test('nothing is worked out from a part of them', () => {
        const {report, text} = readWith({since: START + 1});
        expect(
          report.safety?.filter(c => c.notMeasured).map(c => c.notMeasured),
        ).toEqual(['partial', 'partial']);
        expect(report.exposed).toBeNull();
        expect(report.people.testers).toBe(0);
        expect(report.verdict.verdict).toBe('unclear');
        const flat = text.replace(/\s+/g, ' ');
        expect(flat).toContain(
          'Product events were read back to 2027-01-30 only, after the start',
        );
        expect(flat).not.toContain('off by default');
      });

      test('events that were not pulled are not events that are off', () => {
        const {report, text} = readWith({source: null, since: null});
        expect(
          report.safety?.filter(c => c.notMeasured).map(c => c.notMeasured),
        ).toEqual(['notPulled', 'notPulled']);
        expect(text).toContain('not measured, events were not pulled');
        expect(text).not.toContain('off by default');
      });

      test('events from the very start on are enough', () => {
        const {report} = readWith({since: START});
        expect(report.people.testers).toBe(20);
        // Every exposure above says that the app and the server disagree.
        expect(report.verdict.verdict).toBe('distrust');
      });
    });

    test('leaves out and counts people seen on a test build', () => {
      const people = crowd(200, steady).map((person, i) => ({
        ...person,
        events: i < 20 ? [event('app_opened', {install: 'internal'})] : [],
      }));
      const {report, text} = read(people);
      expect(report.people.testers).toBe(20);
      expect(text.replace(/\s+/g, ' ')).toContain(
        'Test builds are known from events sent since the start',
      );
    });

    test('the app and the server disagree about too many groups', () => {
      const people = crowd(200, steady).map((person, i) => ({
        ...person,
        events: [
          event('experiment_exposed', {experiment: ID, matches: i % 5 !== 0}),
        ],
      }));
      expect(read(people).report.verdict.verdict).toBe('distrust');
    });
  });

  test('asks for a new pull when the ids have no groups', () => {
    expect(() => read(crowd(120, steady), {id: 'another_id'})).toThrow(
      '--experiment-id another_id',
    );
  });
});
