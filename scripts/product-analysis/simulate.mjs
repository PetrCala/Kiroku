#!/usr/bin/env node
/**
 * Checks the statistics on made-up drinking logs, where the truth is known.
 *
 *   node scripts/product-analysis/simulate.mjs [--runs 2000]
 *
 * Prints, for several group sizes: how often the test rejects when nothing
 * changed (should be about 5%), how often the 95% interval holds the true
 * effect (about 95%), and whether the adjusted estimate is off on average.
 *
 * The people are invented to be awkward in the way a habit log is: most log
 * little, a few log a lot, some have stopped for good, so there are many zeros
 * and a long tail. Every number in here is a round one picked for that, group
 * sizes included, and none describes the people who use Kiroku.
 */
/* eslint-disable import/extensions -- Node's ESM loader needs the extension */
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {table} from './cells.mjs';
import {analyse} from './experiment.mjs';
import {
  crossover,
  cuped,
  mean,
  newcombe,
  permutationTest,
  randomFrom,
  variance,
  welch,
} from './stats.mjs';
/* eslint-enable import/extensions */

const WEEKS_BEFORE = 12;
const WEEKS = 4;
const OUTCOMES = ['weeks', 'sessions', 'still', 'drinks'];

// ---- made-up people ---------------------------------------------------------
function normal(random) {
  return (
    Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random())
  );
}

/** A gamma draw with mean `shape` (Marsaglia and Tsang, 2000). */
function gamma(shape, random) {
  if (shape < 1) {
    return gamma(shape + 1, random) * (1 - random()) ** (1 / shape);
  }
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    const x = normal(random);
    const v = (1 + c * x) ** 3;
    if (
      v > 0 &&
      Math.log(1 - random()) < 0.5 * x * x + d - d * v + d * Math.log(v)
    ) {
      return d * v;
    }
  }
}

function poisson(rate, random) {
  const limit = Math.exp(-rate);
  let product = random();
  let k = 0;
  while (product > limit) {
    product *= random();
    k += 1;
  }
  return k;
}

/** Sessions a week for `weeks` weeks, and the drinks in them. */
function live({rate, perSession}, weeks, random) {
  const sessions = Array.from({length: weeks}, () => poisson(rate, random));
  const drinks = sessions.map(n => (n ? poisson(n * perSession, random) : 0));
  return {
    weeks: sessions.filter(n => n > 0).length / weeks,
    sessions: mean(sessions),
    still: sessions.slice(-Math.ceil(weeks / 2)).some(n => n > 0) ? 1 : 0,
    drinks: mean(drinks),
  };
}

/**
 * Somebody who logged at least once in the weeks before. `after` returns what
 * they do later when their rate is multiplied by `factor`.
 */
function makePerson(random) {
  for (;;) {
    const rate = 2 * gamma(0.5, random);
    const habit = {rate, perSession: 1 + 2 * gamma(1, random)};
    const before = live(habit, WEEKS_BEFORE, random);
    if (before.sessions > 0) {
      const stopped = random() < 0.5;
      // A habit drifts, so the past predicts the future only in part.
      const later = stopped ? 0 : rate * Math.exp(0.5 * normal(random));
      return {
        before,
        after: (factor, weeks = WEEKS) =>
          live({...habit, rate: later * factor}, weeks, random),
      };
    }
  }
}

/**
 * The true average effect, from a crowd big enough not to matter. With several
 * `seasons` it's the average over them.
 */
function trueEffects({factor, weeks, seasons = [1], seed}) {
  const random = randomFrom(seed);
  const total = Object.fromEntries(OUTCOMES.map(key => [key, 0]));
  const crowd = factor === 1 ? 0 : 200000;
  for (let i = 0; i < crowd; i += 1) {
    const person = makePerson(random);
    const season = seasons[i % seasons.length];
    const without = person.after(season, weeks);
    const withIt = person.after(season * factor, weeks);
    for (const key of OUTCOMES) {
      total[key] += (withIt[key] - without[key]) / crowd;
    }
  }
  return total;
}

// ---- the checks -------------------------------------------------------------
/** Collects one outcome's estimates over the runs. */
function tally(truth) {
  const seen = {
    rejects: 0,
    covers: 0,
    studentCovers: 0,
    harms: 0,
    estimates: [],
    raw: [],
  };
  const holds = ({lo, hi}) =>
    lo !== null && lo <= truth && hi >= truth ? 1 : 0;
  return {
    /** `student` is the interval from Student's t, `test` the one we report. */
    add({student, test, raw}) {
      const {estimate} = student;
      seen.rejects += test.p <= 0.05 ? 1 : 0;
      seen.harms += test.pHigher <= 0.025 ? 1 : 0;
      seen.covers += holds(test);
      seen.studentCovers += holds(student);
      seen.estimates.push(estimate);
      if (raw !== undefined) {
        seen.raw.push(raw);
      }
    },
    result() {
      const runs = seen.estimates.length;
      const bias = mean(seen.estimates) - truth;
      return {
        truth,
        rejects: seen.rejects / runs,
        harms: seen.harms / runs,
        covers: seen.covers / runs,
        studentCovers: seen.studentCovers / runs,
        bias,
        /** The bias in units of its own simulation error; within 3 is noise. */
        biasZ: bias / Math.sqrt(variance(seen.estimates) / runs),
        /** Variance left after the adjustment. */
        varianceLeft: seen.raw.length
          ? variance(seen.estimates) / variance(seen.raw)
          : null,
      };
    },
  };
}

