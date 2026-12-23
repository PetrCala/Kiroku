/**
 * The readout of one experiment, docs/experiments.md 6.2: the setup, whether
 * the split is sound, what could have been detected, the outcome, the safety
 * checks and a verdict, in that order.
 */
/* eslint-disable import/extensions -- Node's ESM loader needs the extension */
import {
  HELD_BACK,
  MIN_CELL,
  SMALL,
  add,
  change,
  count,
  day,
  describePeople,
  formatPeople,
  interval,
  isFew,
  level,
  pValue,
  parts,
  wrap,
} from './cells.mjs';
import {cutOff} from './entry.mjs';
import {
  ACTIVE_DAYS,
  DAY,
  OUTCOMES,
  SAFETY,
  WEEK,
  WEEKS_BEFORE,
  activeAt,
  countsAt,
  endWeeks,
  weeksLogged,
} from './metrics.mjs';
import {
  crossover,
  cuped,
  detectableRatio,
  mean,
  newcombe,
  permutationTest,
  retrodesign,
  sampleRatio,
  welch,
} from './stats.mjs';
/* eslint-enable import/extensions */

/** Under this p-value the split itself is in doubt. */
const SPLIT_THRESHOLD = 0.001;
/** The level of the main outcome, both directions together. */
const LEVEL = 0.05;
/** An experiment stopped this close to its planned end (ms) ran to the end. */
const END_SLACK = 24 * 60 * 60 * 1000;
/** Chance of a false "worse" from all safety checks together. */
const SAFETY_LEVEL = 0.025;
/**
 * "Better" is only said when the data rules out that people drink this much more
 * in a night. A check that didn't go off is no proof: the smaller the groups, the
 * more often it misses a real rise.
 */
const MOST_MORE_DRINKS = 0.25;
/** Exposure lines on which the app and the server may disagree. */
const MAX_MISMATCH = 0.05;
/** The true effect assumed when nobody names one: this share of the level. */
const PLAUSIBLE = 0.1;

const VERDICTS = {
  better:
    'Better: people logged something in more of their weeks with it than without it.',
  worse:
    'Worse: people logged something in fewer of their weeks with it, or a safety check went the wrong way.',
  unclear:
    "Can't tell: the true difference can be anywhere in the interval above, which is not the same as no effect.",
  distrust:
    "Don't trust this: the split is off, so the two groups can't be compared.",
};

/**
 * The verdict, by the rule written down in the skill:
 *
 * 1. Under one full week: none.
 * 2. The split is off: don't trust this.
 * 3. A group under five people: can't tell.
 * 4. A safety check went up: worse, whatever the main outcome says.
 * 5. The main outcome's interval is all below zero, or all above it, and its
 *    p-value is under 0.05: worse, or better. Without an interval, because
 *    within each group everybody did the same, the estimate says which.
 * 6. Better, but the interval of drinks per logged night reaches past a quarter
 *    more, or a safety check that needs no product events could not be made:
 *    can't tell.
 * 7. Anything else: can't tell.
 *
 * `safetyProblems` are keys of SAFETY. `mayDrinkMore` is the first half of point
 * 6 and `notChecked` the second: `{key, why}` for every check without a result.
 * Those from product events don't stand in the way of "better". Events are off
 * until somebody switches them on, so with them nothing would ever be better.
 * The readout names them next to the verdict instead. `drinksRose` says that
 * drinks per week are higher with it. That decides nothing and is only said next
 * to "better": more of the same evenings logged are more drinks a week.
 */
function decide({
  weeks,
  splitProblems,
  main,
  safetyProblems = [],
  mayDrinkMore = false,
  notChecked = [],
  drinksRose = false,
}) {
  if (weeks < 1) {
    return {verdict: null, reasons: ['One full week has not passed yet.']};
  }
  if (splitProblems.length) {
    return {verdict: 'distrust', reasons: splitProblems};
  }
  if (!main || main.tooFew) {
    return {
      verdict: 'unclear',
      reasons: [`One of the groups has under ${MIN_CELL} people.`],
    };
  }
  const significant = main.p < LEVEL;
  const better = significant && (main.lo ?? main.estimate) > 0;
  const worse = significant && (main.hi ?? main.estimate) < 0;
  if (safetyProblems.length || worse) {
    return {
      verdict: 'worse',
      reasons: [
        ...(worse ? ['The main outcome is lower with it.'] : []),
        ...safetyProblems.map(
          key => `A safety check went up: ${SAFETY[key].name}.`,
        ),
        ...(better
          ? [
              'The main outcome is higher with it. That does not make up for it.',
            ]
          : []),
      ],
    };
  }
  const open = notChecked.filter(({key}) => !SAFETY[key].needsEvents);
  if (better && (mayDrinkMore || open.length)) {
    return {
      verdict: 'unclear',
      reasons: [
        'The main outcome is higher with it. That is not enough to call it better:',
        ...(mayDrinkMore
          ? [
              'Going by its interval, drinks per logged night can be up by over a quarter.',
            ]
          : []),
        ...open.map(
          ({key}) =>
            `There were too few people to calculate ${SAFETY[key].name}. A check that could not be made is not one that was passed.`,
        ),
      ],
    };
  }
  return {
    verdict: better ? 'better' : 'unclear',
    reasons:
      better && drinksRose
        ? [
            "Drinks per week are higher with it as well. The log can't tell more logging from more drinking.",
          ]
        : [],
  };
}

