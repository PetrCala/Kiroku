/** Counts, funnel and logging speed from `product_event` lines. */
/* eslint-disable import/extensions -- Node's ESM loader needs the extension */
import {
  HELD_BACK,
  MIN_CELL,
  SMALL,
  count,
  describePeople,
  formatPeople,
  parts,
  rate,
  table,
  wrap,
} from './cells.mjs';
import {DAY} from './metrics.mjs';
import {median, quantile} from './stats.mjs';
/* eslint-enable import/extensions */

const NAMES = [
  'experiment_exposed',
  'app_opened',
  'tab_viewed',
  'logging_opened',
  'logging_first_drink',
  'logging_finished',
];
const TABS = ['home', 'friends', 'statistics', 'settings'];
const MODES = {live: 'Live', past: 'After the fact'};

/** A number of events. Hidden when it comes from under five people. */
function eventCount(list) {
  const people = new Set(list.map(({person}) => person)).size;
  return people > 0 && people < MIN_CELL ? SMALL : list.length;
}

function peopleOf(list) {
  return new Set(list.map(({person}) => person)).size;
}

/** The latest app version each person was seen on. */
function versions(events) {
  const latest = new Map();
  for (const event of events) {
    const seen = latest.get(event.person);
    if (!seen || event.at >= seen.at) {
      latest.set(event.person, event);
    }
  }
  const counts = new Map();
  for (const {version, platform} of latest.values()) {
    const key = `${platform} ${version}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const rows = [...counts].sort((a, b) =>
    b[0].localeCompare(a[0], 'en', {numeric: true}),
  );
  const shown = parts(rows.map(([, n]) => n));
  return rows.map(([key], i) => ({version: key, people: shown[i]}));
}

/** The funnel and the speed of one way of logging. */
function funnel(events, mode) {
  const of = (name, outcome) =>
    events.filter(
      event =>
        event.event === name &&
        event.mode === mode &&
        (!outcome || event.outcome === outcome),
    );
  const opened = of('logging_opened');
  const first = of('logging_first_drink');
  const finished = of('logging_finished');
  const discarded = of('logging_finished', 'discarded');
  const byPerson = new Map();
  for (const {person, seconds} of first) {
    byPerson.set(person, [...(byPerson.get(person) ?? []), seconds]);
  }
  const medians = [...byPerson.values()].map(median);
  const enough = medians.length >= MIN_CELL;
  return {
    mode,
    opened: {times: eventCount(opened), people: count(peopleOf(opened))},
    firstDrink: {times: eventCount(first), people: count(peopleOf(first))},
    finished: {
      times: eventCount(finished),
      people: count(peopleOf(finished)),
    },
    peopleWhoGaveUpOnce: rate(peopleOf(discarded), peopleOf(finished)),
    secondsToFirstDrink: enough
      ? {
          people: medians.length,
          median: median(medians),
          p25: quantile(medians, 0.25),
          p75: quantile(medians, 0.75),
        }
      : null,
  };
}

/** Everything the last `days` days of events say about people in the store app. */
function analyseEvents(data, days) {
  const now = Math.floor(data.readAt / 60000);
  const from = now - days * DAY;
  const all = data.people.flatMap(({id, events}) =>
    events.filter(({at}) => at >= from).map(event => ({...event, person: id})),
  );
  const events = all.filter(({install}) => install === 'store');
  const report = {
    who: describePeople(data),
    days,
    source: data.events.source,
    pulledSince: data.events.since,
    lines: {
      read: data.events.read,
      repeated: data.events.repeated,
      malformed: data.events.unknown,
      fromAccountsLeftOut: data.events.leftOut,
      fromTestBuilds: eventCount(all.filter(e => e.install !== 'store')),
    },
    tooFewDays: data.events.since === null || data.events.since > from + DAY,
    found: events.length > 0,
  };
  if (!events.length) {
    return report;
  }
  const people = peopleOf(events);
  const named = name => events.filter(({event}) => event === name);
  const tabs = named('tab_viewed');
  const counts = NAMES.map(name => {
    const list = named(name);
    const both = Object.keys(MODES).map(mode =>
      peopleOf(list.filter(event => event.mode === mode)),
    );
    // The two ways of logging are printed below. When one of them is hidden,
    // it's what remains of their sum.
    const [few, many] = both.sort((a, b) => a - b);
    return count(few) === SMALL && many >= MIN_CELL
      ? {event: name, times: HELD_BACK, people: HELD_BACK}
      : {event: name, times: eventCount(list), people: count(peopleOf(list))};
  });
  if (counts.some(({times}) => typeof times === 'string')) {
    // The lines read less all others would be the hidden kind of event.
    report.lines.fromAccountsLeftOut = HELD_BACK;
  }
  return {
    ...report,
    people: count(people),
    counts,
    tabs: TABS.map(tab => ({
      tab,
      people: rate(peopleOf(tabs.filter(e => e.tab === tab)), people),
    })),
    logging: Object.keys(MODES).map(mode => funnel(events, mode)),
    versions: versions(events),
  };
}

function formatEvents(report) {
  const {lines: lineCounts} = report;
  const lines = [
    ...formatPeople(report.who),
    '',
    `Product events, last ${report.days} days`,
  ];
  if (report.source === null) {
    lines.push(
      ...wrap(
        'Events were not pulled (--event-days 0). Run `pull` again without it.',
      ),
    );
    return lines.join('\n');
  }
  lines.push(
    ...wrap(
      `Read from the ${report.source} log bucket: ${lineCounts.read} lines, ${lineCounts.repeated} sent twice, ${lineCounts.malformed} not on the list, ${lineCounts.fromAccountsLeftOut} from accounts left out, ${lineCounts.fromTestBuilds} from test builds.`,
    ),
  );
  if (!report.found) {
    lines.push(
      '',
      ...wrap(
        "No product events from people using the store app. That says nothing about what people do: events are off by default. They need PRODUCT_EVENTS on in the build and the person's own yes in Settings > Privacy (docs/experiments.md 3 and 4).",
      ),
    );
    return lines.join('\n');
  }
  if (report.tooFewDays) {
    lines.push(
      '  The pulled data reaches back less than that. Use `pull --event-days`.',
    );
  }
  lines.push(
    ...wrap(
      `${report.people} people. They chose to share this, so the numbers describe them and not everybody.`,
    ),
    '',
    ...table([
      ['Event', 'Times', 'People'],
      ...report.counts.map(row => [row.event, row.times, row.people]),
    ]),
    '',
    'Tabs: share of these people who opened each at least once',
    ...table(report.tabs.map(({tab, people}) => [tab, people])),
    '',
    'Logging. A session counts in the run of the app that started it, so an old one reopened is not here',
    ...table([
      [
        '',
        'Opened',
        'First drink',
        'Finished',
        'Gave up at least once',
        'Seconds to first drink',
      ],
      ...report.logging.map(row => [
        MODES[row.mode],
        `${row.opened.times} (${row.opened.people})`,
        `${row.firstDrink.times} (${row.firstDrink.people})`,
        `${row.finished.times} (${row.finished.people})`,
        row.peopleWhoGaveUpOnce,
        row.secondsToFirstDrink
          ? `${row.secondsToFirstDrink.median} (${row.secondsToFirstDrink.p25} to ${row.secondsToFirstDrink.p75})`
          : '-',
      ]),
    ]),
    ...wrap(
      "Times, with people in brackets. Seconds are the median of each person's own median, with the middle half.",
    ),
    '',
    'App version each person was last seen on',
    ...table(report.versions.map(({version, people}) => [version, people])),
  );
  return lines.join('\n');
}

export {analyseEvents, formatEvents, versions};
