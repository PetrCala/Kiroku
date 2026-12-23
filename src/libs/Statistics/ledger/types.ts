import type {WeekStart} from '@libs/Statistics/types';
import type {DrinkingSession, SharedSession} from '@src/types/onyx';
import type {DrinkKey} from '@src/types/onyx/Drinks';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type {DrinksToUnits, UnitsToColors} from '@src/types/onyx/Preferences';

/** Days since 1970-01-01 in the session's own calendar. */
type DayNumber = number;

/** A stretch of days, both ends included. */
type DayWindow = {start: DayNumber; end: DayNumber};

/** 0 = Sunday to 6 = Saturday, whatever day the person's week starts on. */
type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/**
 * What a ledger can be built from: a person's own copy of a session, or the
 * document of a shared one, from which only that person's drinks are taken.
 */
type LedgerSession = DrinkingSession | SharedSession;

type DrinkTotal = {key: DrinkKey; units: number; drinks: number};

/** Where a record came from, for what is only read when asked (`hoursOfDay`). */
type RecordSource = {
  session: LedgerSession;
  personId: UserID;
  drinksToUnits: DrinksToUnits | undefined;

  /** The zone used when the session doesn't carry one */
  timezone: string;
};

/** What one person drank in one session. */
type SessionRecord = {
  sessionId: string;
  day: DayNumber;
  startMs: number;
  units: number;
  sdu: number;
  drinks: number;
  byDrink: readonly DrinkTotal[];
  isLive: boolean;
  isBlackout: boolean;
  source: RecordSource;
};

type DayRecord = {
  day: DayNumber;
  units: number;
  sdu: number;
  drinks: number;
  isBlackout: boolean;

  /** Oldest first */
  sessions: readonly SessionRecord[];
};

/** One person's drinking, by day, oldest first. Only days with a session. */
type Ledger = {
  personId: UserID;
  days: readonly DayRecord[];

  /** The first logged day, also when that session isn't on the device yet */
  firstDay: DayNumber | undefined;
};

/** A step of the calendar's colour scale, or a blackout, which has its own. */
type DayStep = 0 | 1 | 2 | 3 | 'blackout';

type StepTotals = Record<DayStep, number>;

type WindowOptions = {
  /** The person's own limits. Without them every day is on the first step, as in the calendar. */
  limits: UnitsToColors | undefined;
  weekStart: WeekStart;
  today: DayNumber;
};

type WeekdayTotal = {
  weekday: Weekday;
  units: number;

  /** How many of these weekdays were tracked, dry ones included */
  days: number;

  /** Units per such day, 0 when there was none */
  average: number;
};

type DrinkShare = DrinkTotal & {
  /** Part of the window's units, 0 to 1 */
  share: number;
};

type DayRun = DayWindow & {
  /** How many days it lasted */
  length: number;
};

/**
 * One person's figures for a window.
 *
 * A session dated after today counts in the sums, so they agree with the bars,
 * and in the days with drinks. What is counted in days (`trackedDays`,
 * `alcoholFreeDays`, `daysByStep`, the run, the weekdays) stops at today. Take
 * such sessions out of the ledger first (`ledgerUntil`) where the two are shown
 * together.
 */
type WindowSummary = {
  units: number;
  sdu: number;
  drinks: number;
  sessions: number;

  /** Days with units, or with a blackout: every logged day that isn't alcohol-free */
  drinkingDays: number;

  /** From the first logged day to today, as far as the window reaches */
  trackedDays: number;
  alcoholFreeDays: number;
  unitsPerDrinkingDay: number;

  /** The day with the most units, the latest one when several share it */
  biggestDay: DayRecord | undefined;

  /** The latest one when several are as long */
  longestAlcoholFreeRun: DayRun | undefined;

  /** Tracked days on each colour step. They add up to `trackedDays`. */
  daysByStep: StepTotals;

  /** Seven items, from the person's own first day of the week */
  unitsByWeekday: readonly WeekdayTotal[];

  /** Largest first */
  byDrink: readonly DrinkShare[];
};

/** How much time one bar stands for. */
type Grain = 'day' | 'week' | 'month' | 'quarter' | 'year';

type Bucket = DayWindow & {
  units: number;
  drinks: number;
  drinkingDays: number;

  /** The units drunk on days of each colour step. They add up to `units`. */
  unitsByStep: StepTotals;

  /** Still running (it holds today), or logging began after its first day */
  isPartial: boolean;
  isFuture: boolean;

  /** Over before the first logged day, so its 0 says nothing */
  isBeforeHistory: boolean;
};

type RunningPoint = {
  day: DayNumber;

  /** Everything from the window's start to this day */
  units: number;
};

type PeriodKind = 'week' | 'month' | 'halfYear' | 'year' | 'all';

type PeriodOptions = {
  today: DayNumber;
  weekStart: WeekStart;
  firstDay: DayNumber | undefined;
};

type Period = {
  kind: PeriodKind;

  /** 0 is the current period, -1 the one before it */
  offset: number;

  /** The whole period, days to come included */
  window: DayWindow;

  /** The part up to today: the whole window of a past period */
  elapsed: DayWindow;

  /** What one bar stands for */
  grain: Grain;
  isCurrent: boolean;

  /**
   * Where the whole history begins, for `all`, whose window goes out to the
   * first day of its first bar. Left out for the others.
   */
  firstDay?: DayNumber;

  /** Whether an earlier period still holds logged days */
  hasPrevious: boolean;
  hasNext: boolean;
};

/** A period's row in the list of all of them. */
type PeriodTotals = {period: Period; units: number; drinkingDays: number};

type ReferenceKind = 'previous' | 'yearBefore';

/** The earlier stretch a period is compared with. */
type Reference = {
  kind: ReferenceKind;

  /** The whole earlier period, for the line that runs to its end */
  window: DayWindow;

  /** The part to compare with: as many days as have passed of the period */
  comparable: DayWindow;

  /** The first logged day, when it falls inside `comparable` */
  coveredFrom: DayNumber | undefined;
};

/** Which way a figure went, once a change too small to show is left out. */
type Trend = 'more' | 'fewer' | 'same';

type Change = {
  /** Now minus before, unrounded */
  difference: number;
  trend: Trend;
};

/**
 * What the change in units came from: how many days, how much on a day, both
 * about evenly, or the two pulling in `opposite` directions. `none` when the
 * units are about the same, or when there are none on one side.
 */
type Driver = 'days' | 'amount' | 'both' | 'opposite' | 'none';

type Comparison = {
  /** `same` here is "about the same": under one unit, or under 10% */
  units: Change;
  drinkingDays: Change;
  unitsPerDrinkingDay: Change;
  driver: Driver;
};

type HourTotal = {
  /** 0 to 23, in the session's own time zone */
  hour: number;
  units: number;
  drinks: number;
};

type HoursOfDay = {
  /** 24 items, from noon to noon, so that a night isn't cut in half */
  hours: readonly HourTotal[];

  /** How many live sessions the hours come from */
  sessions: number;
};

export type {
  Bucket,
  Change,
  Comparison,
  DayNumber,
  DayRecord,
  DayRun,
  DayStep,
  DayWindow,
  DrinkShare,
  DrinkTotal,
  Driver,
  Grain,
  HourTotal,
  HoursOfDay,
  Ledger,
  LedgerSession,
  Period,
  PeriodKind,
  PeriodOptions,
  PeriodTotals,
  RecordSource,
  Reference,
  ReferenceKind,
  RunningPoint,
  SessionRecord,
  StepTotals,
  Trend,
  Weekday,
  WeekdayTotal,
  WindowOptions,
  WindowSummary,
};