const toMinute = ms => Math.floor(ms / 60000);

/**
 * Whether this is a look before the end, and what to say about the end. The
 * error rates hold for one look at the planned end and for no other.
 */
function checkEnd(entry, readAt) {
  const planned = entry.planned_end_at ?? null;
  const running = entry.status === 'running';
  const on = ms => new Date(ms).toISOString().slice(0, 10);
  const everybody = entry.steps.find(step => step.treatment === 100);
  if (planned === null) {
    return {
      planned,
      early: running,
      why: running ? 'it is still running' : null,
      note: 'No planned end is on record, so nobody can tell whether it was read, or stopped, on a day chosen for its result.',
    };
  }
  const cutShort = [
    [entry.stopped_at, 'it was stopped on'],
    [everybody?.at, 'everybody got it on'],
  ].find(([at]) => at !== undefined && at < planned - END_SLACK);
  if (cutShort) {
    const [at, what] = cutShort;
    return {
      planned,
      early: true,
      why: `${what} ${on(at)} and was meant to run until ${on(planned)}`,
    };
  }
  if (readAt < planned) {
    return {
      planned,
      early: true,
      why: `it was read on ${on(readAt)} and is meant to run until ${on(planned)}`,
    };
  }
  const ranOn = running || entry.stopped_at > planned + END_SLACK;
  return {
    planned,
    early: false,
    why: null,
    ...(ranOn && {
      note: 'It ran on after its planned end. Only the time up to that is compared, so the result does not depend on the day somebody reads it.',
    }),
  };
}

/** What to compare over which weeks, from the entry's history. */
function plan(entry, readAt) {
  const first = entry.steps.find(step => step.treatment > 0);
  if (!first || first.at > readAt) {
    return {problem: 'Nobody has had the feature yet.'};
  }
  if (first.treatment === 100) {
    return {problem: 'Everybody had the feature from the start.'};
  }
  const notes = [];
  const start = toMinute(first.at);
  const everybody = entry.steps.find(step => step.treatment === 100);
  // Stopping a few hours early must not cost the comparison its last week.
  const planned = entry.planned_end_at ?? Infinity;
  const stopped = entry.stopped_at ?? Infinity;
  const stoppedOnTime = stopped >= planned - END_SLACK;
  let end = toMinute(
    Math.min(readAt, planned, stoppedOnTime ? Infinity : stopped),
  );
  if (everybody && toMinute(everybody.at) < end) {
    end = Math.max(start, toMinute(everybody.at));
    notes.push(
      `Everybody has had it since ${day(end)}, so there is nobody to compare with after that day.`,
    );
  }
  const wholeWeeks = (from, to) => Math.max(0, Math.floor((to - from) / WEEK));
  if (entry.swapped_at && toMinute(entry.swapped_at) < end) {
    const swap = toMinute(entry.swapped_at);
    const lengths = [wholeWeeks(start, swap), wholeWeeks(swap, end)];
    const weeks = Math.min(...lengths);
    if (weeks >= 1) {
      if (lengths[0] !== lengths[1]) {
        notes.push(
          `The periods were ${lengths.join(' and ')} whole weeks long. Only the first ${weeks === 1 ? 'week' : `${weeks} weeks`} of each is compared, so that both are equally long.`,
        );
      }
      return {
        design: 'swap',
        start,
        end,
        periods: [
          {from: start, weeks},
          {from: swap, weeks},
        ],
        weeks: 2 * weeks,
        share: first.treatment,
        shares: [first.treatment, 0, 100 - first.treatment],
        last: first.treatment,
        notes,
      };
    }
    end = swap;
    notes.push(
      'The groups traded places, but one of the two periods is under a full week. Only the time before the trade is compared.',
    );
  }
  const weeks = wholeWeeks(start, end);
  // A share raised after the last whole week moved nobody within it.
  const last = entry.steps
    .filter(step => toMinute(step.at) < start + Math.max(1, weeks) * WEEK)
    .reduce((max, step) => Math.max(max, step.treatment), first.treatment);
  const lastShare = Math.min(last, 100);
  return {
    design: 'split',
    start,
    end,
    periods: [{from: start, weeks}],
    weeks,
    share: first.treatment,
    shares: [first.treatment, lastShare - first.treatment, 100 - lastShare],
    last: lastShare,
    notes,
  };
}

