/**
 * What a test could detect, for the three designs of docs/experiments.md 5,
 * from the pulled data or from numbers given by hand.
 */
/* eslint-disable import/extensions -- Node's ESM loader needs the extension */
import {change, count, isFew, level, table, wrap} from './cells.mjs';
import {OUTCOMES, WEEK, WEEKS_BEFORE, activeAt, countsAt} from './metrics.mjs';
import {
  correlation,
  detectableCrossover,
  detectableMeans,
  detectableShare,
  mean,
  sampleSizeMeans,
  sampleSizeShares,
  variance,
} from './stats.mjs';
/* eslint-enable import/extensions */

/** Hardly any change to an app moves a habit by more than this share of it. */
const IMPLAUSIBLE = 0.2;
/** The change the "people needed" column is for. */
const TARGET = 0.1;

/**
 * What today's accounts do: the last `weeks` whole weeks as if an experiment
 * that changes nothing had just finished.
 */
function measureBaseline(data, metric, weeks) {
  const {name, unit, yesNo = false, measure, before} = OUTCOMES[metric];
  const now = Math.floor(data.readAt / 60000);
  const from = now - weeks * WEEK;
  const takingPart = time =>
    data.people.filter(
      person => activeAt(person, time) && countsAt(person, time),
    );
  const people = takingPart(from);
  const n = takingPart(now).length;
  if (people.length < 10 || n < 10) {
    throw new Error('Under ten active people: there is nothing to measure.');
  }
  const y = people.map(person => measure(person, from, weeks));
  if (yesNo && isFew(y)) {
    throw new Error(
      'Under five people did, or under five did not: too few to print a share.',
    );
  }
  const x = people.map(person =>
    before(person, from - WEEKS_BEFORE * WEEK, WEEKS_BEFORE),
  );
  const half = Math.floor(weeks / 2);
  const changes = people.map(
    person =>
      measure(person, now - 2 * half * WEEK, half) -
      measure(person, now - half * WEEK, half),
  );
  return {
    metric,
    name,
    unit,
    yesNo,
    weeks,
    n,
    measuredOn: people.length,
    baseline: mean(y),
    sd: Math.sqrt(variance(y)),
    r: correlation(y, x),
    sdOfChanges: half ? Math.sqrt(variance(changes)) : null,
  };
}

/** The same from numbers given by hand. Without `sd`, the baseline is a share. */
function baselineByHand({n, baseline, sd, rho}) {
  const isShare = sd === undefined;
  const spread = isShare ? Math.sqrt(baseline * (1 - baseline)) : sd;
  return {
    name: isShare ? 'a share of people' : 'an average',
    unit: isShare ? 'share' : 'number',
    yesNo: isShare,
    n,
    baseline,
    sd: spread,
    r: rho ?? null,
    sdOfChanges: rho === undefined ? null : spread * Math.sqrt(2 * (1 - rho)),
  };
}

/** One row a design: the smallest change it finds, and what 10% would take. */
function designs({n, baseline, sd, r, sdOfChanges, yesNo}) {
  const n1 = Math.floor(n / 2);
  const n2 = n - n1;
  const target = TARGET * baseline;
  const rows = [];
  const plainShare = yesNo ? detectableShare({n1, n2, p1: baseline}) : null;
  const plain = yesNo
    ? plainShare && plainShare - baseline
    : detectableMeans({n1, n2, sd});
  const plainNeeds = yesNo
    ? baseline + target < 1 &&
      sampleSizeShares({p1: baseline, p2: baseline + target})
    : sampleSizeMeans({delta: target, sd});
  rows.push({
    design: 'plain',
    name: 'Split in half',
    smallest: plain,
    needs: plainNeeds ? Math.ceil(plainNeeds) * 2 : null,
  });
  if (r !== null) {
    const left = sd * Math.sqrt(1 - r * r);
    rows.push({
      design: 'adjusted',
      name: 'Split in half, adjusted for the weeks before',
      smallest: detectableMeans({n1, n2, sd: left}),
      needs: Math.ceil(sampleSizeMeans({delta: target, sd: left})) * 2,
    });
  }
  if (sdOfChanges !== null) {
    rows.push({
      design: 'swap',
      name: 'Each person compared with themselves (swap)',
      smallest: detectableCrossover({n1, n2, sd: sdOfChanges}),
      needs:
        Math.ceil(sampleSizeMeans({delta: 2 * target, sd: sdOfChanges})) * 2,
    });
  }
  return rows.map(row => {
    // A share can't go over 100%, whatever the formula says.
    const reachable =
      row.smallest !== null && !(yesNo && baseline + row.smallest > 1);
    return {
      ...row,
      smallest: reachable ? row.smallest : null,
      relative: reachable ? row.smallest / baseline : null,
    };
  });
}

