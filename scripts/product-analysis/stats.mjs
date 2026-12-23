/**
 * The statistics behind scripts/product-analysis.mjs. No dependencies, no I/O.
 *
 * The person is always the unit: every function takes one number per person.
 * __tests__/unit/ProductAnalysisStats.test.ts checks this module against R, and
 * simulate.mjs checks error rates and coverage on made-up drinking logs.
 */

// ---- special functions ------------------------------------------------------
const LANCZOS = [
  0.99999999999980993, 676.5203681218851, -1259.1392167224028,
  771.32342877765313, -176.61502916214059, 12.507343278686905,
  -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
];
const TINY = 1e-300;
const EPSILON = 1e-16;
const MAX_TERMS = 5000;

/** Natural log of the gamma function, for x > 0 (Lanczos, g = 7). */
function logGamma(x) {
  if (x < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  }
  const z = x - 1;
  const t = z + 7.5;
  const series = LANCZOS.reduce(
    (sum, c, i) => (i === 0 ? c : sum + c / (z + i)),
    0,
  );
  return (
    0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(series)
  );
}

/** Upper tail of the regularized incomplete gamma function, Q(a, x). */
function gammaUpper(a, x) {
  if (x <= 0) {
    return 1;
  }
  const front = Math.exp(a * Math.log(x) - x - logGamma(a));
  if (x < a + 1) {
    let term = 1 / a;
    let sum = term;
    for (let n = 1; n < MAX_TERMS; n += 1) {
      term *= x / (a + n);
      sum += term;
      if (term < sum * EPSILON) {
        break;
      }
    }
    return 1 - front * sum;
  }
  let b = x + 1 - a;
  let c = 1 / TINY;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < MAX_TERMS; i += 1) {
    const an = -i * (i - a);
    b += 2;
    d = 1 / (an * d + b || TINY);
    c = b + an / c || TINY;
    const step = d * c;
    h *= step;
    if (Math.abs(step - 1) < EPSILON) {
      break;
    }
  }
  return front * h;
}

/** The continued fraction of the incomplete beta function. */
function betaFraction(a, b, x) {
  let c = 1;
  let d = 1 / (1 - ((a + b) * x) / (a + 1) || TINY);
  let h = d;
  for (let m = 1; m < MAX_TERMS; m += 1) {
    const even = (m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m));
    d = 1 / (1 + even * d || TINY);
    c = 1 + even / c || TINY;
    h *= d * c;
    const odd = (-(a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1));
    d = 1 / (1 + odd * d || TINY);
    c = 1 + odd / c || TINY;
    const step = d * c;
    h *= step;
    if (Math.abs(step - 1) < EPSILON) {
      break;
    }
  }
  return h;
}

/** The regularized incomplete beta function, I_x(a, b). */
function betaLower(a, b, x) {
  if (x <= 0) {
    return 0;
  }
  if (x >= 1) {
    return 1;
  }
  const front = Math.exp(
    logGamma(a + b) -
      logGamma(a) -
      logGamma(b) +
      a * Math.log(x) +
      b * Math.log(1 - x),
  );
  return x < (a + 1) / (a + b + 2)
    ? (front * betaFraction(a, b, x)) / a
    : 1 - (front * betaFraction(b, a, 1 - x)) / b;
}

/** Where an increasing function crosses `target`, between `lo` and `hi`. */
function solve(f, target, lo, hi) {
  let low = lo;
  let high = hi;
  for (let i = 0; i < 200; i += 1) {
    const mid = (low + high) / 2;
    if (mid <= low || mid >= high) {
      break;
    }
    if (f(mid) < target) {
      low = mid;
    } else {
      high = mid;
    }
  }
  return (low + high) / 2;
}

// ---- distributions ----------------------------------------------------------
/** P(Z > z). Its own function, so that a small tail keeps its digits. */
function normalUpper(z) {
  // Past 38 the tail is under the smallest number there is, and the series for
  // it never ends when z is infinite.
  const tail = Math.abs(z) > 38 ? 0 : 0.5 * gammaUpper(0.5, (z * z) / 2);
  return z >= 0 ? tail : 1 - tail;
}

function normalCdf(z) {
  return normalUpper(-z);
}

