/* eslint-disable @typescript-eslint/naming-convention -- the made-up histories are keyed by their days */
import {
  getCard,
  getComparedPeople,
  getGroupReference,
  getPeriodOptions,
} from '@libs/GroupStatistics';
import type {
  CardFigure,
  ComparedPerson,
  RowContent,
  StatisticsContext,
} from '@libs/GroupStatistics';
import getRowContent from '@libs/GroupStatistics/getRowContent';
import {getPeriod, toDayKey, toDayNumber} from '@libs/Statistics/ledger';
import type {ReferenceKind} from '@libs/Statistics/ledger';
import type {WeekStart} from '@libs/Statistics/types';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  Group,
  GroupStatistics,
  GroupStatisticsDay,
  GroupStatisticsPeriodKind,
  GroupStatisticsPerson,
} from '@src/types/onyx';
import type {UserList} from '@src/types/onyx/OnyxCommon';
import type {DrinksToUnits} from '@src/types/onyx/Preferences';
import {buildGroup, GROUP_ID, KUBA, ME, TERKA} from './groupFixtures';

/** A group's statistics the way the server sends them, and rows made of them. */

const GROUP_STATISTICS_KEY =
  `${ONYXKEYS.COLLECTION.GROUP_STATISTICS}${GROUP_ID}` as const;

/** The user's own settings. Halves and tenths, as people have them. */
const UNITS: DrinksToUnits = {
  small_beer: 0.6,
  beer: 1,
  wine: 1.1,
  cocktail: 1.5,
  strong_shot: 1,
  weak_shot: 0.3,
  other: 1,
};

const FRIENDS = {[KUBA]: true, [TERKA]: true} as unknown as UserList;

/** One session with that many beers, a unit each. */
function beers(count: number): GroupStatisticsDay {
  return {sessions: 1, drinks: {beer: count}};
}

/** Somebody who shows amounts, with that many beers on each day. */
function drinker(
  beersByDay: Record<string, number>,
  rest: Partial<GroupStatisticsPerson> = {},
): GroupStatisticsPerson {
  return {
    shares: 'amounts',
    days: Object.fromEntries(
      Object.entries(beersByDay).map(([day, count]) => [day, beers(count)]),
    ),
    ...rest,
  };
}

/** A beer on every `step`th day from `from` to `to`. */
function everyDay(from: string, to: string, step = 1): Record<string, number> {
  const days: Record<string, number> = {};
  for (let day = toDayNumber(from); day <= toDayNumber(to); day += step) {
    days[toDayKey(day)] = 1;
  }
  return days;
}

function buildGroupStatistics(
  overrides: Partial<GroupStatistics> = {},
): GroupStatistics {
  return {
    since: '2026-10-01',
    until: '2026-12-24',
    people: {[ME]: drinker({'2026-11-07': 4, '2026-12-05': 2})},
    ...overrides,
  };
}

type LookOptions = {
  kind?: GroupStatisticsPeriodKind;
  offset?: number;
  comparison?: ReferenceKind;
  weekStart?: WeekStart;
  drinksToUnits?: DrinksToUnits | Partial<DrinksToUnits>;
  group?: Group;
  friends?: UserList;
};

/** What the screen does between an answer and a card. */
function look(
  statistics: GroupStatistics,
  {
    kind = 'month',
    offset = 0,
    comparison = 'previous',
    weekStart = 1,
    drinksToUnits = UNITS,
    group = buildGroup({shares_month: true, shares_statistics: 'amounts'}),
    friends = FRIENDS,
  }: LookOptions = {},
): {people: ComparedPerson[]; context: StatisticsContext} {
  const people =
    getComparedPeople({statistics, group, userID: ME, friends}) ?? [];
  const options = getPeriodOptions({
    today: toDayNumber(statistics.until),
    weekStart,
    people,
  });
  const period = getPeriod(kind, offset, options);
  return {
    people,
    context: {
      period,
      reference: getGroupReference(period, comparison, options),
      options,
      drinksToUnits: drinksToUnits as DrinksToUnits,
    },
  };
}

function cardOf(
  statistics: GroupStatistics,
  figure: CardFigure,
  options?: LookOptions,
) {
  const {people, context} = look(statistics, options);
  return getCard(figure, people, context);
}

/** What one person's row says. */
function rowOf(
  statistics: GroupStatistics,
  figure: CardFigure,
  options?: LookOptions,
  userID: string = ME,
): RowContent | undefined {
  const {people, context} = look(statistics, options);
  const person = people.find(one => one.userID === userID);
  return person && getRowContent(person, figure, context);
}

export {
  beers,
  buildGroupStatistics,
  cardOf,
  drinker,
  everyDay,
  FRIENDS,
  GROUP_STATISTICS_KEY,
  look,
  rowOf,
  UNITS,
};
export type {LookOptions};
