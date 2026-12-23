/** The standard cuts, each with its definition. */
/* eslint-disable import/extensions -- Node's ESM loader needs the extension */
import {
  MIN_CELL,
  HELD_BACK,
  SMALL,
  count,
  describePeople,
  formatPeople,
  parts,
  ratesWithTotal,
  table,
  wrap,
} from './cells.mjs';
import {versions} from './events.mjs';
import {DAY} from './metrics.mjs';
import {mean, median} from './stats.mjs';
/* eslint-enable import/extensions */

const VERSION_DAYS = 28;
const RETENTION = [
  ['Day 2-7', 1, 7],
  ['Day 8-30', 7, 30],
  ['Month 2', 30, 60],
  ['Month 3', 60, 90],
  ['Month 4-6', 90, 180],
  ['Month 7-12', 180, 365],
  ['Year 2', 365, 730],
];
const ACTIVATION = [
  ['10 minutes', 10],
  ['1 day', DAY],
  ['7 days', 7 * DAY],
];
const DELAYS = [
  ['a later date', -Infinity, -1],
  ['same day', 0, 0],
  ['next day', 1, 1],
  ['2 days', 2, 2],
  ['3 days', 3, 3],
  ['4 to 7 days', 4, 7],
  ['over a week', 8, Infinity],
];

const toDate = minutes => new Date(minutes * 60000);
const month = minutes => toDate(minutes).toISOString().slice(0, 7);
function halfYear(minutes) {
  const date = toDate(minutes);
  return `${date.getUTCFullYear()} H${date.getUTCMonth() < 6 ? 1 : 2}`;
}

/** `list` in groups by `key`, in the order of the keys. */
function groupBy(list, key) {
  const groups = new Map();
  for (const item of list) {
    const k = key(item);
    groups.set(k, [...(groups.get(k) ?? []), item]);
  }
  return [...groups].sort((a, b) => (a[0] < b[0] ? -1 : 1));
}

function activation({people, now}) {
  const reached = (list, within) => {
    const watched = list.filter(({signup}) => now - signup >= within);
    return {
      hits: watched.filter(({first, signup}) => first - signup <= within)
        .length,
      n: watched.length,
    };
  };
  const groups = groupBy(people, ({signup}) => halfYear(signup));
  const shown = parts(groups.map(([, list]) => list.length));
  const rows = groups.map(([, list]) => [
    ...ACTIVATION.map(([, within]) => reached(list, within)),
    {
      hits: list.filter(({first}) => first !== undefined).length,
      n: list.length,
    },
  ]);
  const {cells, all} = ratesWithTotal(
    rows,
    rows.map((row, i) =>
      row.map(({n}) => (shown[i] === groups[i][1].length ? n : shown[i])),
    ),
    // Who logged within the day also logged within the week.
    {wholeRows: true},
  );
  return {
    title: 'Activation',
    definition:
      'Of the people who signed up in each half-year, how many logged a first session within that time of making the account. Only people whose account is at least that old are counted. "Ever" is up to now, so recent sign-ups have had less time. Times are kept to the minute.',
    rows: [
      ['Signed up', 'People', ...ACTIVATION.map(([name]) => name), 'Ever'],
      ...groups.map(([name], i) => [name, shown[i], ...cells[i]]),
      ['All', count(people.length), ...all],
    ],
  };
}

function retention({loggers, now}) {
  const groups = groupBy(loggers, ({first}) => halfYear(first));
  const watched = (list, days) =>
    list.filter(({first}) => now - first >= days * DAY);
  // Each window has its own denominators, and "All" is their sum.
  const shown = RETENTION.map(([, , to]) =>
    parts(groups.map(([, list]) => watched(list, to).length)),
  );
  const sizes = parts(groups.map(([, list]) => list.length));
  const rows = groups.map(([, list]) =>
    RETENTION.map(([, from, to]) => {
      const seen = watched(list, to);
      return {
        hits: seen.filter(({first, sessions}) =>
          sessions.some(
            ({at}) => at - first >= from * DAY && at - first < to * DAY,
          ),
        ).length,
        n: seen.length,
      };
    }),
  );
  const {cells, all} = ratesWithTotal(
    rows,
    rows.map((_, i) => shown.map(column => column[i])),
  );
  const withN = (text, n) => {
    if (n === 0) {
      return '';
    }
    return text.endsWith('%') ? `${text} (${n})` : text;
  };
  return {
    title: 'Retention',
    definition:
      'Of the people who first logged in each half-year, how many logged at least one session in each window after that first one. Only people watched for the whole window are counted; their number is in brackets. Day 1 is the day of the first session.',
    rows: [
      ['First logged', 'People', ...RETENTION.map(([name]) => name)],
      ...groups.map(([name, list], i) => [
        name,
        sizes[i],
        ...RETENTION.map(([, , to], w) =>
          withN(cells[i][w], watched(list, to).length),
        ),
      ]),
      [
        'All',
        count(loggers.length),
        ...RETENTION.map(([, , to], w) =>
          withN(all[w], watched(loggers, to).length),
        ),
      ],
    ],
  };
}