/** Two groups, adjusted for the weeks before. */
function simulateSplit({runs, rounds = 999, sizes, factor = 1, seed = 1}) {
  const random = randomFrom(seed);
  const truth = trueEffects({factor, weeks: WEEKS, seed: seed + 1});
  const tallies = Object.fromEntries(
    [...OUTCOMES, 'stillRaw'].map(key => [
      key,
      tally(truth[key === 'stillRaw' ? 'still' : key]),
    ]),
  );
  const covariate = {still: 'weeks'};
  for (let run = 0; run < runs; run += 1) {
    const [t, c] = [factor, 1].map((f, g) =>
      Array.from({length: sizes[g]}, () => {
        const person = makePerson(random);
        return {before: person.before, after: person.after(f)};
      }),
    );
    for (const key of OUTCOMES) {
      const x = covariate[key] ?? key;
      const groups = {
        yT: t.map(({after}) => after[key]),
        yC: c.map(({after}) => after[key]),
        xT: t.map(({before}) => before[x]),
        xC: c.map(({before}) => before[x]),
      };
      tallies[key].add({
        student: cuped(groups),
        test: permutationTest({...groups, rounds, seed: seed + run}),
        raw: welch(groups.yT, groups.yC).estimate,
      });
      if (key === 'still') {
        const sum = list => list.reduce((a, b) => a + b, 0);
        const plain = newcombe(
          sum(groups.yT),
          sizes[0],
          sum(groups.yC),
          sizes[1],
        );
        tallies.stillRaw.add({
          student: plain,
          test: {...plain, p: 1, pHigher: 1},
        });
      }
    }
  }
  return Object.fromEntries(
    Object.entries(tallies).map(([key, t]) => [key, t.result()]),
  );
}

/**
 * The verdict of whole readouts. Here people have evenings with drinks and log
 * a part of them. With the feature they log `logs` times that part, and drink
 * `drinks` times as much in an evening. So with `drinks` at 1 nobody drinks any
 * differently, however many more drinks end up in the log.
 */
function simulateVerdicts({
  runs,
  rounds = 999,
  sizes,
  logs = 1,
  drinks = 1,
  seed = 1,
}) {
  const [day, week] = [24 * 60, 7 * 24 * 60];
  // Midnight, so that a day of the experiment is one night.
  const start = 19400 * day;
  const end = start + WEEKS * week;
  const [id, ms] = ['simulated', 60000];
  const entry = {
    id,
    status: 'stopped',
    treatment: 50,
    min_version: '1.0.0',
    started_at: start * ms,
    planned_end_at: end * ms,
    stopped_at: end * ms,
    steps: [{at: start * ms, treatment: 50}],
  };
  const random = randomFrom(seed);
  const somebody = treated => {
    for (;;) {
      const evenings = 0.5 + gamma(1, random);
      const share = 0.2 + 0.6 * random();
      const perEvening = 1 + 2 * gamma(1, random);
      const sessions = [];
      for (let w = -WEEKS_BEFORE; w < WEEKS; w += 1) {
        const has = treated && w >= 0;
        const logged = Math.min(1, share * (has ? logs : 1));
        // On different days: two sessions of one night, with more of them
        // logged, would make that night look like a heavier one.
        const days = [0, 1, 2, 3, 4, 5, 6];
        for (let i = Math.min(7, poisson(evenings, random)); i > 0; i -= 1) {
          const [on] = days.splice(Math.floor(random() * days.length), 1);
          const at = start + w * week + on * day + Math.floor(random() * day);
          const amount = poisson(perEvening * (has ? drinks : 1), random);
          if (random() < logged) {
            sessions.push({
              at,
              night: Math.floor(at / day),
              drinks: Math.max(1, amount),
            });
          }
        }
      }
      if (sessions.some(({at}) => at < start && at >= start - 90 * day)) {
        return sessions.sort((a, b) => a.at - b.at);
      }
    }
  };
  const verdicts = {better: 0, worse: 0, unclear: 0, distrust: 0};
  let lift = 0;
  for (let run = 0; run < runs; run += 1) {
    const people = sizes.flatMap((n, group) =>
      Array.from({length: n}, () => ({
        signup: 0,
        buckets: {[id]: group * 5000},
        sessions: somebody(group === 0),
        deletes: [],
        logFrom: 0,
        events: [],
      })),
    );
    const {verdict, outcomes} = analyse({
      data: {
        readAt: end * ms,
        accounts: people.length,
        left: {accounts: 0},
        flags: {},
        ids: [id],
        events: {since: 0},
        people,
      },
      flag: 'SIMULATED',
      entry,
      rounds,
    });
    verdicts[verdict.verdict] += 1;
    lift += outcomes?.[0].estimate ?? 0;
  }
  return Object.fromEntries(
    Object.entries({lift, ...verdicts}).map(([key, sum]) => [key, sum / runs]),
  );
}