function normalQuantile(p) {
  if (p < 0.5) {
    return -normalQuantile(1 - p);
  }
  return p === 0.5 ? 0 : solve(z => -normalUpper(z), p - 1, 0, 40);
}

/** P(T > t) for Student's t; `df` doesn't have to be whole. */
function tUpper(t, df) {
  const tail = 0.5 * betaLower(df / 2, 0.5, df / (df + t * t));
  return t >= 0 ? tail : 1 - tail;
}

function tCdf(t, df) {
  return tUpper(-t, df);
}

function tQuantile(p, df) {
  if (p < 0.5) {
    return -tQuantile(1 - p, df);
  }
  if (p === 0.5) {
    return 0;
  }
  let high = 2;
  while (tUpper(high, df) > 1 - p) {
    high *= 2;
  }
  return solve(t => -tUpper(t, df), p - 1, 0, high);
}

function tDensity(t, df) {
  return Math.exp(
    logGamma((df + 1) / 2) -
      logGamma(df / 2) -
      0.5 * Math.log(df * Math.PI) -
      ((df + 1) / 2) * Math.log(1 + (t * t) / df),
  );
}

/** P(X > x) for chi-square. */
function chiSquareUpper(x, df) {
  return gammaUpper(df / 2, x / 2);
}

/**
 * P(T > t) for the noncentral t: how often a t test clears `t` when the true
 * difference is `ncp` standard errors. Integrated over the standard deviation
 * a sample happens to show, with Simpson's rule.
 */
function noncentralTUpper(t, df, ncp) {
  const spread = 12 / Math.sqrt(2 * df);
  const from = Math.max(0, 1 - spread);
  const steps = 1200;
  const width = (1 + spread - from) / steps;
  const logFront = Math.log(2) + (df / 2) * Math.log(df / 2) - logGamma(df / 2);
  let sum = 0;
  for (let i = 0; i <= steps; i += 1) {
    const s = from + i * width;
    if (s > 0) {
      const density = Math.exp(
        logFront + (df - 1) * Math.log(s) - (df * s * s) / 2,
      );
      const inner = i % 2 ? 4 : 2;
      const weight = i === 0 || i === steps ? 1 : inner;
      sum += weight * density * normalUpper(t * s - ncp);
    }
  }
  return (sum * width) / 3;
}

// ---- describing a sample ----------------------------------------------------
function mean(values) {
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

function variance(values) {
  const m = mean(values);
  return values.reduce((sum, v) => sum + (v - m) ** 2, 0) / (values.length - 1);
}

function covariance(a, b) {
  const ma = mean(a);
  const mb = mean(b);
  return (
    a.reduce((sum, v, i) => sum + (v - ma) * (b[i] - mb), 0) / (a.length - 1)
  );
}

/** Pearson's r, or 0 when one side doesn't vary. */
function correlation(a, b) {
  const scale = Math.sqrt(variance(a) * variance(b));
  return scale > 0 ? covariance(a, b) / scale : 0;
}

/** The quantile R and Excel give by default (type 7). */
function quantile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (sorted.length - 1) * p;
  const low = Math.floor(at);
  return sorted[low] + (sorted[Math.ceil(at)] - sorted[low]) * (at - low);
}

function median(values) {
  return quantile(values, 0.5);
}

// ---- comparing two groups ---------------------------------------------------
/** Estimate, standard error and df as an interval. */
function tInterval(estimate, se, df, level = 0.95) {
  const reach = tQuantile(1 - (1 - level) / 2, df) * se;
  return {estimate, se, df, lo: estimate - reach, hi: estimate + reach};
}

/** Welch's df from each group's share of the squared standard error. */
function welchDf(partA, nA, partB, nB) {
  return (partA + partB) ** 2 / (partA ** 2 / (nA - 1) + partB ** 2 / (nB - 1));
}

/**
 * Difference in means, `treatment - control`, with Welch's interval. When
 * nobody in either group differs from anybody else there is no spread to
 * measure, and `se` is 0 and the interval null.
 */