function activity({people, loggers, now}) {
  const loggedIn = days =>
    count(
      loggers.filter(({sessions}) =>
        sessions.some(({at}) => now - at <= days * DAY),
      ).length,
    );
  const today = Math.floor(now / DAY);
  const openedIn = days =>
    count(
      people.filter(({seen}) => seen !== undefined && today - seen <= days)
        .length,
    );
  const spans = [7, 30, 90, 365];
  return {
    title: 'Active accounts',
    definition:
      '"Logged" is people who created at least one session in the last so many days, whatever night it was for. "Seen" is people whose app talked to the server, by its last_online.',
    rows: [
      ['', ...spans.map(days => `${days} days`)],
      ['Logged', ...spans.map(loggedIn)],
      ['Seen', ...spans.map(openedIn)],
    ],
  };
}

/**
 * How many people first logged in each month, as it may be shown. The months of
 * a half-year add up to the number in the retention cut, so a small month must
 * not be what's left after subtracting the others, and the months must not give
 * away a half-year that is hidden there.
 */
function firstTimers(loggers) {
  const shown = new Map();
  const halves = groupBy(loggers, ({first}) => halfYear(first));
  const sizes = parts(halves.map(([, list]) => list.length));
  halves.forEach(([, list], i) => {
    const byMonth = groupBy(list, ({first}) => month(first));
    const counts = byMonth.map(([, people]) => people.length);
    const cells = parts(counts);
    if (
      sizes[i] === HELD_BACK &&
      cells.every((cell, k) => cell === counts[k])
    ) {
      cells[counts.indexOf(Math.min(...counts))] = HELD_BACK;
    }
    byMonth.forEach(([name], k) => shown.set(name, cells[k]));
  });
  return shown;
}

function months({loggers, now}) {
  const all = loggers.flatMap(person =>
    person.sessions.map(({at}) => ({person, month: month(at)})),
  );
  const firstTime = firstTimers(loggers);
  const rows = groupBy(all, item => item.month)
    .filter(([name]) => name <= month(now))
    .slice(-13)
    .map(([name, list]) => {
      const active = new Set(list.map(({person}) => person));
      return [
        name,
        count(active.size),
        firstTime.get(name) ?? 0,
        active.size < MIN_CELL ? SMALL : list.length,
      ];
    });
  return {
    title: 'Active by month',
    definition:
      'People who created at least one session in the calendar month (UTC), how many of them logged for the first time ever, and the sessions created. The last month is not over.',
    rows: [['Month', 'Logged', 'First time', 'Sessions'], ...rows],
  };
}

function liveShare({loggers}) {
  const typed = loggers.flatMap(person =>
    person.sessions
      .filter(({kind}) => kind)
      .map(({kind, night}) => ({person, live: kind === 'live', night})),
  );
  const rows = groupBy(typed, ({night}) => halfYear(night * DAY)).map(
    ([name, list]) => {
      const people = groupBy(list, ({person}) => person.id);
      if (people.length < MIN_CELL) {
        return [name, SMALL, SMALL, SMALL, SMALL];
      }
      const live = list.filter(item => item.live);
      // Whether anybody of one to four people logs live, or never does.
      const few = [true, false].some(
        kind =>
          count(
            people.filter(([, own]) => own.some(item => item.live === kind))
              .length,
          ) === SMALL,
      );
      if (few) {
        const text = `${SMALL} people`;
        return [name, list.length, people.length, text, text];
      }
      return [
        name,
        list.length,
        people.length,
        `${Math.round((100 * live.length) / list.length)}%`,
        `${Math.round(
          100 *
            mean(
              people.map(
                ([, own]) => own.filter(item => item.live).length / own.length,
              ),
            ),
        )}%`,
      ];
    },
  );
  return {
    title: 'Live or after the fact',
    definition:
      'Sessions by the half-year of their night. Live means started as it happened, the rest were entered afterwards. "Share live" counts every session once, so heavy users weigh more; "per person" is the average of each person\'s own share.',
    rows: [
      ['Night in', 'Sessions', 'People', 'Share live', 'Per person'],
      ...rows,
    ],
  };
}

