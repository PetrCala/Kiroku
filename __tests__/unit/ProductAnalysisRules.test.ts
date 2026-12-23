/**
 * @jest-environment node
 */

/**
 * Guards how `scripts/product-analysis.mjs` decides whom to leave out. The real
 * rules are private and not in this repository, so every rule here is invented
 * and says nothing about them. Keep it that way.
 */

import {spawnSync} from 'child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'fs';
import {tmpdir} from 'os';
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
    ${load('rules', join(FOLDER, 'rules.mjs'))}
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

type Condition = Record<string, unknown>;
type Rule = {all?: unknown; any?: unknown; again?: unknown};
type Rules = {format: unknown; rules: Record<string, Rule | undefined>};

/** Rules nobody would mistake for real ones. */
const invented = (): Rules => ({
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
});

let base = '';
beforeEach(() => {
  base = realpathSync(mkdtempSync(join(tmpdir(), 'analysis-rules-')));
});
afterEach(() => {
  rmSync(base, {recursive: true, force: true});
});

describe('product analysis: the engine behind the rules', () => {
  const answers = (cases: Array<[Condition, unknown]>) =>
    run<boolean[]>(
      `console.log(JSON.stringify(input.cases.map(([condition, value]) => {
         const {robot} = rules.compileRules({...input.rules, rules: {
           ...input.rules.rules, robot: {all: [condition]}}});
         return robot.fits({[condition.fact]: value ?? undefined});
       })));`,
      {cases, rules: invented()},
    );

  test('every operator, at its edges', () => {
    const [monday, tuesday] = ['2031-03-03', '2031-03-04'];
    const midnight = Date.UTC(2031, 2, 4);
    const cases: Array<[Condition, unknown, boolean]> = [
      [{fact: 'admin', is: true}, true, true],
      [{fact: 'admin', is: true}, false, false],
      [{fact: 'admin', is: false}, false, true],
      [{fact: 'signedUp', from: tuesday}, midnight, true],
      [{fact: 'signedUp', from: tuesday}, midnight - 1, false],
      [{fact: 'signedUp', before: tuesday}, midnight - 1, true],
      [{fact: 'signedUp', before: tuesday}, midnight, false],
      [{fact: 'signedUp', before: monday}, midnight - 1, false],
      [{fact: 'sessions', under: 7}, 6, true],
      [{fact: 'sessions', under: 7}, 7, false],
      [{fact: 'sessions', under: 7}, 0, true],
      [{fact: 'heardFor', atLeast: 7.5}, 7.5, true],
      [{fact: 'heardFor', atLeast: 7.5}, 7.49, false],
      [{fact: 'timezone', isOneOf: ['Antarctica/Troll']}, 'Antarctica', false],
      [
        {fact: 'timezone', isOneOf: ['Mars/Base', 'Antarctica/Troll']},
        'Antarctica/Troll',
        true,
      ],
      // Only what the pull puts in lowercase is compared that way.
      [{fact: 'timezone', startsWith: ['Antarctica/']}, 'antarctica/x', false],
      [{fact: 'timezone', startsWith: ['Antarctica/']}, 'Antarctica/x', true],
      [{fact: 'displayName', startsWith: ['jam']}, 'jamboree', true],
      [{fact: 'displayName', startsWith: ['jam']}, 'pyjama', false],
      [{fact: 'displayName', contains: ['toast', 'jam']}, 'pyjama', true],
      [{fact: 'displayName', contains: ['toast']}, 'pyjama', false],
      [{fact: 'addressName', hasWord: ['jam']}, 'jam', true],
      [{fact: 'addressName', hasWord: ['jam']}, 'x.jam', true],
      [{fact: 'addressName', hasWord: ['jam']}, 'jam7', true],
      [{fact: 'addressName', hasWord: ['jam']}, 'žjam', true],
      [{fact: 'addressName', hasWord: ['jam']}, 'pyjama', false],
      [{fact: 'addressName', hasWord: ['jam']}, 'jamx+jam_y', true],
      [{fact: 'addressDomain', isOneOf: ['jam.example']}, 'jam.example', true],
      [
        {fact: 'providers', onlyOf: ['carrier-pigeon', 'telegraph']},
        ['telegraph', 'telegraph'],
        true,
      ],
      [
        {fact: 'providers', onlyOf: ['carrier-pigeon']},
        ['carrier-pigeon', 'telegraph'],
        false,
      ],
      [
        {fact: 'providers', anyOf: ['carrier-pigeon']},
        ['carrier-pigeon', 'telegraph'],
        true,
      ],
      [{fact: 'providers', anyOf: ['carrier-pigeon']}, ['telegraph'], false],
    ];
    expect(
      answers(cases.map(([condition, value]) => [condition, value])),
    ).toEqual(cases.map(([, , fits]) => fits));
    // Turned around, each gives the other answer.
    expect(
      answers(
        cases.map(([condition, value]) => [{...condition, not: true}, value]),
      ),
    ).toEqual(cases.map(([, , fits]) => !fits));
  });

  test('what is not known never fits, turned around or not', () => {
    const cases: Array<[Condition, unknown]> = [
      [{fact: 'timezone', isOneOf: ['Antarctica/Troll']}, null],
      [{fact: 'timezone', isOneOf: ['Antarctica/Troll']}, ''],
      [{fact: 'providers', onlyOf: ['carrier-pigeon']}, []],
      [{fact: 'signedUp', before: '2031-03-04'}, null],
    ];
    expect(
      answers([
        ...cases,
        ...cases.map(([condition, value]): [Condition, unknown] => [
          {...condition, not: true},
          value,
        ]),
      ]),
    ).toEqual(Array(8).fill(false));
  });

  test('"all" needs every condition and "any" needs one', () => {
    const conditions = [
      {fact: 'admin', is: true},
      {fact: 'sessions', atLeast: 100},
    ];
    expect(
      run<boolean[][]>(
        `const {robot, robotSecond} = rules.compileRules({format: 1, rules: {
           ...input.rules.rules, robot: {all: input.conditions},
           robotSecond: {any: input.conditions}}});
         console.log(JSON.stringify(input.facts.map(facts =>
           [robot.fits(facts), robotSecond.fits(facts)])));`,
        {
          rules: invented(),
          conditions,
          facts: [
            {admin: true, sessions: 100},
            {admin: true, sessions: 99},
            {admin: false, sessions: 99},
          ],
        },
      ),
    ).toEqual([
      [true, true],
      [false, true],
      [false, false],
    ]);
  });

  test('a rule asked again gives the moment from which somebody counts', () => {
    const at = (...minutes: number[]) => minutes.map(minute => ({at: minute}));
    const from = (more: Rules, sessions: Array<{at: number}>, facts = {}) =>
      run<{from: number | null | 'always'}>(
        `const compiled = rules.compileRules(input.rules);
         const from = rules.countsFrom(compiled, input.facts,
           {signup: 100, sessions: input.sessions});
         console.log(JSON.stringify({from: from === undefined ? 'always' : from}));`,
        {
          rules: more,
          sessions,
          facts: {providers: ['carrier-pigeon'], ...facts},
        },
      ).from;
    // Under three sessions fits, so it's the third that settles it.
    expect(from(invented(), at(110, 120, 130, 140))).toBe(130);
    expect(from(invented(), at(110, 120))).toBeNull();
    expect(from(invented(), [])).toBeNull();
    expect(from(invented(), at(110), {providers: ['telegraph']})).toBe(
      'always',
    );
    // The time heard of goes by the sessions known at that moment.
    const patient = invented();
    patient.rules.test = {
      again: true,
      any: [{fact: 'heardFor', atLeast: 25, not: true}],
    };
    expect(from(patient, at(90, 110, 124, 125, 300))).toBe(125);
    // Without "again" the answer of the pull holds for any time.
    const once = invented();
    delete once.rules.test?.again;
    expect(from(once, at(110))).toBe('always');
  });
});

