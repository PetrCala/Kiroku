import type {CardFigure} from '@libs/GroupStatistics';
import type {WeekStart} from '@libs/Statistics/types';
import CONST from '@src/CONST';
import type {
  Group,
  GroupStatistics,
  GroupStatisticsDay,
  GroupStatisticsPeriodKind,
  GroupStatisticsPerson,
} from '@src/types/onyx';
import type {DrinkKey} from '@src/types/onyx/Drinks';
import type {UserList} from '@src/types/onyx/OnyxCommon';
import {buildGroup, ME} from '../../../utils/groupFixtures';
import {cardOf, UNITS} from '../../../utils/groupStatisticsFixtures';

/**
 * Groups with random histories, against a second calculation that shares nothing
 * with the first: it walks the calendar a day at a time and asks about each day.
 */

const KINDS: GroupStatisticsPeriodKind[] = [
  'week',
  'month',
  'halfYear',
  'year',
];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DRINK_KEYS = Object.values(CONST.DRINKS.KEYS);
const KIND_NAMES: Array<[kind: string, keys: string[]]> = [
  ['beer', ['small_beer', 'beer']],
  ['wine', ['wine']],
  ['cocktail', ['cocktail']],
  ['shot', ['weak_shot', 'strong_shot']],
  ['other', ['other']],
];

/** Always the same numbers, so a failure can be run again. */
function makeRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