function loggingDelay({loggers}) {
  const entries = loggers.flatMap(person =>
    person.sessions
      .filter(({delay}) => delay !== undefined)
      .map(({delay}) => ({person, delay})),
  );
  const typical = loggers
    .map(({sessions}) =>
      sessions.map(({delay}) => delay).filter(delay => delay !== undefined),
    )
    .filter(list => list.length >= 5)
    .map(list => Math.floor(median(list)));
  const between = (value, from, to) => value >= from && value <= to;
  const people = parts(
    DELAYS.map(
      ([, from, to]) => typical.filter(v => between(v, from, to)).length,
    ),
  );
  const cells = DELAYS.map(([, from, to]) => {
    const cell = entries.filter(({delay}) => between(delay, from, to));
    const by = new Set(cell.map(({person}) => person)).size;
    if (!entries.length) {
      return {n: 0, text: '-'};
    }
    return {
      n: cell.length,
      text:
        count(by) === SMALL
          ? SMALL
          : `${((100 * cell.length) / entries.length).toFixed(0)}%`,
    };
  });
  // The shares add up to 100%, so one hidden alone would be what's missing.
  if (cells.filter(({text}) => text === SMALL).length === 1) {
    const [next] = cells
      .filter(({n, text}) => n > 0 && text !== SMALL)
      .sort((a, b) => a.n - b.n);
    if (next) {
      next.text = HELD_BACK;
    }
  }
  const rows = DELAYS.map(([name], i) => [name, cells[i].text, people[i]]);
  return {
    title: 'Delay between drinking and logging',
    definition: `Sessions entered after the fact: calendar days from the night to the day they were entered, in the session's own time zone. "People" is where each person's median delay falls, for the ${count(typical.length)} with five or more such sessions.`,
    rows: [['Entered', 'Sessions', 'People'], ...rows],
  };
}

function appVersions({people, now, data}) {
  const events = people.flatMap(person =>
    person.events
      .filter(
        ({at, install}) =>
          at >= now - VERSION_DAYS * DAY && install === 'store',
      )
      .map(event => ({...event, person: person.id})),
  );
  return {
    title: 'App versions',
    definition: `The version each person was last seen on in the last ${VERSION_DAYS} days. Only product events know it, so only people who share usage data are counted.`,
    rows: events.length
      ? [
          ['Version', 'People'],
          ...versions(events).map(({version, people: n}) => [version, n]),
        ]
      : [],
    ...(!events.length && {
      empty:
        data.events.source === null
          ? 'Not known: events were not pulled.'
          : 'Not known: there are no product events. They are off by default.',
    }),
  };
}

function analyseSummary(data) {
  const people = data.people.map(person => ({
    ...person,
    ...(person.sessions.length && {first: person.sessions[0].at}),
  }));
  const input = {
    data,
    people,
    loggers: people.filter(({first}) => first !== undefined),
    now: Math.floor(data.readAt / 60000),
  };
  return {
    who: describePeople(data),
    cuts: [
      activation,
      retention,
      activity,
      months,
      liveShare,
      loggingDelay,
      appVersions,
    ].map(cut => cut(input)),
  };
}

function formatSummary({who, cuts}) {
  return [
    ...formatPeople(who),
    ...cuts.flatMap(({title, definition, rows, empty}) => [
      '',
      title,
      ...wrap(definition),
      '',
      ...(empty ? [`  ${empty}`] : table(rows)),
    ]),
    '',
    ...wrap(
      `"${SMALL}" is a group of one to four people. "held back" is a number that would give a hidden one away. These cuts describe what people did. They don't say why, and a difference between two rows is not the effect of anything.`,
      0,
    ),
  ].join('\n');
}

export {analyseSummary, formatSummary};