/** `treatment`, `control`, or `moved` for whoever changed group on the way. */
function groupOf(person, id, {share, last}) {
  const bucket = person.buckets[id];
  if (bucket < cutOff(share)) {
    return 'treatment';
  }
  return bucket < cutOff(last) ? 'moved' : 'control';
}

/** Whether something happened in the weeks that are compared. */
function during({periods}, at) {
  return periods.some(
    ({from, weeks}) => at >= from && at < from + weeks * WEEK,
  );
}

/**
 * One number per person, compared between the groups. In a swap it's each
 * person's first period minus their second. Only people who have the number are
 * in it. `people` is how many, as it is: `sizesFor` says how it may be printed.
 */
function compare(groups, periods, {measure, before, yesNo}, rounds) {
  const swap = periods.length === 2;
  const values = people =>
    people
      .map(person => ({
        y: periods.map(({from, weeks}) => measure(person, from, weeks)),
        x:
          before && !swap
            ? before(
                person,
                periods[0].from - WEEKS_BEFORE * WEEK,
                WEEKS_BEFORE,
              )
            : 0,
      }))
      .filter(({y}) => y.every(value => value !== null));
  const t = values(groups.treatment);
  const c = values(groups.control);
  const people = {treatment: t.length, control: c.length};
  if (t.length < MIN_CELL || c.length < MIN_CELL) {
    return {people, tooFew: true};
  }
  if (
    yesNo &&
    [t, c].some(list => periods.some((_, i) => isFew(list.map(({y}) => y[i]))))
  ) {
    return {people, fewDid: true};
  }
  if (swap) {
    const change1 = t.map(({y}) => y[0] - y[1]);
    const change2 = c.map(({y}) => y[0] - y[1]);
    const {p, pHigher, lo, hi} = permutationTest({
      yT: change1,
      yC: change2,
      ...(rounds && {rounds}),
    });
    const half = value => (value === null ? null : value / 2);
    // Each group weighs the same, as in the estimate. Averages over all people
    // would follow the larger group, and with it what changed for everybody.
    const average = (first, second) =>
      (mean(t.map(({y}) => y[first])) + mean(c.map(({y}) => y[second]))) / 2;
    return {
      people,
      ...crossover(change1, change2),
      lo: half(lo),
      hi: half(hi),
      p,
      pHigher,
      with: average(0, 1),
      without: average(1, 0),
    };
  }
  const [yT, yC] = [t, c].map(list => list.map(({y}) => y[0]));
  // Whoever has no such past gets the average one, which says nothing on them.
  const known = [...t, ...c].map(({x}) => x).filter(x => x !== null);
  const usual = known.length ? mean(known) : 0;
  const [xT, xC] = [t, c].map(list => list.map(({x}) => x ?? usual));
  const raw = yesNo
    ? newcombe(add(yT), yT.length, add(yC), yC.length)
    : welch(yT, yC);
  const {p, pHigher, lo, hi} = permutationTest({
    yT,
    yC,
    xT,
    xC,
    ...(rounds && {rounds}),
  });
  return {
    people,
    ...cuped({yT, xT, yC, xC}),
    adjusted: !!before,
    lo,
    hi,
    p,
    pHigher,
    with: mean(yT),
    without: mean(yC),
    raw: {estimate: raw.estimate, lo: raw.lo, hi: raw.hi},
  };
}

/** Sound split? The sizes, and how the same people behaved before. */
function checkSplit({groups, timeline, entry, override, rounds}) {
  const sizes = [groups.treatment, groups.moved, groups.control].map(
    list => list.length,
  );
  const ratio = sampleRatio(sizes, timeline.shares);
  const problems = [];
  if (ratio.p < SPLIT_THRESHOLD) {
    problems.push('The sizes of the groups do not fit the shares.');
  }
  const past = [
    {
      from: timeline.start - WEEKS_BEFORE * WEEK,
      weeks: WEEKS_BEFORE,
    },
  ];
  const before = ['weeks_logged', 'sessions_per_week'].map(key => {
    const {name, unit, measure} = OUTCOMES[key];
    const result = compare(groups, past, {measure}, rounds);
    if (!result.tooFew && result.p < SPLIT_THRESHOLD) {
      problems.push(`The groups already differed before the start: ${name}.`);
    }
    return {key, name, unit, ...result};
  });
  if (override !== undefined && entry.status === 'running') {
    problems.push(
      `A remote override sets the flag to ${override} for everybody, so there are no two groups.`,
    );
  }
  return {ratioP: ratio.p, before, problems};
}

