/**
 * @jest-environment node
 */

/**
 * Guards the statistics of `scripts/product-analysis.mjs` against R 4.5.1. The
 * R call that gave each expected value is beside it. The script is an ESM
 * `.mjs` outside the Jest transform, so it runs in a child process.
 */

import {spawnSync} from 'child_process';
import {join} from 'path';
import {pathToFileURL} from 'url';

const FOLDER = join(__dirname, '..', '..', 'scripts', 'product-analysis');

/** Runs `body` in a child process with a module's exports as `lib`. */
function run<T>(file: string, body: string): T {
  const code = `
    import * as lib from ${JSON.stringify(pathToFileURL(join(FOLDER, file)).href)};
    ${body}
  `;
  const child = spawnSync(
    process.execPath,
    ['--input-type=module', '-e', code],
    {encoding: 'utf8'},
  );
  if (child.status !== 0) {
    throw new Error(child.stderr);
  }
  return JSON.parse(child.stdout) as T;
}

/** Two made-up groups: `y` is the outcome, `x` the same people's past. */
const DATA = `
  const yT = [0, 0, 1, 3, 4, 2, 0, 7, 1, 2, 5, 0];
  const xT = [1, 0, 2, 3, 3, 1, 0, 6, 2, 2, 4, 1];
  const yC = [0, 1, 0, 2, 0, 3, 1, 0, 4, 0, 1, 0];
  const xC = [1, 2, 0, 2, 1, 4, 1, 0, 3, 0, 2, 1];
  const first = [1, 0.5, 0, 2, 1.5, -0.5, 1, 0, 0.5, 1];
  const second = [0, -1, 0.5, -1.5, 0, -0.5, -1, 0.5];
`;

