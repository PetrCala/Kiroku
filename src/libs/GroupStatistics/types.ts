import type {
  Change,
  DayNumber,
  Period,
  PeriodOptions,
  Reference,
} from '@libs/Statistics/ledger';
import type {
  GroupMemberProfile,
  GroupStatisticsDay,
  GroupStatisticsFigure,
  GroupStatisticsPerson,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type {DrinksToUnits} from '@src/types/onyx/Preferences';

/** Who a row is about. */
type RowPerson = {
  userID: UserID;

  /** Name and photo, as far as the group has them */
  profile: GroupMemberProfile | undefined;
  isMe: boolean;
};

/** One day with drinks. */
type PersonDay = {
  day: DayNumber;

  /** Only of somebody who shows amounts */
  amounts?: GroupStatisticsDay;
};

/** Somebody who's compared, with what the device knows of them. */
type ComparedPerson = RowPerson & {
  /** What the user sees of them */
  level: GroupStatisticsPerson['shares'];

  /** Their days with drinks, oldest first */
  days: readonly PersonDay[];

  /** Their first day with drinks, if it's known. Every day after it counts. */
  firstDay: DayNumber | undefined;

  /**
   * Nothing is missing from this day on. `-Infinity` once everything there is
   * to see of them is here.
   */
  completeFrom: DayNumber;
};

/**
 * A figure of a card. Units on a day with drinks can't be chosen: it's only in
 * the view of two people, where it explains the units and the days.
 */
type CardFigure = GroupStatisticsFigure | 'unitsPerDay';

/** What a kind of drink is put under: small and large, weak and strong together. */
type DrinkKind = 'beer' | 'wine' | 'cocktail' | 'shot' | 'other';

type DrinkPart = {
  kind: DrinkKind;

  /** The part of all their drinks in the period, more than 0 and up to 1 */
  share: number;
};

/** A figure as it's counted: not rounded yet. */
type FigureValue = {
  value: number;

  /** For alcohol-free days: of how many days that count */
  outOf?: number;
};

/**
 * What a row says (docs/group-statistics.md, 4.5). A figure that isn't there is
 * a state of its own and never a 0.
 */
type RowContent =
  /** They only agreed to the month comparison. Opens the month screen. */
  | {state: 'monthOnly'}
  /** They compare only alcohol-free days, and this is another figure. */
  | {state: 'daysOnly'}
  /** The device doesn't have all the days this needs. See `isCovered`. */
  | {state: 'notLoaded'}
  /** Nothing in the period, nor for a while before it. */
  | {state: 'nothingLogged'}
  /**
   * They had something before the period and nothing in it, so there's nothing
   * to divide: no kinds of drink, and no units on a day with drinks.
   */
  | {state: 'noDrinks'}
  | (FigureValue & {
      state: 'figure';

      /** The day they began, when that's inside the period */
      since: DayNumber | undefined;

      /** Left out when they were there for less than half of the days */
      before: (FigureValue & {since: DayNumber | undefined}) | undefined;
    })
  /** What they drink, the kind they had most of first. Only for `drinks`. */
  | {state: 'kinds'; kinds: readonly DrinkPart[]; since: DayNumber | undefined};

type GroupStatisticsRow = RowPerson & RowContent;

/** One figure of several people: the rows and what they share. */
type StatisticsCard = {
  figure: CardFigure;
  rows: readonly GroupStatisticsRow[];

  /**
   * What a bar as wide as the card stands for. 0 when there's nothing to draw,
   * and for `drinks`, which has no bars. `getBarPart` reads it.
   */
  scale: number;

  /** The user's own change, when they have a figure for both periods */
  change: Change | undefined;
};

/** What the figures are about. */
type StatisticsContext = {
  period: Period;

  /** What it's compared with. Only its kind counts, the rest is each person's own */
  reference: Reference | undefined;

  /** The ones `period` was made with (`getPeriodOptions`) */
  options: PeriodOptions;

  /** The user's own units, for everybody's drinks */
  drinksToUnits: DrinksToUnits | undefined;
};

/** Which days a period needs. */
type StatisticsRange = {
  /** The first day of what's on screen */
  needed: DayNumber;

  /** The first day to ask for, so that the neighbouring period is there too */
  wanted: DayNumber;
};

export type {
  CardFigure,
  ComparedPerson,
  DrinkKind,
  DrinkPart,
  FigureValue,
  GroupStatisticsRow,
  PersonDay,
  RowContent,
  RowPerson,
  StatisticsCard,
  StatisticsContext,
  StatisticsRange,
};