/** What the test could find, from the standard error it really had. */
function sensitivity(result, unit, assumed) {
  const smallest = detectableRatio(result.df) * result.se;
  const {power, typeS, typeM} = retrodesign({
    effect: assumed,
    se: result.se,
    df: result.df,
  });
  return {
    smallest,
    from: result.without,
    assumed,
    power,
    wrongDirection: typeS,
    overstates: typeM,
    unit,
  };
}

/** Accounts made since the start: no past to adjust for, no verdict. */
function newAccounts({people, id, timeline, joined, rounds}) {
  if (timeline.design === 'swap') {
    return null;
  }
  const {start, weeks} = timeline;
  const end = start + weeks * WEEK;
  const groups = {treatment: [], control: [], moved: []};
  for (const person of people) {
    if (person.signup >= start && end - person.signup >= WEEK) {
      groups[groupOf(person, id, timeline)].push(
        weeksLogged(
          person,
          person.signup,
          Math.floor((end - person.signup) / WEEK),
        ),
      );
    }
  }
  // How many there are in all is `joined` in the setup. The sizes here must not
  // give it away when it's hidden, nor each other when it isn't.
  const all = people.filter(person => person.signup >= start).length;
  const [treatment, control] = [groups.treatment, groups.control].map(
    list => list.length,
  );
  const shown = parts([treatment, control, all - treatment - control]);
  const sizes =
    joined === all
      ? {treatment: shown[0], control: shown[1]}
      : {treatment: HELD_BACK, control: HELD_BACK};
  if (treatment < MIN_CELL || control < MIN_CELL) {
    return {people: sizes, tooFew: true};
  }
  const {lo, hi} = permutationTest({
    yT: groups.treatment,
    yC: groups.control,
    ...(rounds && {rounds}),
  });
  return {
    people: sizes,
    with: mean(groups.treatment),
    without: mean(groups.control),
    estimate: mean(groups.treatment) - mean(groups.control),
    lo,
    hi,
  };
}

/**
 * The same comparison among people who reached the place that differs, in either
 * group. Only those who share usage data are known.
 */
function exposedOnly({groups, id, timeline, rounds}) {
  const exposures = person =>
    person.events.filter(
      event =>
        event.event === 'experiment_exposed' &&
        event.experiment === id &&
        during(timeline, event.at),
    );
  const reached = Object.fromEntries(
    Object.entries(groups).map(([group, list]) => [
      group,
      list.filter(person => exposures(person).length > 0),
    ]),
  );
  const everybody = Object.values(reached).flat();
  if (!everybody.length) {
    return null;
  }
  const disagreeing = everybody.filter(person =>
    exposures(person).some(({matches}) => matches === false),
  ).length;
  const sizes = [reached.treatment, reached.moved, reached.control].map(
    list => list.length,
  );
  // Those who changed group are in the p-value and printed nowhere.
  const missed = groups.moved.length - reached.moved.length;
  return {
    ...compare(reached, timeline.periods, OUTCOMES.weeks_logged, rounds),
    ratioP: [...sizes, missed].some(n => count(n) === SMALL)
      ? null
      : sampleRatio(sizes, timeline.shares).p,
    disagreeing: count(disagreeing),
    disagree:
      disagreeing >= MIN_CELL && disagreeing / everybody.length > MAX_MISMATCH,
  };
}

/**
 * Why nothing can be worked out from product events, or null when it can. A part
 * of the time compared isn't enough: the rest would look like people who did
 * nothing.
 */
function eventsMissing({events, people}, timeline) {
  if (events.since === null) {
    return 'notPulled';
  }
  if (events.since > timeline.start) {
    return 'partial';
  }
  return people.some(person =>
    person.events.some(({at}) => during(timeline, at)),
  )
    ? null
    : 'none';
}

/** Everybody by what they are to this experiment, as known at its start. */
function sortPeople({people, id, timeline, useEvents}) {
  const groups = {treatment: [], control: [], moved: []};
  const outside = {quiet: 0, robots: 0, testers: 0, joined: 0};
  const onTestBuild = person =>
    person.events.some(
      ({at, install}) =>
        during(timeline, at) && ['internal', 'adhoc', 'dev'].includes(install),
    );
  for (const person of people) {
    if (person.signup >= timeline.start) {
      outside.joined += 1;
    } else if (!activeAt(person, timeline.start)) {
      outside.quiet += 1;
    } else if (!countsAt(person, timeline.start)) {
      outside.robots += 1;
    } else if (useEvents && onTestBuild(person)) {
      outside.testers += 1;
    } else {
      groups[groupOf(person, id, timeline)].push(person);
    }
  }
  return {groups, outside};
}