/** Two periods, the groups trading places, everybody logging less in the 2nd. */
function simulateSwap({runs, rounds = 999, sizes, factor = 1, seed = 1}) {
  const random = randomFrom(seed);
  const [half, season] = [2, 0.75];
  const truth = trueEffects({
    factor,
    weeks: half,
    seasons: [1, season],
    seed: seed + 1,
  });
  const tallies = Object.fromEntries(
    OUTCOMES.map(key => [key, tally(truth[key])]),
  );
  for (let run = 0; run < runs; run += 1) {
    const [first, second] = [
      [factor, season],
      [1, season * factor],
    ].map((factors, g) =>
      Array.from({length: sizes[g]}, () => {
        const person = makePerson(random);
        return factors.map(f => person.after(f, half));
      }),
    );
    for (const key of OUTCOMES) {
      const [yT, yC] = [first, second].map(group =>
        group.map(([a, b]) => a[key] - b[key]),
      );
      const test = permutationTest({yT, yC, rounds, seed: seed + run});
      const halved = value => (value === null ? null : value / 2);
      tallies[key].add({
        student: crossover(yT, yC),
        test: {...test, lo: halved(test.lo), hi: halved(test.hi)},
      });
    }
  }
  return Object.fromEntries(
    Object.entries(tallies).map(([key, t]) => [key, t.result()]),
  );
}

function print(title, results) {
  const percent = value => `${(100 * value).toFixed(1)}%`;
  console.log(`\n${title}`);
  console.log(
    table([
      [
        '',
        'rejects',
        'one-sided',
        'covers',
        "covers (Student's t)",
        'bias / its error',
        'variance left',
      ],
      ...Object.entries(results).map(([key, r]) => [
        key === 'stillRaw' ? 'still, Newcombe' : key,
        key === 'stillRaw' ? '-' : percent(r.rejects),
        key === 'stillRaw' ? '-' : percent(r.harms),
        percent(r.covers),
        percent(r.studentCovers),
        r.biasZ.toFixed(1),
        r.varianceLeft === null ? '-' : percent(r.varianceLeft),
      ]),
    ]).join('\n'),
  );
}

function main() {
  const args = process.argv.slice(2);
  const runs = args[0] === '--runs' ? Number(args[1]) : 2000;
  if (!(runs >= 100) || (args.length && args[0] !== '--runs')) {
    throw new Error('Usage: simulate.mjs [--runs <100 or more>]');
  }
  console.log(`${runs} made-up experiments a row, 999 relabellings each`);
  for (const sizes of [
    [100, 100],
    [30, 30],
    [20, 200],
  ]) {
    const people = `${sizes[0]} against ${sizes[1]} people`;
    print(`${people}, nothing changed`, simulateSplit({runs, sizes}));
    print(
      `${people}, 30% more sessions with it (rejects = power)`,
      simulateSplit({runs, sizes, factor: 1.3}),
    );
  }
  print(
    '100 and 100 trading places, nothing changed',
    simulateSwap({runs, sizes: [100, 100]}),
  );
  print(
    '100 and 100 trading places, 30% more sessions, a quieter second period',
    simulateSwap({runs, sizes: [100, 100], factor: 1.3}),
  );
  const percent = value => `${(100 * value).toFixed(1)}%`;
  for (const sizes of [
    [100, 100],
    [30, 30],
  ]) {
    console.log(`\nThe verdict, ${sizes[0]} against ${sizes[1]} people`);
    console.log(
      table([
        ['Evenings logged', 'Drinks a night', 'Weeks logged'].concat([
          'better',
          'worse',
          "can't tell",
          "don't trust",
        ]),
        ...[
          [1, 1],
          [1.25, 1],
          [1.5, 1],
          [2, 1],
          [1, 1.25],
          [2, 1.25],
          [2, 1.5],
        ].map(([logs, drinks]) => {
          const result = simulateVerdicts({runs, sizes, logs, drinks});
          return [
            `x ${logs}`,
            `x ${drinks}`,
            `${(100 * result.lift).toFixed(1)} points`,
            ...['better', 'worse', 'unclear', 'distrust'].map(key =>
              percent(result[key]),
            ),
          ];
        }),
      ]).join('\n'),
    );
  }
}

export {simulateSplit, simulateSwap, simulateVerdicts};

if (
  process.argv[1] &&
  fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main();
}