describe('product analysis: rules that cannot be used', () => {
  const withRule = (name: string, rule: unknown): unknown => ({
    ...invented(),
    rules: {...invented().rules, [name]: rule},
  });
  const withCondition = (condition: unknown) =>
    withRule('test', {
      any: [{fact: 'addressName', hasWord: ['marmalade']}, condition],
    });

  const broken: Array<[string, unknown, string]> = [
    ['nothing at all', null, 'They need'],
    ['a list', [], 'They need'],
    ['another format', {...invented(), format: 2}, 'They need'],
    ['no rules', {format: 1}, 'They need'],
    [
      'a rule missing',
      withRule('robotSecond', undefined),
      'robotSecond is missing',
    ],
    ['a rule that is a word', withRule('test', 'marmalade'), 'test is missing'],
    [
      'a rule nobody asks for',
      withRule('robotThird', {}),
      'there is more in them',
    ],
    [
      'something beside the rules',
      {...invented(), note: 'x'},
      'there is more in them',
    ],
    [
      'a rule with no conditions',
      withRule('robot', {all: []}),
      'robot has no conditions',
    ],
    ['a rule that is empty', withRule('robot', {}), 'robot needs either'],
    [
      'a rule with both kinds',
      withRule('robot', {all: [{fact: 'admin', is: true}], any: []}),
      'robot needs either',
    ],
    [
      'an "again" that is a word',
      withRule('robot', {all: [{fact: 'admin', is: true}], again: 'yes'}),
      'robot has an "again"',
    ],
    [
      'a condition that is a word',
      withCondition('marmalade'),
      'condition 2 of test is not',
    ],
    [
      'a fact nobody knows',
      withCondition({fact: 'shoeSize', under: 40}),
      'condition 2 of test asks about no known fact',
    ],
    [
      'a fact every object has',
      withCondition({fact: 'constructor', is: true}),
      'asks about no known fact',
    ],
    [
      'an operator nobody knows',
      withCondition({fact: 'timezone', matches: 'Antarctica/.*'}),
      'needs exactly one operator',
    ],
    [
      'an operator for another kind of fact',
      withCondition({fact: 'timezone', under: 3}),
      'needs exactly one operator',
    ],
    [
      'no operator',
      withCondition({fact: 'timezone'}),
      'needs exactly one operator',
    ],
    [
      'two operators',
      withCondition({fact: 'sessions', under: 9, atLeast: 2}),
      'needs exactly one operator',
    ],
    [
      'an empty list',
      withCondition({fact: 'timezone', isOneOf: []}),
      "has a value that isOneOf can't take",
    ],
    [
      'an empty text',
      withCondition({fact: 'timezone', contains: ['Troll', ' ']}),
      "has a value that contains can't take",
    ],
    [
      'a text where a list belongs',
      withCondition({fact: 'timezone', isOneOf: 'Antarctica/Troll'}),
      "has a value that isOneOf can't take",
    ],
    [
      'a word with a dot',
      withCondition({fact: 'displayName', hasWord: ['mar.malade']}),
      "has a value that hasWord can't take",
    ],
    [
      'capital letters that can never fit',
      withCondition({fact: 'displayName', contains: ['Marmalade']}),
      'has a value with capital letters',
    ],
    [
      'a day that does not exist',
      withCondition({fact: 'signedUp', from: '2031-02-30'}),
      "has a value that from can't take",
    ],
    [
      'a number that is a text',
      withCondition({fact: 'sessions', under: '3'}),
      "has a value that under can't take",
    ],
    [
      'a number nothing is under',
      withCondition({fact: 'sessions', under: 0}),
      "has a value that under can't take",
    ],
    [
      'a "not" that is a word',
      withCondition({fact: 'admin', is: true, not: 'no'}),
      'has a "not"',
    ],
  ];

  test('stop everything before a single read, and say what is wrong', () => {
    const results = run<Array<{message: string; reads: number}>>(
      `const results = [];
       for (const broken of input) {
         let reads = 0;
         const request = async () => { reads += 1; return null; };
         const message = await main.collect(request, {env: 'prod', now: 1, rules: broken})
           .then(() => 'carried on', error => error.message);
         results.push({message, reads});
       }
       console.log(JSON.stringify(results));`,
      broken.map(([, rules]) => rules),
    );
    results.forEach(({message, reads}, i) => {
      const [what, , says] = broken[i];
      expect([what, message]).toEqual([what, expect.stringContaining(says)]);
      expect(message).toMatch(/^Refused, and nothing was read/);
      // The file is private and the message may be pasted anywhere.
      expect(message).not.toMatch(/marmalade|troll|pigeon|shoeSize/i);
      expect([what, reads]).toEqual([what, 0]);
    });
  });

  test('and so do no rules', () => {
    expect(
      run<{message: string; reads: number}>(
        `let reads = 0;
         const message = await main.collect(async () => { reads += 1; },
           {env: 'prod', now: 1}).then(() => 'carried on', error => error.message);
         console.log(JSON.stringify({message, reads}));`,
      ),
    ).toEqual({
      message: expect.stringMatching(/^Refused/) as string,
      reads: 0,
    });
  });
});