/**
 * How many there are of each kind, as it may be printed. Together they are the
 * people of the line at the top, so no small number may be what remains of it.
 * When there are only a few outside the two groups, their number is hidden, and
 * the one at the top with it.
 */
function describeKinds({groups, outside}) {
  const counts = {
    treatment: groups.treatment.length,
    control: groups.control.length,
    moved: groups.moved.length,
    ...outside,
  };
  const [treatment, control, ...rest] = Object.values(counts);
  const small = [treatment, control].some(n => count(n) === SMALL);
  const hideTotal = count(add(rest)) === SMALL;
  const shown = hideTotal
    ? [count(treatment), count(control), ...rest.map(() => HELD_BACK)]
    : parts(Object.values(counts), {spare: small ? [] : [0, 1]});
  return {
    kinds: Object.fromEntries(
      Object.keys(counts).map((kind, i) => [kind, shown[i]]),
    ),
    hideTotal,
  };
}

/**
 * Turns the sizes of a result into what may be printed. The groups are printed
 * in the setup, so 27 of 30 says that three are missing. The same goes for two
 * results next to each other: who opened logging, and who got to a first drink.
 */
function sizesFor(groups, kinds) {
  const printed = {treatment: [], control: []};
  const size = (group, n) => {
    if (kinds[group] === HELD_BACK) {
      return HELD_BACK;
    }
    if (n > 0 && count(groups[group].length - n) === SMALL) {
      return `all but ${SMALL}`;
    }
    if (printed[group].some(m => count(Math.abs(m - n)) === SMALL)) {
      return count(n) === SMALL ? SMALL : HELD_BACK;
    }
    if (n >= MIN_CELL) {
      printed[group].push(n);
    }
    return count(n);
  };
  return ({people, ...result}) => ({
    ...result,
    people: {
      treatment: size('treatment', people.treatment),
      control: size('control', people.control),
    },
  });
}

/**
 * Everything the readout says. `plausible` is the true effect to assume for the
 * main outcome, as a share (0.05 is five points). `rounds` is for
 * simulations: fewer relabellings, and nothing on what could have been detected,
 * which takes longer than all the rest.
 */
function analyse({data, flag, entry, plausible, rounds}) {
  const report = {
    flag,
    who: describePeople(data),
    entry,
    running: entry.status === 'running',
    end: checkEnd(entry, data.readAt),
    override: data.flags[flag] ?? null,
    timeline: plan(entry, data.readAt),
  };
  const {timeline} = report;
  if (timeline.problem) {
    return {...report, verdict: {verdict: null, reasons: [timeline.problem]}};
  }
  if (!data.ids.includes(entry.id)) {
    throw new Error(
      `The pulled data has no groups for ${entry.id}. Run \`pull --experiment-id ${entry.id}\`.`,
    );
  }

  const {id} = entry;
  const missing = eventsMissing(data, timeline);
  const sorted = sortPeople({
    people: data.people,
    id,
    timeline,
    useEvents: missing === null,
  });
  const {groups} = sorted;
  const {kinds, hideTotal} = describeKinds(sorted);
  report.people = kinds;
  if (hideTotal) {
    Object.assign(report.who, {people: HELD_BACK, signInAccounts: HELD_BACK});
  }
  report.events = {missing, since: data.events.since};
  const withSizes = sizesFor(groups, kinds);
  // The degrees of freedom are about as many as the people, so they stay in here.
  const withoutDf = ({df, ...result}) => result;

  const {ratioP, before, problems} = checkSplit({
    groups,
    timeline,
    entry,
    override: data.flags[flag],
    rounds,
  });
  const split = {
    // It is worked out from the sizes, so they can be worked out from it.
    ratioP: ['treatment', 'control', 'moved'].some(
      group => typeof kinds[group] === 'string',
    )
      ? null
      : ratioP,
    before: before.map(withSizes).map(withoutDf),
    problems,
  };
  report.split = split;
  const exposed =
    timeline.weeks >= 1 && missing === null
      ? exposedOnly({groups, id, timeline, rounds})
      : null;
  if (exposed?.disagree) {
    split.problems.push(
      'The app and the server disagree about the group of too many people.',
    );
  }
  if (timeline.weeks < 1 || split.problems.length) {
    // Results that can't be read are not shown, so that nobody reads them.
    return {
      ...report,
      verdict: decide({
        weeks: timeline.weeks,
        splitProblems: split.problems,
      }),
    };
  }

  const describeExposed = result => {
    const shown = withSizes(result);
    return {
      ...shown,
      // With one size and the p-value the other can be worked out.
      ratioP: [...Object.values(shown.people), kinds.moved].some(
        n => typeof n === 'string',
      )
        ? null
        : result.ratioP,
    };
  };
  const measured = defs =>
    Object.entries(defs).map(([key, def]) => ({
      key,
      name: def.name,
      unit: def.unit,
      ...(def.info && {info: true}),
      ...(def.note && {note: def.note}),
      ...(def.needsEvents && missing
        ? {notMeasured: missing}
        : withSizes(compare(groups, timeline.periods, def, rounds))),
    }));
  const outcomes = measured(OUTCOMES);
  const main = outcomes[0];

  if (!rounds && !main.tooFew && main.se > 0) {
    const today = mean(
      [...groups.treatment, ...groups.control].map(person =>
        weeksLogged(person, timeline.start - WEEKS_BEFORE * WEEK, WEEKS_BEFORE),
      ),
    );
    report.sensitivity = sensitivity(
      main,
      main.unit,
      plausible ?? PLAUSIBLE * today,
    );
    report.sensitivity.others = outcomes
      .slice(1)
      .filter(({se}) => se > 0)
      .map(({name, unit, se, df, without}) => ({
        name,
        unit,
        smallest: detectableRatio(df) * se,
        from: without,
      }));
  }

  const safety = measured(SAFETY);
  // Whatever the reason, a check without a result was not passed.
  const checks = safety.filter(check => !check.info);
  const checked = checks.filter(({estimate}) => estimate !== undefined);
  const notChecked = checks
    .filter(({estimate}) => estimate === undefined)
    .map(({key, notMeasured}) => ({key, why: notMeasured ?? 'tooFew'}));
  const threshold = SAFETY_LEVEL / Math.max(1, checked.length);
  for (const check of checked) {
    check.against = check.estimate > 0 && check.pHigher < threshold;
  }
  Object.assign(report, {
    outcomes: outcomes.map(withoutDf),
    exposed: exposed && withoutDf(describeExposed(exposed)),
    newcomers: newAccounts({
      people: data.people,
      id,
      timeline,
      joined: kinds.joined,
      rounds,
    }),
    safety: safety.map(withoutDf),
    safetyThreshold: threshold,
  });
  const nightly = safety.find(({key}) => key === 'drinks_per_night');
  const verdict = decide({
    weeks: timeline.weeks,
    splitProblems: [],
    main,
    mayDrinkMore:
      !nightly.tooFew &&
      (nightly.hi ?? nightly.estimate) > MOST_MORE_DRINKS * nightly.without,
    notChecked,
    safetyProblems: safety.filter(c => c.against).map(({key}) => key),
    drinksRose: safety.some(
      ({key, estimate}) => key === 'drinks' && estimate > 0,
    ),
  });
  report.verdict = {...verdict, notChecked};
  return report;
}