/** `[JavaScript, what R says, the R call]`. */
const REFERENCES: Array<[string, number | number[], string]> = [
  // Distributions
  ['lib.normalQuantile(0.975)', 1.95996398454005, 'qnorm(.975)'],
  ['lib.normalQuantile(1e-6)', -4.7534243088229, 'qnorm(1e-6)'],
  ['lib.normalCdf(-3.5)', 0.000232629079035525, 'pnorm(-3.5)'],
  ['lib.normalCdf(1.234)', 0.891398547878476, 'pnorm(1.234)'],
  [
    'lib.normalUpper(37)',
    5.725571222524577e-300,
    'pnorm(37, lower.tail = FALSE)',
  ],
  ['lib.normalUpper(Infinity)', 0, 'pnorm(Inf, lower.tail = FALSE)'],
  ['lib.tQuantile(0.975, 3)', 3.18244630528371, 'qt(.975, 3)'],
  ['lib.tQuantile(0.975, 10.5)', 2.21384029291879, 'qt(.975, 10.5)'],
  ['lib.tQuantile(0.975, 117)', 1.9804475986834, 'qt(.975, 117)'],
  ['lib.tCdf(-2.1, 7.3)', 0.0361233567124267, 'pt(-2.1, 7.3)'],
  ['lib.tCdf(1.3, 48)', 0.9000954291685208, 'pt(1.3, 48)'],
  [
    'lib.chiSquareUpper(10.83, 1)',
    9.98686379180259e-4,
    'pchisq(10.83, 1, lower.tail = FALSE)',
  ],
  [
    'lib.chiSquareUpper(25, 2)',
    3.72665317207867e-6,
    'pchisq(25, 2, lower.tail = FALSE)',
  ],
  [
    'lib.noncentralTUpper(2.01, 48, 2.8)',
    0.78355273566282,
    '1 - pt(2.01, 48, ncp = 2.8)',
  ],
  // What a test can find
  [
    '[25, 50, 100].map(n => lib.detectableMeans({n1: n, n2: n, sd: 1}))',
    [0.808708759074686, 0.565882935078881, 0.398138624874291],
    'power.t.test(n = n, sd = 1, power = .8, tol = 1e-12)$delta',
  ],
  [
    '[25, 50, 100].map(n => lib.detectablePaired({n, sd: 1}))',
    [0.584027357005697, 0.404183492213754, 0.282912978425519],
    'power.t.test(n = n, sd = 1, power = .8, type = "paired", tol = 1e-12)$delta',
  ],
  [
    'lib.detectableMeans({n1: 12, n2: 90, sd: 1})',
    0.869357149462929,
    'uniroot(function(d) pt(qt(.975, 100), 100, d / sqrt(1/12 + 1/90), lower.tail = FALSE) - .8, c(.1, 3), tol = 1e-13)$root',
  ],
  [
    '[25, 50, 100].map(n => lib.detectableShare({n1: n, n2: n, p1: 0.5}))',
    [0.860861268030395, 0.766830178952483, 0.693225150930012],
    'power.prop.test(n = n, p1 = .5, power = .8, tol = 1e-12)$p2',
  ],
  [
    '[25, 50, 100].map(n => lib.detectableShare({n1: n, n2: n, p1: 0.2}))',
    [0.577207815441272, 0.460415708370024, 0.378596467439715],
    'power.prop.test(n = n, p1 = .2, power = .8, tol = 1e-12)$p2',
  ],
  [
    'lib.powerShares({n1: 60, n2: 60, p1: 0.55, p2: 0.7})',
    0.395073184276381,
    'power.prop.test(n = 60, p1 = .55, p2 = .7)$power',
  ],
  [
    'lib.sampleSizeMeans({delta: 0.5, sd: 1})',
    63.7657637248438,
    'power.t.test(delta = .5, sd = 1, power = .8, tol = 1e-12)$n',
  ],
  [
    'lib.sampleSizePaired({delta: 0.5, sd: 1})',
    33.3672039788041,
    'power.t.test(delta = .5, sd = 1, power = .8, type = "paired", tol = 1e-12)$n',
  ],
  [
    'lib.sampleSizeShares({p1: 0.5, p2: 0.6})',
    387.338516699036,
    'power.prop.test(p1 = .5, p2 = .6, power = .8, tol = 1e-12)$n',
  ],
  // Two groups
  [
    '(({lo, hi, df}) => [lo, hi, df])(lib.welch(yT, yC))',
    [-0.521169435198843, 2.68783610186551, 17.8809686904323],
    't.test(yT, yC)[c("conf.int", "parameter")]',
  ],
  [
    '(({lo, hi, df}) => [lo, hi, df])(lib.welch(yT, yC.slice(0, 7)))',
    [-0.581366510147955, 2.748033176814622, 16.840258219385],
    't.test(yT, yC[1:7])[c("conf.int", "parameter")]',
  ],
  [
    '(({lo, hi}) => [lo, hi])(lib.wilson(3, 17))',
    [0.06191126637621, 0.410294585688341],
    'prop.test(3, 17, correct = FALSE)$conf.int',
  ],
  [
    '(({lo, hi}) => [lo, hi])(lib.newcombe(56, 70, 48, 80))',
    [0.052431472402365, 0.333872654036906],
    // Also the worked example in Newcombe (1998): 0.0524 to 0.3339.
    'DescTools::BinomDiffCI(56, 70, 48, 80, method = "score")',
  ],
  [
    '(({lo, hi}) => [lo, hi])(lib.newcombe(0, 10, 0, 12))',
    [-0.242494006655241, 0.277532799862889],
    'DescTools::BinomDiffCI(0, 10, 0, 12, method = "score")',
  ],
  // CUPED. With groups of one size the estimate is that of a regression.
  [
    'lib.cuped({yT, xT, yC, xC}).estimate',
    0.32190635451505,
    'coef(lm(c(yT, yC) ~ rep(1:0, each = 12) + c(xT, xC)))[2]',
  ],
  // adj <- function(yt, xt, yc, xc) {
  //   nt <- length(yt); nc <- length(yc); N <- nt + nc
  //   vx <- var(xt)/nt + var(xc)/nc; gx <- mean(xt) - mean(xc)
  //   th <- (cov(yt, xt)/nt + cov(yc, xc)/nc) / vx
  //   vt <- var(yt - th*xt); vc <- var(yc - th*xc)
  //   vth <- (vt*var(xt)/(nt^2*(nt-1)) + vc*var(xc)/(nc^2*(nc-1))) / vx^2
  //   c(th, mean(yt) - mean(yc) - th*gx,
  //     sqrt((vt/nt + vc/nc) * (N-2)/(N-3) + gx^2*vth),
  //     (vt/nt + vc/nc)^2 / ((vt/nt)^2/(nt-1) + (vc/nc)^2/(nc-1)) - 1,
  //     1 - (vt/nt + vc/nc) / (var(yt)/nt + var(yc)/nc)) }
  [
    '(r => [r.theta, r.estimate, r.se, r.df, r.reduction])(lib.cuped({yT, xT, yC: yC.slice(0, 7), xC: xC.slice(0, 7)}))',
    [
      1.041171898035221, 0.550352480767684, 0.33209214216797,
      15.416934307407182, 0.838163769359849,
    ],
    'adj(yT, xT, yC[1:7], xC[1:7])',
  ],
  // The split
  [
    '(({chiSquare, p}) => [chiSquare, p])(lib.sampleRatio([70, 50], [50, 50]))',
    [3.3333333333333335, 0.0678891548618294],
    'chisq.test(c(70, 50), p = c(.5, .5))',
  ],
  [
    'lib.sampleRatio([9, 46, 65], [10, 40, 50]).p',
    0.53526142851899,
    'chisq.test(c(9, 46, 65), p = c(.1, .4, .5))$p.value',
  ],
  // Trading places
  [
    '(r => [r.estimate, r.lo, r.hi, r.df, r.period])(lib.crossover(first, second))',
    [0.5375, 0.159887017618785, 0.915112982381215, 15.2203614601494, 0.1625],
    't.test(first, second): half the difference, half the interval; the mean of the two means',
  ],
  // Gelman and Carlin's retrodesign, with integrate() for the average:
  // z <- qt(.975, df); hi <- 1 - pt(z - A/s, df); lo <- pt(-z - A/s, df)
  // c(hi + lo, lo / (hi + lo), (integrate(function(t) (A + s*t) * dt(t, df), z - A/s, Inf)$value +
  //   integrate(function(t) -(A + s*t) * dt(t, df), -Inf, -z - A/s)$value) / (hi + lo) / A)
  [
    '(r => [r.power, r.typeS, r.typeM])(lib.retrodesign({effect: 0.5, se: 1, df: 40}))',
    [0.0759477069452505, 0.1039398135900192, 4.9727190806158355],
    'A <- .5; s <- 1; df <- 40',
  ],
  [
    '(r => [r.power, r.typeS, r.typeM])(lib.retrodesign({effect: 2.8, se: 1, df: 100}))',
    [0.79179126590609, 3.74991394638278e-6, 1.13053875855198],
    'A <- 2.8; s <- 1; df <- 100',
  ],
];