describe('product analysis: where the rules come from', () => {
  const write = (name: string, text: string) => {
    const file = join(base, name);
    writeFileSync(file, text);
    return file;
  };
  const load = (asked: string | null, variable: string | null = null) =>
    run<Rules & {error?: string}>(
      `let result;
       try {
         result = rules.loadRules(input.asked ?? undefined,
           input.variable === null ? {} : {PRODUCT_ANALYSIS_RULES: input.variable});
       } catch (error) { result = {error: error.message}; }
       console.log(JSON.stringify(result));`,
      {asked, variable},
    );

  test('from the flag or the variable, and the flag wins', () => {
    const file = write('rules.json', JSON.stringify(invented(), null, 2));
    const missing = join(base, 'missing.json');
    expect(load(file)).toEqual(invented());
    expect(load(null, file)).toEqual(invented());
    expect(load(file, missing)).toEqual(invented());
    expect(load(missing, file).error).toContain('There is no file to read');
  });

  test('without either it says whom to ask', () => {
    [load(null), load(null, '')].forEach(({error}) => {
      expect(error).toContain('this repository is public');
      expect(error).toContain('Ask Petr');
      expect(error).toContain('--rules <file>');
      expect(error).toContain('PRODUCT_ANALYSIS_RULES');
    });
  });

  test.each([
    ['is not JSON', '{"format": 1, marmalade', 'is not JSON'],
    ['is empty', '', 'is not JSON'],
    [
      // The first one would be gone without a word.
      'has a rule twice',
      JSON.stringify(invented()).replace(
        '"robot":',
        '"robot":{"any":[{"fact":"admin","is":true}]},"robot":',
      ),
      'has a name twice',
    ],
    ['has a rule missing', '{"format": 1, "rules": {}}', 'robot is missing'],
  ])('refuses a file that %s', (_, text, says) => {
    const {error} = load(write('rules.json', text));
    expect(error).toMatch(/^Refused, and nothing was read/);
    expect(error).toContain(says);
    expect(error).not.toContain('marmalade');
  });

  test('refuses a folder', () => {
    expect(load(base).error).toContain('There is no file to read');
  });

  describe('on the command line', () => {
    /** Runs `pull` with a gcloud that only leaves a note that it was asked. */
    const pull = (args: string[], variable?: string) => {
      const note = join(base, 'asked');
      const bin = join(base, 'bin');
      mkdirSync(bin, {recursive: true});
      writeFileSync(
        join(bin, 'gcloud'),
        `#!/bin/sh\ntouch '${note}'\nexit 1\n`,
      );
      chmodSync(join(bin, 'gcloud'), 0o755);
      const child = spawnSync(process.execPath, [SCRIPT, 'pull', ...args], {
        encoding: 'utf8',
        env: {
          NODE_ENV: 'test',
          PATH: `${bin}:/usr/bin:/bin`,
          HOME: base,
          TMPDIR: base,
          ...(variable && {PRODUCT_ANALYSIS_RULES: variable}),
        },
      });
      return {
        status: child.status,
        refused: child.stderr.startsWith('Refused, and nothing was read'),
        askedForAccess: existsSync(note),
      };
    };

    test('pull stops before it asks for access', () => {
      const stopped = {status: 1, refused: true, askedForAccess: false};
      expect(pull([])).toEqual(stopped);
      expect(pull(['--rules', join(base, 'missing.json')])).toEqual(stopped);
      const bad = write('bad.json', '{"format": 1, "rules": {}}');
      expect(pull(['--rules', bad])).toEqual(stopped);
      expect(pull([], bad)).toEqual(stopped);
    });

    test('and goes on with rules given either way', () => {
      const file = write('rules.json', JSON.stringify(invented()));
      const wentOn = {status: 1, refused: false, askedForAccess: true};
      expect(pull(['--rules', file])).toEqual(wentOn);
      rmSync(join(base, 'asked'));
      expect(pull([], file)).toEqual(wentOn);
    });
  });
});
