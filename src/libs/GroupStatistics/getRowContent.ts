import type {DayWindow} from '@libs/Statistics/ledger';
import {
  getGroupReference,
  getNeededFrom,
  getQuietStart,
  UNKNOWN_FIRST_DAY,
} from './periods';
import type {
  CardFigure,
  ComparedPerson,
  FigureValue,
  RowContent,
  StatisticsContext,
} from './types';
import {
  getWindowFigures,
  hasDaysWithDrinks,
  removeNoise,
} from './windowFigures';
import type {WindowFigures} from './windowFigures';

/** `undefined` where there's nothing to divide by. */
function getFigureValue(
  figure: Exclude<CardFigure, 'drinks'>,
  {days, daysWithDrinks, freeDays, units, sessions}: WindowFigures,
): FigureValue | undefined {
  switch (figure) {
    case 'units':
      return {value: units};
    case 'sessions':
      return {value: sessions};
    case 'unitsPerDay':
      return daysWithDrinks > 0
        ? {value: removeNoise(units / daysWithDrinks)}
        : undefined;
    case 'freeDays':
    default:
      return {value: freeDays, outOf: days};
  }
}

/**
 * The part of the earlier period that somebody's figures are compared with.
 * `undefined` when they weren't there for at least half of it, which is a
 * question for each person: the group's own reference goes by whoever began
 * first.
 */
function getComparable(
  {firstDay = UNKNOWN_FIRST_DAY}: ComparedPerson,
  {period, reference, options}: StatisticsContext,
): DayWindow | undefined {
  return (
    reference &&
    getGroupReference(period, reference.kind, {...options, firstDay})
      ?.comparable
  );
}

/**
 * What one person's row says. The states are asked for in the order of
 * docs/group-statistics.md, 4.5, and the first one that's true counts.
 */
function getRowContent(
  person: ComparedPerson,
  figure: CardFigure,
  context: StatisticsContext,
): RowContent {
  const {period, reference, options, drinksToUnits} = context;
  if (person.level === 'month') {
    return {state: 'monthOnly'};
  }
  if (person.level === 'days' && figure !== 'freeDays') {
    return {state: 'daysOnly'};
  }
  if (person.completeFrom > getNeededFrom(period, reference?.kind, options)) {
    return {state: 'notLoaded'};
  }
  const {elapsed} = period;
  const isLogging = hasDaysWithDrinks(person, {
    start: getQuietStart(period, options),
    end: elapsed.end,
  });
  if (!isLogging) {
    return {state: 'nothingLogged'};
  }

  const now = getWindowFigures(person, elapsed, drinksToUnits);
  const {since} = now;
  if (figure === 'drinks') {
    return now.kinds.length > 0
      ? {state: 'kinds', kinds: now.kinds, since}
      : {state: 'noDrinks'};
  }
  const value = getFigureValue(figure, now);
  if (!value) {
    return {state: 'noDrinks'};
  }
  const comparable = getComparable(person, context);
  const before =
    comparable && getWindowFigures(person, comparable, drinksToUnits);
  const valueBefore = before && getFigureValue(figure, before);
  return {
    state: 'figure',
    ...value,
    since,
    before: valueBefore && {...valueBefore, since: before.since},
  };
}

export default getRowContent;