function welch(treatment, control, level = 0.95) {
  const estimate = mean(treatment) - mean(control);
  const partT = variance(treatment) / treatment.length;
  const partC = variance(control) / control.length;
  const se = Math.sqrt(partT + partC);
  if (!(se > 0)) {
    return {estimate, se: 0, df: null, lo: null, hi: null};
  }
  const df = welchDf(partT, treatment.length, partC, control.length);
  return tInterval(estimate, se, df, level);
}

/** Wilson's score interval for one share. */
function wilson(hits, n, level = 0.95) {
  const z = normalQuantile(1 - (1 - level) / 2);
  const p = hits / n;
  const center = p + (z * z) / (2 * n);
  const reach = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  const scale = 1 + (z * z) / n;
  return {lo: (center - reach) / scale, hi: (center + reach) / scale};
}

/**
 * Difference between two shares with Newcombe's score interval (1998, method
 * 10). It keeps its coverage at small counts and near 0% and 100%, where the
 * textbook interval doesn't.
 */
function newcombe(hitsT, nT, hitsC, nC, level = 0.95) {
  const pT = hitsT / nT;
  const pC = hitsC / nC;
  const t = wilson(hitsT, nT, level);
  const c = wilson(hitsC, nC, level);
  const estimate = pT - pC;
  return {
    estimate,
    lo: estimate - Math.sqrt((pT - t.lo) ** 2 + (c.hi - pC) ** 2),
    hi: estimate + Math.sqrt((t.hi - pT) ** 2 + (pC - c.lo) ** 2),
  };
}

/** The sums a group is described by; everything below is computed from them. */
function sums(y, x) {
  const s = {n: y.length, y: 0, x: 0, yy: 0, xx: 0, xy: 0};
  for (let i = 0; i < y.length; i += 1) {
    s.y += y[i];
    s.x += x[i];
    s.yy += y[i] * y[i];
    s.xx += x[i] * x[i];
    s.xy += x[i] * y[i];
  }
  return s;
}

/**
 * The difference in means adjusted for `x`, from each group's sums.
 *
 * The slope is the one that makes the difference as precise as it can be:
 * cov(difference in y, difference in x) / var(difference in x), each group's
 * covariance counted inside the group. With two groups of the same size that is
 * the slope of `lm(y ~ group + x)`. With 10 people against 90 it leans on the
 * ten, where the noise is.
 *
 * The standard error is Welch's on the adjusted values, plus what `lm` adds for
 * having estimated the slope: one degree of freedom, and the slope's own error
 * times the difference in x.
 */
function adjustedFromSums(t, c) {
  const within = s => {
    const scale = 1 / (s.n - 1);
    return {
      yy: (s.yy - (s.y * s.y) / s.n) * scale,
      xx: (s.xx - (s.x * s.x) / s.n) * scale,
      xy: (s.xy - (s.x * s.y) / s.n) * scale,
    };
  };
  const vt = within(t);
  const vc = within(c);
  const varX = vt.xx / t.n + vc.xx / c.n;
  const adjusts = varX > 1e-12;
  const theta = adjusts ? (vt.xy / t.n + vc.xy / c.n) / varX : 0;
  const gapX = t.x / t.n - c.x / c.n;
  const estimate = t.y / t.n - c.y / c.n - theta * gapX;
  const left = v => Math.max(0, v.yy - 2 * theta * v.xy + theta * theta * v.xx);
  const partT = left(vt) / t.n;
  const partC = left(vc) / c.n;
  const people = t.n + c.n;
  const spent = adjusts ? 1 : 0;
  const slopeError = adjusts
    ? ((left(vt) * vt.xx) / (t.n * t.n * (t.n - 1)) +
        (left(vc) * vc.xx) / (c.n * c.n * (c.n - 1))) /
      (varX * varX)
    : 0;
  const squared =
    ((partT + partC) * (people - 2)) / (people - 2 - spent) +
    gapX * gapX * slopeError;
  // Rounding leaves a trace of variance where there is none.
  const flat = squared <= 1e-12 * Math.max(1e-12, vt.yy + vc.yy);
  return {
    theta,
    estimate,
    se: flat ? 0 : Math.sqrt(squared),
    df: flat ? null : welchDf(partT, t.n, partC, c.n) - spent,
    raw: vt.yy / t.n + vc.yy / c.n,
    adjusted: partT + partC,
  };
}

