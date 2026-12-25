import {countDays} from '@libs/Statistics/ledger';
import type {Change} from '@libs/Statistics/ledger';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import getChange from './getChange';
import getRowContent from './getRowContent';
import type {
  CardFigure,
  ComparedPerson,
  GroupStatisticsRow,
  StatisticsCard,
  StatisticsContext,
} from './types';

/** The cards of two people, in their order (docs/group-statistics.md, 4.3). */
const PAIR_FIGURES = [
  'freeDays',
  'units',
  'unitsPerDay',
  'sessions',
  'drinks',
] as const satisfies readonly CardFigure[];

/**
 * The largest figure of either period. Alcohol-free days are measured against
 * the days of the longer of the two periods instead, so that a bar says which
 * part of them it is. Next to January, a February without a drink is 28 days of
 * 31, and its bar isn't full.
 */
function getScale(
  figure: CardFigure,
  rows: readonly GroupStatisticsRow[],
  {period}: StatisticsContext,
): number {
  const figures = rows.flatMap(row =>
    row.state === 'figure' ? [row, ...(row.before ? [row.before] : [])] : [],
  );
  if (figures.length === 0) {
    return 0;
  }
  return figure === 'freeDays'
    ? Math.max(
        countDays(period.elapsed),
        ...figures.map(({outOf}) => outOf ?? 0),
      )
    : Math.max(...figures.map(({value}) => value));
}

function getOwnChange(
  figure: CardFigure,
  rows: readonly GroupStatisticsRow[],
): Change | undefined {
  const mine = rows.find(({isMe}) => isMe);
  return mine?.state === 'figure' && mine.before
    ? getChange(figure, mine.value, mine.before.value)
    : undefined;
}

/** One figure of everybody given, in the order they're given in. */
function getCard(
  figure: CardFigure,
  people: readonly ComparedPerson[],
  context: StatisticsContext,
): StatisticsCard {
  const rows = people.map(person => ({
    userID: person.userID,
    profile: person.profile,
    isMe: person.isMe,
    ...getRowContent(person, figure, context),
  }));
  return {
    figure,
    rows,
    scale: getScale(figure, rows, context),
    change: getOwnChange(figure, rows),
  };
}

/**
 * The user and one other side by side: a card for every figure, or only
 * alcohol-free days unless both of them show amounts. Empty when the other one
 * isn't compared any more.
 */
function getPairCards(
  people: readonly ComparedPerson[],
  otherID: UserID,
  context: StatisticsContext,
): StatisticsCard[] {
  const pair = people.filter(({userID, isMe}) => isMe || userID === otherID);
  if (pair.length < 2) {
    return [];
  }
  const figures = pair.every(({level}) => level === 'amounts')
    ? PAIR_FIGURES
    : PAIR_FIGURES.slice(0, 1);
  return figures.map(figure => getCard(figure, pair, context));
}

/** How much of the card's width a bar takes, 0 to 1. */
function getBarPart(value: number, scale: number): number {
  return scale > 0 ? value / scale : 0;
}

export {getBarPart, getCard, getPairCards};