// ---- text -------------------------------------------------------------------
const NOT_MEASURED = {
  none: 'product events are off by default',
  notPulled: 'events were not pulled',
  partial: 'events do not reach back to the start',
};
/** The checks without a result, by the reason. */
function formatNotChecked(notChecked = []) {
  const reasons = {
    ...NOT_MEASURED,
    tooFew: `a group has under ${MIN_CELL} people for it`,
  };
  return Object.entries(reasons).flatMap(([why, text]) => {
    const names = notChecked
      .filter(check => check.why === why)
      .map(({key}) => SAFETY[key].name);
    return names.length
      ? wrap(`Not checked, because ${text}: ${names.join(', ')}.`)
      : [];
  });
}

/** Who is not compared, in the order it's decided. */
const NOT_COMPARED = {
  joined: 'signed up since the start',
  quiet: `older, logged nothing in those ${ACTIVE_DAYS} days`,
  robots: 'robots, by what was known at the start',
  testers: 'seen on test builds',
  moved: 'changed group when the share was raised',
};

function describeSizes({treatment, control}, swap) {
  return swap
    ? `${treatment} had it first, ${control} second`
    : `${treatment} with it, ${control} without`;
}

function formatResult(result, swap, {withP = true} = {}) {
  if (result.notMeasured) {
    return [
      `  ${result.name}: not measured, ${NOT_MEASURED[result.notMeasured]}`,
    ];
  }
  if (result.tooFew) {
    return [
      `  ${result.name}: not calculated, a group has under ${MIN_CELL} people (${describeSizes(result.people, swap)})`,
    ];
  }
  if (result.fewDid) {
    return wrap(
      `${result.name}: not shown, because under ${MIN_CELL} people in a group did or did not`,
    );
  }
  const {unit} = result;
  const lines = [
    `  ${result.name}: ${level(result.with, unit)} with it, ${level(result.without, unit)} without`,
    `    ${result.adjusted ? 'adjusted' : 'difference'}  ${change(result.estimate, unit)}, ${interval(result, unit)}${withP ? `, p ${pValue(result.p)}` : ''}`,
  ];
  if (result.adjusted) {
    lines.push(
      `    as seen   ${change(result.raw.estimate, unit)}, ${interval(result.raw, unit)}`,
      `    The weeks before explain ${Math.round(100 * result.reduction)}% of the variance.`,
    );
  }
  return lines;
}