/**
 * CUPED (Deng, Xu, Kohavi and Walker, 2013): the difference in means after
 * removing what each person's own past, `x`, already predicts. `reduction` is
 * the share of the variance it removed, about r squared.
 *
 * It is valid for any `x` fixed before the experiment started.
 */
function cuped({yT, xT, yC, xC, level = 0.95}) {
  const fit = adjustedFromSums(sums(yT, xT), sums(yC, xC));
  const reduction = fit.raw > 0 ? 1 - fit.adjusted / fit.raw : 0;
  const shared = {
    theta: fit.theta,
    reduction,
    r: Math.sign(fit.theta) * Math.sqrt(Math.max(0, reduction)),
  };
  if (!(fit.se > 0)) {
    return {
      ...shared,
      estimate: fit.estimate,
      se: 0,
      df: null,
      lo: null,
      hi: null,
    };
  }
  return {...shared, ...tInterval(fit.estimate, fit.se, fit.df, level)};
}

/**
 * A repeatable random number generator (xoshiro128**, seeded by splitmix32):
 * the same data and the same seed give the same p-value.
 */
function randomFrom(seed) {
  /* eslint-disable no-bitwise -- the generator is defined on 32-bit words */
  let state = seed >>> 0;
  const word = () => {
    state = (state + 0x9e3779b9) >>> 0;
    let z = state;
    z = Math.imul(z ^ (z >>> 16), 0x21f0aaad);
    z = Math.imul(z ^ (z >>> 15), 0x735a2d97);
    return (z ^ (z >>> 15)) >>> 0;
  };
  let [a, b, c, d] = [word(), word(), word(), word()];
  const rotate = (x, k) => (x << k) | (x >>> (32 - k));
  return () => {
    const result = Math.imul(rotate(Math.imul(b, 5), 7), 9) >>> 0;
    const t = b << 9;
    c ^= a;
    d ^= b;
    b ^= c;
    a ^= d;
    c ^= t;
    d = rotate(d, 11);
    return result / 4294967296;
  };
  /* eslint-enable no-bitwise */
}

/**
 * Permutation test for the (adjusted) difference: how often a random relabelling
 * of the same people gives a difference at least this large, and the interval
 * that goes with it.
 *
 * What is compared is t, the difference over its standard error, with the slope
 * worked out again for every relabelling. That is exact when the change does
 * nothing to anybody, however skewed the numbers are, and still about right
 * when it only does nothing on average (Wu and Ding, 2021).
 *
 * The p-value is twice the smaller tail. The interval takes its reach from the
 * same relabelled t values instead of from Student's t: estimate minus the upper
 * cut times the standard error, to estimate minus the lower cut times it (the
 * permutation counterpart of the bootstrap-t). So it leaves out zero exactly
 * when p is under 5%, and it keeps its coverage where Welch's interval doesn't:
 * one group a tenth of the other's size, with a long tail (see simulate.mjs).
 *
 * `x` may be left out.
 */