/** The day `count` days away, one at a time. */
function move(day: string, count: number): string {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

/** Every day from `from` to `to`. */
function walk(from: string, to: string): string[] {
  const days: string[] = [];
  for (let day = from; day <= to; day = move(day, 1)) {
    days.push(day);
  }
  return days;
}

function makePerson(
  random: () => number,
  since: string,
  until: string,
): GroupStatisticsPerson {
  const lot = random();
  if (lot < 0.08) {
    return {shares: 'month'};
  }
  const shares = lot < 0.3 ? 'days' : 'amounts';
  if (lot > 0.95) {
    return {shares, from: move(until, 1)};
  }
  const all = walk(since, until);
  // Some began before the answer does, some inside it, and some stopped.
  const start =
    random() < 0.3 ? 0 : 1 + Math.floor(random() * (all.length - 1));
  const end = random() < 0.3 ? Math.floor(random() * all.length) : all.length;
  const often = random();
  const days: Record<string, true | GroupStatisticsDay> = {};
  all.slice(start, Math.max(start + 1, end)).forEach((day, index) => {
    // The first one has a drink, or it wouldn't be the first.
    if (random() > often && !(index === 0 && start > 0)) {
      return;
    }
    const drinks: Partial<Record<DrinkKey, number>> = {};
    const kinds = 1 + Math.floor(random() * 3);
    for (let i = 0; i < kinds; i++) {
      const key = DRINK_KEYS[Math.floor(random() * DRINK_KEYS.length)];
      drinks[key] =
        (drinks[key] ?? 0) +
        (random() < 0.2 ? 0.1 : 1 + Math.floor(random() * 4));
    }
    days[day] =
      shares === 'days'
        ? true
        : {sessions: 1 + Math.floor(random() * 2), drinks};
  });
  return {shares, days, ...(start > 0 ? {from: all[start]} : {})};
}

function makeWorld(
  seed: number,
  size: number,
  since: string,
  until: string,
): {statistics: GroupStatistics; group: Group; friends: UserList} {
  const random = makeRandom(seed);
  const userIDs = [ME, ...Array.from({length: size - 1}, (_, i) => `f${i}`)];
  const base = buildGroup();
  return {
    statistics: {
      since,
      until,
      people: Object.fromEntries(
        userIDs.map(userID => [userID, makePerson(random, since, until)]),
      ),
    },
    group: {
      ...base,
      shares_statistics: 'amounts',
      members: Object.fromEntries(
        userIDs.map(userID => [userID, base.members[ME]]),
      ),
      member_profiles: Object.fromEntries(
        userIDs.map(userID => [userID, {display_name: `Name ${userID}`}]),
      ),
    },
    friends: Object.fromEntries(userIDs.map(userID => [userID, true])),
  };
}

/** The first and the last day of a period, the slow way. */
function getWindow(
  kind: GroupStatisticsPeriodKind,
  offset: number,
  until: string,
  weekStart: WeekStart,
): [string, string] {
  if (kind === 'month' || kind === 'year') {
    const [year, month] = until.split('-').map(Number);
    const at =
      kind === 'year' ? (year + offset) * 12 : year * 12 + month - 1 + offset;
    const length = kind === 'year' ? 12 : 1;
    const nameOf = (index: number) =>
      `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}-01`;
    return [nameOf(at), move(nameOf(at + length), -1)];
  }
  let end = until;
  const lastWeekday = WEEKDAYS[(weekStart + 6) % 7];
  while (!new Date(`${end}T12:00:00Z`).toUTCString().startsWith(lastWeekday)) {
    end = move(end, 1);
  }
  const length = kind === 'week' ? 7 : 26 * 7;
  const last = move(end, offset * length);
  return [move(last, 1 - length), last];
}

type Totals = {
  counted: number;
  free: number;
  units: number;
  sessions: number;
  drinks: Record<string, number>;
};

function addUp(person: GroupStatisticsPerson, days: string[]): Totals {
  const totals: Totals = {
    counted: 0,
    free: 0,
    units: 0,
    sessions: 0,
    drinks: {},
  };
  days.forEach(day => {
    if (person.from !== undefined && day < person.from) {
      return;
    }
    totals.counted += 1;
    const had = person.days?.[day];
    if (!had) {
      totals.free += 1;
      return;
    }
    if (had === true) {
      return;
    }
    totals.sessions += had.sessions;
    DRINK_KEYS.forEach(key => {
      const count = had.drinks[key] ?? 0;
      totals.units += count * UNITS[key];
      totals.drinks[key] = (totals.drinks[key] ?? 0) + count;
    });
  });
  return totals;
}

function valueOf(
  figure: Exclude<CardFigure, 'drinks'>,
  totals: Totals,
): number | undefined {
  const daysWithDrinks = totals.counted - totals.free;
  switch (figure) {
    case 'units':
      return totals.units;
    case 'sessions':
      return totals.sessions;
    case 'unitsPerDay':
      return daysWithDrinks ? totals.units / daysWithDrinks : undefined;
    case 'freeDays':
    default:
      return totals.free;
  }
}

type Expected = {
  state: string;
  value?: number;
  outOf?: number;
  since?: string;
  before?: number;
  kinds?: Array<[string, number]>;
};

/** What a row should say, straight from the text of the spec. */
function expectRow(
  person: GroupStatisticsPerson,
  figure: CardFigure,
  kind: GroupStatisticsPeriodKind,
  offset: number,
  {since, until}: GroupStatistics,
  weekStart: WeekStart,
): Expected {
  if (person.shares === 'month') {
    return {state: 'monthOnly'};
  }
  if (person.shares === 'days' && figure !== 'freeDays') {
    return {state: 'daysOnly'};
  }
  const [start, end] = getWindow(kind, offset, until, weekStart);
  const [startBefore, endBefore] = getWindow(
    kind,
    offset - 1,
    until,
    weekStart,
  );
  const monthEarlier = move(start, -31);
  const quietStart = startBefore < monthEarlier ? startBefore : monthEarlier;
  if (person.from === undefined && quietStart < since) {
    return {state: 'notLoaded'};
  }
  const last = end < until ? end : until;
  if (!walk(quietStart, last).some(day => person.days?.[day])) {
    return {state: 'nothingLogged'};
  }
  const days = walk(start, last);
  const now = addUp(person, days);
  const began =
    person.from !== undefined && person.from > start ? person.from : undefined;
  if (figure === 'drinks') {
    const total = Object.values(now.drinks).reduce((sum, n) => sum + n, 0);
    if (!total) {
      return {state: 'noDrinks'};
    }
    const kinds = KIND_NAMES.map(([name, keys]): [string, number] => [
      name,
      keys.reduce((sum, key) => sum + (now.drinks[key] ?? 0), 0) / total,
    ]).filter(([, share]) => share > 0);
    return {state: 'kinds', since: began, kinds};
  }
  const value = valueOf(figure, now);
  if (value === undefined) {
    return {state: 'noDrinks'};
  }
  // A period that runs is compared with as many days, one that's over with all.
  const whole = walk(startBefore, endBefore);
  const compared = until < end ? whole.slice(0, days.length) : whole;
  const before = addUp(person, compared);
  return {
    state: 'figure',
    value,
    outOf: figure === 'freeDays' ? now.counted : undefined,
    since: began,
    before:
      before.counted * 2 >= compared.length
        ? valueOf(figure, before)
        : undefined,
  };
}

const toKey = (day: number | undefined) =>
  day === undefined
    ? undefined
    : new Date(day * 86_400_000).toISOString().slice(0, 10);

function check(
  world: ReturnType<typeof makeWorld>,
  kind: GroupStatisticsPeriodKind,
  offset: number,
  weekStart: WeekStart,
  seen: Set<string>,
) {
  const {statistics, group, friends} = world;
  (['freeDays', 'units', 'unitsPerDay', 'sessions', 'drinks'] as const).forEach(
    figure => {
      const card = cardOf(statistics, figure, {
        kind,
        offset,
        weekStart,
        group,
        friends,
      });
      expect(card.rows).toHaveLength(Object.keys(statistics.people).length);
      let largest = 0;
      card.rows.forEach(row => {
        const expected = expectRow(
          statistics.people[row.userID],
          figure,
          kind,
          offset,
          statistics,
          weekStart,
        );
        const where = `${row.userID} ${figure} ${kind} ${offset}`;
        expect(`${where}: ${row.state}`).toBe(`${where}: ${expected.state}`);
        seen.add(row.state);
        if (row.state === 'kinds') {
          expect(toKey(row.since)).toBe(expected.since);
          expect(row.kinds).toHaveLength(expected.kinds?.length ?? 0);
          const shares = new Map(expected.kinds);
          row.kinds.forEach(({kind: name, share}, index) => {
            expect(share).toBeCloseTo(shares.get(name) ?? NaN, 5);
            expect(share).toBeLessThanOrEqual(
              row.kinds[Math.max(0, index - 1)].share,
            );
          });
        }
        if (row.state === 'figure') {
          expect(row.value).toBeCloseTo(expected.value ?? NaN, 5);
          expect(row.outOf).toBe(expected.outOf);
          expect(toKey(row.since)).toBe(expected.since);
          expect(row.before === undefined).toBe(expected.before === undefined);
          if (row.before) {
            seen.add('before');
            expect(row.before.value).toBeCloseTo(expected.before ?? NaN, 5);
          }
          largest = Math.max(largest, row.value, row.before?.value ?? 0);
        }
      });
      if (figure === 'freeDays') {
        expect(card.scale).toBeGreaterThanOrEqual(largest);
      } else {
        expect(card.scale).toBe(largest);
      }
    },
  );
}

describe('generated groups', () => {
  // The last one has 29 February on both sides of its periods.
  it.each<[number, string, string, WeekStart]>([
    [1, '2025-01-01', '2026-12-24', 1],
    [2, '2025-02-01', '2027-01-01', 0],
    [3, '2024-10-01', '2026-03-31', 1],
    [4, '2026-01-01', '2026-11-30', 6],
    [5, '2027-01-01', '2028-02-29', 0],
  ])(
    'group %d from %s to %s agrees with counting it day by day',
    (seed, since, until, weekStart) => {
      const world = makeWorld(20261225 + seed, 12, since, until);
      const seen = new Set<string>();
      KINDS.forEach(kind => {
        const offsets = kind === 'week' || kind === 'month' ? 14 : 3;
        for (let offset = 0; offset > -offsets; offset -= 1) {
          check(world, kind, offset, weekStart, seen);
        }
      });
      // It's no test of a state that never comes up.
      expect(seen).toContain('figure');
      expect(seen).toContain('before');
      expect(seen).toContain('nothingLogged');
      expect(seen).toContain('notLoaded');
      expect(seen).toContain('kinds');
    },
  );

  it('goes for a year of forty people', () => {
    const world = makeWorld(40, 40, '2023-01-01', '2026-12-24');
    const seen = new Set<string>();
    check(world, 'year', 0, 1, seen);
    check(world, 'month', -11, 1, seen);
    expect([...seen].sort()).toEqual([
      'before',
      'daysOnly',
      'figure',
      'kinds',
      'monthOnly',
      'noDrinks',
      'nothingLogged',
    ]);
  });
});