/** Said twice, in the setup and at the verdict, because it changes how to read it. */
function formatEnd({end}) {
  return [
    ...(end.early
      ? wrap(
          `A LOOK BEFORE THE END: ${end.why}. The 5% error rate holds for one look at the planned end. Looking or stopping earlier raises it: five looks give about 15% false alarms.`,
        )
      : []),
    ...(end.note ? wrap(end.note) : []),
  ];
}

/** What product events can't be used for here, or what they were used for. */
function formatEvents({people, events: {missing, since}}) {
  if (missing === null) {
    if (people.testers === 0) {
      return [];
    }
    return wrap(
      'Test builds are known from events sent since the start. The change has no say in which build somebody runs, so leaving them out favours neither group.',
    );
  }
  if (missing === 'none') {
    return [];
  }
  return wrap(
    `${missing === 'partial' ? `Product events were read back to ${day(since)} only, after the start` : 'Product events were not pulled'}. Nothing is worked out from a part of them: no checks that need them, no result for people who reached it, and people on test builds are not left out. \`pull --event-days\` reads up to 180 days.`,
  );
}

function formatSetup(report) {
  const {entry, timeline, people, flag, end} = report;
  const swap = timeline.design === 'swap';
  const ms = value => new Date(value).toISOString().slice(0, 10);
  const lines = [
    `  ${flag}, id ${entry.id}, from version ${entry.min_version}, ${report.running ? 'still running' : `stopped ${ms(entry.stopped_at)}`}`,
    `  Shares: ${entry.steps.map(({at, treatment}) => `${treatment}% from ${ms(at)}`).join(', ')}${entry.swapped_at ? `, groups traded places ${ms(entry.swapped_at)}` : ''}`,
  ];
  lines.push(
    `  Planned end: ${end.planned === null ? 'none on record' : ms(end.planned)}`,
    ...formatEnd(report),
  );
  if (timeline.problem) {
    return lines;
  }
  lines.push(
    `  Compared: ${timeline.periods.map(({from, weeks}) => `${weeks} whole week${weeks === 1 ? '' : 's'} from ${day(from)}`).join(' with ')}`,
    `  People active in the ${ACTIVE_DAYS} days before the start: ${describeSizes(people, swap)}`,
  );
  const rest = Object.entries(NOT_COMPARED).filter(
    ([kind]) => people[kind] !== 0,
  );
  if (rest.length) {
    const width = Math.max(
      ...rest.map(([kind]) => String(people[kind]).length),
    );
    lines.push(
      '  Not compared:',
      ...rest.map(
        ([kind, text]) =>
          `    ${String(people[kind]).padStart(width)}  ${text}`,
      ),
    );
  }
  lines.push(
    ...wrap(
      `Counted by the group each account belongs to, whether or not it saw the change or runs version ${entry.min_version}.`,
    ),
    ...formatEvents(report),
  );
  for (const note of timeline.notes) {
    lines.push(...wrap(note));
  }
  if (report.override !== null && !report.running) {
    lines.push(
      `  A remote override now sets the flag to ${report.override} for everybody.`,
    );
  }
  return lines;
}

function formatSplit({split, timeline}) {
  const swap = timeline.design === 'swap';
  const lines = [
    split.ratioP === null
      ? '  Sizes of the groups against the shares: checked, but the p-value would give a small group away'
      : `  Sizes of the groups against the shares: p ${pValue(split.ratioP)} (in doubt under ${SPLIT_THRESHOLD})`,
    `  The same people in the ${WEEKS_BEFORE} weeks before, which should match:`,
  ];
  for (const result of split.before) {
    lines.push(
      result.tooFew
        ? `    ${result.name}: under ${MIN_CELL} people in a group (${describeSizes(result.people, swap)})`
        : `    ${result.name}: ${level(result.with, result.unit)} against ${level(result.without, result.unit)}, p ${pValue(result.p)}`,
    );
  }
  lines.push(
    ...(split.problems.length
      ? split.problems.flatMap(problem => wrap(`PROBLEM: ${problem}`))
      : ['  Nothing wrong found.']),
  );
  return lines;
}

function formatSensitivity(found) {
  if (!found) {
    return [
      '  Not calculated: too few people, or within a group everybody is the same.',
    ];
  }
  const {unit} = found;
  const percent = value =>
    value < 0.01 ? 'under 1%' : `${Math.round(100 * value)}%`;
  return [
    ...wrap(
      `Smallest true change in ${OUTCOMES.weeks_logged.name} it finds four times in five: ${change(found.smallest, unit)}, from ${level(found.from, unit)}.`,
    ),
    ...found.others.map(
      other =>
        `  The same for ${other.name}: ${change(other.smallest, other.unit)}, from ${level(other.from, other.unit)}`,
    ),
    ...wrap(
      `If the change is really worth ${change(found.assumed, unit)} (--plausible sets this), a test like this one comes out significant ${percent(found.power)} of the time. When it does, it overstates the change ${found.overstates.toFixed(1)} times on average and points the wrong way in ${percent(found.wrongDirection)} of cases.`,
    ),
  ];
}