describe('product analysis: statistics', () => {
  const found = run<Array<number | number[]>>(
    'stats.mjs',
    `${DATA} console.log(JSON.stringify([${REFERENCES.map(([js]) => js).join(',')}]));`,
  );

  test.each(REFERENCES.map(([js, expected, r], i) => ({js, expected, r, i})))(
    'agrees with R: $r',
    ({expected, i}) => {
      const wanted = [expected].flat();
      const got = [found[i]].flat();
      expect(got).toHaveLength(wanted.length);
      wanted.forEach((value, k) => {
        // Nine digits, whatever the size of the number.
        expect(Math.abs(got[k] - value)).toBeLessThanOrEqual(
          1e-9 * Math.abs(value),
        );
      });
    },
  );

  test('the 17% power of docs/experiments.md 5 overstates two and a half times', () => {
    const {power, typeM} = run<{power: number; typeM: number}>(
      'stats.mjs',
      'console.log(JSON.stringify(lib.retrodesign({effect: 1, se: 1, df: 1e5})));',
    );
    expect(power).toBeCloseTo(0.17, 2);
    expect(typeM).toBeCloseTo(2.5, 1);
  });

  describe('permutation test', () => {
    type Test = {p: number; pHigher: number; lo: number; hi: number};
    const test1 = (args: string) =>
      run<Test>(
        'stats.mjs',
        `${DATA} console.log(JSON.stringify(lib.permutationTest(${args})));`,
      );

    test('comes close to counting every relabelling', () => {
      // z <- c(4,0,7,3,5, 0,1,0,2,1,3)
      // st <- function(i) { a <- z[i]; b <- z[-i]
      //   (mean(a) - mean(b)) / sqrt(var(a)/length(a) + var(b)/length(b)) }
      // mean(apply(combn(11, 5), 2, st) >= st(1:5) - 1e-9)
      const {p, pHigher} = test1(
        '{yT: [4, 0, 7, 3, 5], yC: [0, 1, 0, 2, 1, 3], rounds: 100000}',
      );
      expect(pHigher).toBeCloseTo(0.0411255411255411, 2);
      expect(p).toBeCloseTo(2 * 0.0411255411255411, 2);
    });

    test('gives the same answer every time', () => {
      const args = '{yT, yC, xT, xC, rounds: 500}';
      expect(test1(args)).toEqual(test1(args));
    });

    test('leaves zero out of the interval exactly when p is under 5%', () => {
      const results = run<Test[]>(
        'stats.mjs',
        `${DATA} console.log(JSON.stringify([0, 0.5, 1, 1.5, 2, 3].map(more =>
          lib.permutationTest({yT: yT.map(v => v + more), yC, xT, xC, rounds: 2000}))));`,
      );
      results.forEach(({p, lo, hi}) => expect(lo > 0 || hi < 0).toBe(p < 0.05));
      expect(new Set(results.map(({p}) => p < 0.05)).size).toBe(2);
    });

    test('agrees with p on yes or no as well, where many relabellings tie', () => {
      const results = run<Test[]>(
        'stats.mjs',
        `const random = lib.randomFrom(3);
         const draw = (n, share) =>
           Array.from({length: n}, () => (random() < share ? 1 : 0));
         console.log(JSON.stringify(Array.from({length: 200}, () =>
           lib.permutationTest({
             yT: draw(20, 0.7), yC: draw(16, 0.35), rounds: 1500}))));`,
      ).filter(({lo}) => lo !== null);
      const apart = results.filter(({lo, hi}) => lo > 0 || hi < 0);
      expect(apart).toEqual(results.filter(({p}) => p <= 0.05));
      expect(apart.length).toBeGreaterThan(50);
      expect(apart.length).toBeLessThan(results.length - 50);
      expect(results.some(({lo}) => lo === 0)).toBe(true);
    });

    test('has no interval when nobody differs from anybody', () => {
      const result = test1('{yT: [0, 0, 0, 0, 0], yC: [0, 0, 0, 0, 0, 0]}');
      expect(result).toMatchObject({p: 1, lo: null, hi: null});
    });
  });

  /**
   * A short version of simulate.mjs, which has the full tables. The people are
   * made up: many zeros, a long tail. With 500 experiments a rate of 5% comes
   * out between 2% and 8%, and the fixed seed makes it the same every time.
   */
  describe('on made-up drinking logs', () => {
    type Row = {
      rejects: number;
      covers: number;
      biasZ: number;
      varianceLeft: number | null;
    };
    const results = run<Record<string, Record<string, Row>>>(
      'simulate.mjs',
      `const shared = {runs: 500, rounds: 199};
       console.log(JSON.stringify({
         even: lib.simulateSplit({...shared, sizes: [40, 40]}),
         lopsided: lib.simulateSplit({...shared, sizes: [20, 200]}),
         swap: lib.simulateSwap({...shared, sizes: [40, 40]}),
       }));`,
    );
    const rows = Object.entries(results).flatMap(([design, outcomes]) =>
      Object.entries(outcomes).map(([outcome, row]) => ({
        design,
        outcome,
        row,
      })),
    );

    test.each(rows)(
      '$design, $outcome: right error rate, coverage and average',
      ({outcome, row}) => {
        if (outcome !== 'stillRaw') {
          expect(row.rejects).toBeGreaterThan(0.015);
          expect(row.rejects).toBeLessThan(0.08);
        }
        expect(row.covers).toBeGreaterThan(0.92);
        expect(Math.abs(row.biasZ)).toBeLessThan(3);
      },
    );

    describe('the verdict of whole readouts', () => {
      type Verdicts = {lift: number} & Record<
        'better' | 'worse' | 'unclear' | 'distrust',
        number
      >;
      const [nothing, some, much, drinkMore, both, quarter] = run<Verdicts[]>(
        'simulate.mjs',
        `console.log(JSON.stringify(
           [[100, 1, 1], [100, 1.5, 1], [100, 2, 1], [100, 1, 1.5],
            [100, 2, 1.5], [30, 2, 1.25]].map(
             ([size, logs, drinks]) => lib.simulateVerdicts(
               {runs: 80, rounds: 199, sizes: [size, size], logs, drinks}))));`,
      );

      test('nothing changed: hardly ever better or worse', () => {
        expect(nothing.better).toBeLessThan(0.08);
        expect(nothing.worse).toBeLessThan(0.12);
      });

      test('more of the same evenings logged: better, the more the surer', () => {
        expect(some.lift).toBeGreaterThan(0.08);
        expect(some.better).toBeGreaterThan(nothing.better + 0.2);
        expect(much.better).toBeGreaterThan(some.better);
        expect(much.better).toBeGreaterThan(0.5);
        expect(much.worse).toBeLessThan(0.1);
      });

      test('more drinks a night is not better, logged better or not', () => {
        [drinkMore, both].forEach(result => {
          expect(result.better).toBeLessThan(0.05);
          expect(result.worse).toBeGreaterThan(0.8);
        });
        expect(both.lift).toBeGreaterThan(0.15);
      });

      // Small groups and a rise of just a quarter: the check misses most of
      // them, and what it misses must read "can't tell". Nearly half would be
      // "better" without the rule that a quarter has to be ruled out.
      test('a rise the check misses is seldom called better', () => {
        expect(quarter.lift).toBeGreaterThan(0.1);
        expect(quarter.worse).toBeLessThan(0.6);
        expect(quarter.better).toBeLessThan(0.2);
        expect(quarter.unclear).toBeGreaterThan(0.4);
      });
    });

    test('the adjustment makes the estimate more precise', () => {
      expect(results.even.sessions.varianceLeft).toBeLessThan(0.8);
      expect(results.even.weeks.varianceLeft).toBeLessThan(0.95);
    });
  });
});