function analysePower(input) {
  return {
    ...input,
    n: count(input.n),
    ...(input.measuredOn && {measuredOn: count(input.measuredOn)}),
    designs: designs(input),
  };
}

function advice({designs: rows}) {
  const best = list =>
    Math.min(...list.map(({relative}) => relative ?? Infinity));
  const split = best(rows.filter(({design}) => design !== 'swap'));
  const swap = best(rows.filter(({design}) => design === 'swap'));
  const says = value =>
    Number.isFinite(value)
      ? `${Math.round(100 * value)}% of today's level`
      : 'more than there is room for';
  if (split <= IMPLAUSIBLE) {
    return wrap(
      `A split finds a change of ${says(split)}. That is still a lot for one change to an app. Run it if a decision depends on it, and fix the end date before the start.`,
      0,
    );
  }
  const items = [
    ...(swap < split
      ? [
          `Let everybody have both versions, one after the other (swap): that finds ${says(swap)}. Only for things that can be taken away without harm and leave no habit behind, like a layout.${swap > TARGET ? ' Still a lot to ask of one change.' : ''}`,
        ]
      : []),
    'Ship it as a staged rollout with a tenth held back for some weeks. That catches a disaster, not a small gain.',
    'Ask five people who use the screen. They also say why.',
    'If a decision really depends on it, wait until there are more people, or run it for more weeks (--weeks shows what that buys).',
  ];
  return [
    ...wrap(
      `Splitting people finds only a change of ${says(split)}. Hardly any change to an app does that much, so the honest answer would almost surely be "can't tell". What to do instead, best first:`,
      0,
    ),
    ...items.flatMap((item, i) => {
      const [first, ...rest] = wrap(item, 5);
      return [`  ${i + 1}. ${first.trim()}`, ...rest];
    }),
  ];
}

function formatPower(report) {
  const {name, unit, baseline, sd, r, n, weeks, designs: rows} = report;
  const lines = [
    `What a test could detect: ${name}${weeks ? `, over ${weeks} week${weeks === 1 ? '' : 's'}` : ''}`,
    ...wrap(
      `Today ${level(baseline, unit)}, standard deviation ${unit === 'share' ? `${(100 * sd).toFixed(1)} points` : level(sd, unit)}${r === null ? '' : `, correlation with ${report.metric ? `the ${WEEKS_BEFORE} weeks before` : 'the same people earlier'} ${r.toFixed(2)}`}.`,
      0,
    ),
    ...(report.metric
      ? wrap(
          `${n} people logged something in the last 90 days and would take part. The baseline is measured on the ${report.measuredOn} who were active when those weeks began.`,
          0,
        )
      : [`${n} people in all, both groups together.`]),
    '',
    'Smallest true change found four times in five, at the 5% level:',
    '',
    ...table([
      ['Design', 'Change', 'Of today', 'Becomes', 'People for +10%'],
      ...rows.map(({name: design, smallest, relative, needs}) =>
        smallest === null
          ? [design, 'none', '-', '-', needs ?? '-']
          : [
              design,
              change(smallest, unit),
              `${Math.round(100 * relative)}%`,
              level(baseline + smallest, unit),
              needs ?? '-',
            ],
      ),
    ]),
    '',
  ];
  if (rows.some(({smallest}) => smallest === null)) {
    lines.push('"none": not even 100% would be far enough from today.', '');
  }
  if (rows.some(({design}) => design === 'swap')) {
    const half = Math.floor(weeks / 2);
    lines.push(
      ...wrap(
        weeks
          ? `The swap takes the same ${2 * half} weeks: ${half} with one version, ${half} with the other.`
          : 'The swap assumes that each of its two periods is as long as the one the standard deviation is from, so it takes twice the time.',
        0,
      ),
      '',
    );
  }
  return [...lines, ...advice(report)].join('\n');
}

export {analysePower, baselineByHand, designs, formatPower, measureBaseline};