function permutationTest({
  yT,
  yC,
  xT = yT.map(() => 0),
  xC = yC.map(() => 0),
  rounds = 10000,
  seed = 1,
  level = 0.95,
}) {
  const y = [...yT, ...yC];
  const x = [...xT, ...xC];
  const n = y.length;
  const nT = yT.length;
  const all = sums(y, x);
  const fitOf = order => {
    const t = {n: nT, y: 0, x: 0, yy: 0, xx: 0, xy: 0};
    for (let i = 0; i < nT; i += 1) {
      const vy = y[order[i]];
      const vx = x[order[i]];
      t.y += vy;
      t.x += vx;
      t.yy += vy * vy;
      t.xx += vx * vx;
      t.xy += vx * vy;
    }
    const c = {n: n - nT};
    for (const key of ['y', 'x', 'yy', 'xx', 'xy']) {
      c[key] = all[key] - t[key];
    }
    return adjustedFromSums(t, c);
  };
  const statistic = ({estimate, se}) => {
    if (se > 0) {
      return estimate / se;
    }
    return Math.abs(estimate) < 1e-12 ? 0 : Math.sign(estimate) * Infinity;
  };

  const random = randomFrom(seed);
  const order = y.map((_, i) => i);
  const fit = fitOf(order);
  const seen = statistic(fit);
  // A relabelling that ties with what was seen counts, whatever the rounding.
  const slack = Number.isFinite(seen) ? 1e-9 * Math.max(1, Math.abs(seen)) : 0;
  const values = new Float64Array(rounds);
  let above = 0;
  let below = 0;
  for (let round = 0; round < rounds; round += 1) {
    for (let i = 0; i < nT; i += 1) {
      const j = i + Math.floor(random() * (n - i));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const value = statistic(fitOf(order));
    values[round] = value;
    above += value >= seen - slack ? 1 : 0;
    below += value <= seen + slack ? 1 : 0;
  }
  const share = hits => (hits + 1) / (rounds + 1);
  const pHigher = share(above);
  const pLower = share(below);

  values.sort();
  const tail = Math.floor(((1 - level) / 2) * (rounds + 1));
  const lowCut = values[Math.max(0, tail - 1)];
  const highCut = values[Math.min(rounds - 1, rounds - tail)];
  const usable = fit.se > 0 && Number.isFinite(lowCut) && highCut < Infinity;
  // A cut that ties with what was seen puts the bound at zero, and rounding must
  // not push it to either side.
  const bound = cut =>
    Math.abs(seen - cut) <= slack ? 0 : fit.estimate - cut * fit.se;
  return {
    p: Math.min(1, 2 * Math.min(pHigher, pLower)),
    pHigher,
    pLower,
    lo: usable ? bound(highCut) : null,
    hi: usable ? bound(lowCut) : null,
  };
}

/**
 * Sample ratio check: do the group sizes fit the shares they were meant to
 * have? Chi-square, as `chisq.test(counts, p = shares)`.
 */
function sampleRatio(counts, shares) {
  const people = counts.reduce((a, b) => a + b, 0);
  const total = shares.reduce((a, b) => a + b, 0);
  const cells = counts
    .map((count, i) => ({count, expected: (people * shares[i]) / total}))
    .filter(cell => cell.expected > 0 || cell.count > 0);
  const chiSquare = cells.reduce(
    (sum, {count, expected}) => sum + (count - expected) ** 2 / expected,
    0,
  );
  const df = cells.length - 1;
  return {chiSquare, df, p: df > 0 ? chiSquareUpper(chiSquare, df) : 1};
}

/**
 * Two periods, each group having the change in a different one. `first` holds
 * period 1 minus period 2 for each person who had the change first, `second`
 * the same difference for those who had it second.
 *
 * Whatever changed for everybody between the periods is in both groups'
 * differences and drops out when they are subtracted. What is left is twice the
 * effect. This is the standard two-by-two crossover analysis; the effect is
 * half of `t.test(first, second)`.
 */
function crossover(first, second, level = 0.95) {
  const both = welch(first, second, level);
  const half = value => (value === null ? null : value / 2);
  return {
    estimate: both.estimate / 2,
    se: both.se / 2,
    df: both.df,
    lo: half(both.lo),
    hi: half(both.hi),
    period: (mean(first) + mean(second)) / 2,
  };
}

// ---- what a test can find ---------------------------------------------------
/**
 * How many standard errors a true difference has to be for a two-sided t test
 * to find it with this power. As in R's `power.t.test`, coming out significant
 * in the wrong direction doesn't count as finding it.
 */
function detectableRatio(df, {alpha = 0.05, power = 0.8} = {}) {
  const critical = tQuantile(1 - alpha / 2, df);
  return solve(ncp => noncentralTUpper(critical, df, ncp), power, 0, 60);
}

/** Smallest true difference in means that two groups find. */
function detectableMeans({n1, n2, sd, ...test}) {
  return detectableRatio(n1 + n2 - 2, test) * sd * Math.sqrt(1 / n1 + 1 / n2);
}

/** Smallest true mean change that `n` people compared with themselves find. */
function detectablePaired({n, sd, ...test}) {
  return (detectableRatio(n - 1, test) * sd) / Math.sqrt(n);
}

/** Smallest true effect a crossover finds; `sd` is that of the differences. */
function detectableCrossover({n1, n2, sd, ...test}) {
  return detectableMeans({n1, n2, sd, ...test}) / 2;
}

/** Power to tell two shares apart, as R's `power.prop.test`. */
function powerShares({n1, n2, p1, p2, alpha = 0.05}) {
  const pooled = (n1 * p1 + n2 * p2) / (n1 + n2);
  const under = Math.sqrt(pooled * (1 - pooled) * (1 / n1 + 1 / n2));
  const actual = Math.sqrt((p1 * (1 - p1)) / n1 + (p2 * (1 - p2)) / n2);
  const reach = Math.abs(p2 - p1) - normalQuantile(1 - alpha / 2) * under;
  if (actual === 0) {
    return reach > 0 ? 1 : 0;
  }
  return normalCdf(reach / actual);
}

/**
 * The nearest share above (or below) `p1` that two groups can tell from it.
 * Null when not even 100% (or 0%) would be far enough.
 */
function detectableShare({n1, n2, p1, alpha, power = 0.8, direction = 'up'}) {
  const room = direction === 'up' ? 1 - p1 : p1;
  const sign = direction === 'up' ? 1 : -1;
  const found = gap => powerShares({n1, n2, p1, p2: p1 + sign * gap, alpha});
  if (!(room > 0) || found(room) < power) {
    return null;
  }
  return p1 + sign * solve(found, power, 0, room);
}

/** People per group to find a difference in means of `delta`. */
function sampleSizeMeans({delta, sd, alpha = 0.05, power = 0.8}) {
  const found = n => {
    const df = 2 * (n - 1);
    const critical = tQuantile(1 - alpha / 2, df);
    return noncentralTUpper(
      critical,
      df,
      (Math.sqrt(n / 2) * Math.abs(delta)) / sd,
    );
  };
  return solve(found, power, 2, 1e7);
}

/** People per group to tell `p1` from `p2`. */
function sampleSizeShares({p1, p2, alpha = 0.05, power = 0.8}) {
  return solve(n => powerShares({n1: n, n2: n, p1, p2, alpha}), power, 1, 1e8);
}

/** People to find a mean change of `delta`, each compared with themselves. */
function sampleSizePaired({delta, sd, alpha = 0.05, power = 0.8}) {
  const found = n =>
    noncentralTUpper(
      tQuantile(1 - alpha / 2, n - 1),
      n - 1,
      (Math.sqrt(n) * Math.abs(delta)) / sd,
    );
  return solve(found, power, 2, 1e7);
}

/**
 * Gelman and Carlin (2014): if the true effect is `effect` and the standard
 * error `se`, how often does the test come out significant (`power`), how often
 * does a significant result then point the wrong way (`typeS`), and by what
 * factor does it overstate the effect on average (`typeM`)? Their
 * `retrodesign`, with the simulated average replaced by its exact value.
 */
function retrodesign({effect, se, df, alpha = 0.05}) {
  const size = Math.abs(effect);
  const critical = tQuantile(1 - alpha / 2, df);
  const high = critical - size / se;
  const low = -critical - size / se;
  const right = tUpper(high, df);
  const wrong = tCdf(low, df);
  const power = right + wrong;
  // The mean of T beyond a point, times its probability.
  const beyond = t => (tDensity(t, df) * (df + t * t)) / (df - 1);
  const total =
    size * right + se * beyond(high) - size * wrong + se * beyond(low);
  return {power, typeS: wrong / power, typeM: total / (power * size)};
}

export {
  chiSquareUpper,
  correlation,
  covariance,
  crossover,
  cuped,
  detectableCrossover,
  detectableMeans,
  detectablePaired,
  detectableRatio,
  detectableShare,
  logGamma,
  mean,
  median,
  newcombe,
  noncentralTUpper,
  normalCdf,
  normalQuantile,
  normalUpper,
  permutationTest,
  powerShares,
  quantile,
  randomFrom,
  retrodesign,
  sampleRatio,
  sampleSizeMeans,
  sampleSizePaired,
  sampleSizeShares,
  tCdf,
  tQuantile,
  tUpper,
  variance,
  welch,
  wilson,
};