function formatReport(report) {
  const {timeline, verdict} = report;
  const swap = timeline.design === 'swap';
  const lines = [
    ...formatPeople(report.who),
    '',
    '1. The setup',
    ...formatSetup(report),
  ];
  if (!timeline.problem) {
    lines.push('', '2. Is the split sound?', ...formatSplit(report));
    if (report.outcomes) {
      lines.push(
        '',
        '3. What it could have detected',
        ...formatSensitivity(report.sensitivity),
        '',
        `4. The outcome${swap ? ', each person compared with themselves' : ''}`,
        ...report.outcomes.flatMap((result, i) => [
          ...formatResult(result, swap),
          ...(i === 0
            ? ['    (the main one, and the only one the verdict uses)']
            : []),
        ]),
        ...wrap(
          `"Still logging" means something logged in the last ${endWeeks(timeline.periods[0].weeks) === 1 ? 'week' : 'two weeks'} of ${swap ? 'each period' : 'the time compared'}. Intervals and p-values come from 10,000 random relabellings of the same people.${swap ? '' : ' "As seen" is before the adjustment: Newcombe\'s interval for still logging, Welch\'s for the others.'}`,
        ),
      );
      if (swap) {
        const [main] = report.outcomes;
        lines.push(
          ...wrap(
            `What changed for everybody between the periods is removed${main.tooFew ? '' : ` (${change(-main.period, main.unit)} in the main outcome)`}. A habit left over from the first period is not: it makes the difference look smaller.`,
          ),
        );
      }
      if (report.exposed) {
        lines.push(
          '',
          '  Only people who reached the place that differs, from product events:',
          ...formatResult(
            {
              ...report.exposed,
              name: OUTCOMES.weeks_logged.name,
              unit: 'share',
            },
            swap,
          ),
          `    ${describeSizes(report.exposed.people, swap)}; ${report.exposed.ratioP === null ? '' : `sizes against the shares p ${pValue(report.exposed.ratioP)}; `}app and server disagree on ${report.exposed.disagreeing}`,
          ...wrap(
            '(Reaching it comes after the start, and only people who share usage data are known. If the change decides who gets there, these two groups are not alike. It helps to read the result above and never replaces it.)',
            4,
          ),
        );
      } else {
        lines.push(
          '',
          ...wrap(
            `No result for people who reached the place that differs: ${NOT_MEASURED[report.events.missing] ?? 'no exposures are known'}.`,
          ),
        );
      }
      if (report.newcomers) {
        lines.push(
          '',
          `  Accounts made since the start (${describeSizes(report.newcomers.people, false)}), not part of the above:`,
          ...formatResult(
            {
              ...report.newcomers,
              name: 'share of their own weeks with something logged',
              unit: 'share',
            },
            false,
            {withP: false},
          ),
          ...wrap(
            '(Robots among them are left out by all that was known at the pull.)',
            4,
          ),
        );
      }
      lines.push(
        '',
        '5. Safety checks',
        ...report.safety.flatMap(check => [
          ...formatResult(check, swap),
          ...(check.against ? ['    WENT THE WRONG WAY'] : []),
          ...(check.note && !check.tooFew ? wrap(`(${check.note})`, 4) : []),
        ]),
        ...wrap(
          `A check counts against the change when it went up with a one-sided p under ${report.safetyThreshold.toFixed(4)}. Going down never counts in its favour, fewer drinks included.`,
        ),
      );
    } else {
      const why =
        timeline.weeks < 1
          ? 'one full week has not passed'
          : 'the split is off';
      lines.push(
        '',
        '3. What it could have detected, 4. The outcome, 5. Safety checks',
        `  Not shown: ${why}.`,
      );
    }
  }
  lines.push(
    '',
    '6. Verdict',
    ...(verdict.verdict
      ? wrap(VERDICTS[verdict.verdict])
      : ['  No verdict yet.']),
    ...verdict.reasons.flatMap(reason => wrap(reason)),
    ...formatNotChecked(verdict.notChecked),
    ...(verdict.verdict ? formatEnd(report) : []),
  );
  return lines.join('\n');
}

export {
  DAY,
  VERDICTS,
  analyse,
  checkEnd,
  checkSplit,
  compare,
  decide,
  formatReport,
  groupOf,
  plan,
};
