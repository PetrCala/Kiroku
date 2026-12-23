import type {
  AxisLabel,
  ChartBar,
  LabelAnchor,
} from '@components/Statistics/period/chart/geometry';
import {DAY_TONE} from '@components/Statistics/period/chart/tones';
import {
  averageFinishedBucket,
  bucketWindow,
  compareWindows,
  getDayStep,
  getDaysInWindow,
  getReference,
  hoursOfDay,
  runningTotal,
  summarizeWindow,
  weekdayOf,
} from '@libs/Statistics/ledger';
import type {
  Bucket,
  Comparison,
  DayStep,
  DayWindow,
  HoursOfDay,
  Ledger,
  Period,
  PeriodOptions,
  Reference,
  ReferenceKind,
  SessionRecord,
  Weekday,
  WindowOptions,
  WindowSummary,
} from '@libs/Statistics/ledger';
import type {DrinkKey} from '@src/types/onyx/Drinks';

/** What cards 5 and 7 need before they can say something true (spec §2.3). */
const MIN_WEEKDAY_TRACKED_DAYS = 14;
const MIN_WEEKDAY_DRINKING_DAYS = 3;
const MIN_LIVE_SESSIONS = 5;

const STEPS = [0, 1, 2, 3, 'blackout'] as const satisfies readonly DayStep[];

/** The first four tones are the steps of the calendar's scale, by number. */
function getToneOfStep(step: DayStep): number {
  return step === 'blackout' ? DAY_TONE.BLACKOUT : step;
}

/** What stands behind a bar, a row or a figure, for the sheet that opens it. */
type SessionFilter = {
  window: DayWindow;
  weekday?: Weekday;
  hour?: number;
  drinkKey?: DrinkKey;
};

type ComparisonFigures = {
  reference: Reference;
  before: WindowSummary;
  comparison: Comparison;
};

/** The comparisons a period has, by kind. A year has only the one before. */
function getReferences(
  period: Period,
  options: PeriodOptions,
): Partial<Record<ReferenceKind, Reference>> {
  const yearBefore =
    period.kind === 'year'
      ? undefined
      : getReference(period, 'yearBefore', options);
  return {
    previous: getReference(period, 'previous', options),
    yearBefore,
  };
}

/** The chosen comparison, or the other one when the history doesn't reach it. */
function pickReference(
  references: Partial<Record<ReferenceKind, Reference>>,
  chosen: ReferenceKind,
): {reference: Reference | undefined; other: Reference | undefined} {
  const {previous, yearBefore} = references;
  if (chosen === 'yearBefore' && yearBefore) {
    return {reference: yearBefore, other: previous};
  }
  return previous
    ? {reference: previous, other: yearBefore}
    : {reference: yearBefore, other: undefined};
}

function getComparison(
  ledger: Ledger,
  summary: WindowSummary,
  reference: Reference,
  options: WindowOptions,
): ComparisonFigures {
  const before = summarizeWindow(ledger, reference.comparable, options);
  return {
    reference,
    before,
    comparison: compareWindows(summary, before),
  };
}

/**
 * Names what the charts are about. A selected bar is let go when it changes:
 * with another period, another comparison, or bars of another length.
 */
function getChartKey(
  {kind, window, grain}: Period,
  reference: Reference | undefined,
): string {
  return [kind, window.start, grain, reference?.kind ?? 'alone'].join(':');
}

function getBarState(bucket: Bucket): ChartBar['state'] {
  if (bucket.isFuture && bucket.units === 0) {
    return 'upcoming';
  }
  return bucket.isBeforeHistory ? 'untracked' : 'counted';
}

/** A day has nothing to mark: today's is as good as any other in the calendar. */
function isPartialBar({start, end, isPartial}: Bucket): boolean {
  return isPartial && start !== end;
}

/** A bar in the calendar's colours: one for a day, a stack for a longer one. */
function getUnitsBars(buckets: readonly Bucket[]): ChartBar[] {
  return buckets.map(bucket => {
    const parts = STEPS.filter(step => bucket.unitsByStep[step] > 0).map(
      step => ({tone: getToneOfStep(step), value: bucket.unitsByStep[step]}),
    );
    // A blackout with no units has nothing to stack, and isn't alcohol-free.
    const isEmptyBlackout = parts.length === 0 && bucket.drinkingDays > 0;
    return {
      key: String(bucket.start),
      parts: isEmptyBlackout ? [{tone: DAY_TONE.BLACKOUT, value: 0}] : parts,
      state: getBarState(bucket),
      isPartial: isPartialBar(bucket),
    };
  });
}

/** The same bars in one colour, for a figure that isn't about kinds of days. */
function getPlainBars(buckets: readonly Bucket[]): ChartBar[] {
  return buckets.map(bucket => ({
    key: String(bucket.start),
    parts: [{tone: 0, value: bucket.units}],
    state: getBarState(bucket),
    isPartial: isPartialBar(bucket),
  }));
}

/** The step of a bar that stands for one day. */
function getStepOfDay(
  ledger: Ledger,
  bucket: Bucket,
  options: WindowOptions,
): DayStep {
  const day = getDaysInWindow(ledger, bucket).at(0);
  return day ? getDayStep(day, options.limits) : 0;
}

function hasEnoughForWeekdays(summary: WindowSummary): boolean {
  return (
    summary.trackedDays >= MIN_WEEKDAY_TRACKED_DAYS &&
    summary.drinkingDays >= MIN_WEEKDAY_DRINKING_DAYS
  );
}

/** A week has its days in the first card already. */
function hasWeekdayPattern(period: Period, summary: WindowSummary): boolean {
  return period.kind !== 'week' && hasEnoughForWeekdays(summary);
}

function hasHourPattern(hours: HoursOfDay): boolean {
  return hours.sessions >= MIN_LIVE_SESSIONS;
}

/**
 * What even the whole history is too short for yet. A single period can be too
 * thin for a card as well, but that isn't worth a word: another one has it.
 */
function getPatternsToCome(
  history: Ledger,
  options: WindowOptions,
): {weekdays: boolean; hours: boolean} {
  const {today} = options;
  const window = {start: history.firstDay ?? today, end: today};
  return {
    weekdays: !hasEnoughForWeekdays(summarizeWindow(history, window, options)),
    hours: !hasHourPattern(hoursOfDay(history, window)),
  };
}

/** The sessions a filter leaves, newest first. */
function getSessions(
  ledger: Ledger,
  {window, weekday, hour, drinkKey}: SessionFilter,
): SessionRecord[] {
  const sessions = getDaysInWindow(ledger, window)
    .filter(({day}) => weekday === undefined || weekdayOf(day) === weekday)
    .flatMap(day =>
      day.sessions.filter(
        session =>
          (drinkKey === undefined ||
            session.byDrink.some(({key}) => key === drinkKey)) &&
          (hour === undefined ||
            hoursOfDay(
              {...ledger, days: [{...day, sessions: [session]}]},
              window,
            ).hours.some(total => total.hour === hour && total.drinks > 0)),
      ),
    );
  return sessions.reverse();
}

/** What the bar of an hour shows, for the sheet that it opens. */
function getUnitsOfHour(ledger: Ledger, {window, hour}: SessionFilter): number {
  return (
    hoursOfDay(ledger, window).hours.find(total => total.hour === hour)
      ?.units ?? 0
  );
}

function countSessions(ledger: Ledger, filter: SessionFilter): number {
  return getSessions(ledger, filter).length;
}

/** The stretch of hours in a row that holds most of the units. */
function getBusiestHours(
  {hours}: HoursOfDay,
  length = 3,
): {fromHour: number; toHour: number; share: number} | undefined {
  const total = hours.reduce((sum, {units}) => sum + units, 0);
  if (total <= 0) {
    return undefined;
  }
  let best = {index: 0, units: -1};
  for (let index = 0; index + length <= hours.length; index += 1) {
    const units = hours
      .slice(index, index + length)
      .reduce((sum, item) => sum + item.units, 0);
    if (units > best.units) {
      best = {index, units};
    }
  }
  return {
    fromHour: hours[best.index].hour,
    toHour: (hours[best.index].hour + length) % 24,
    share: best.units / total,
  };
}

/** Labels that a chart of these bars can carry, before the ones that don't fit are dropped. */
type AxisText = {
  weekday: (day: number) => string;
  dayOfMonth: (day: number) => number;
  monthInitial: (day: number) => string;
  shortMonth: (day: number) => string;
  year: (day: number) => string;
};

/** Up to a year of months, each of them has its initial. */
const MAX_MONTH_INITIALS = 12;
/** The days of a month that carry a number under them. */
const LABELLED_DAYS_STEP = 7;

type Axis = {labels: AxisLabel[]; labelAnchor: LabelAnchor};

/**
 * The labels under the bars. One that names its own bar stands in the middle of
 * it, one that names a stretch (a month of weeks, a year of months) begins where
 * the stretch does.
 */
function getAxis(
  period: Period,
  buckets: readonly Bucket[],
  text: AxisText,
): Axis {
  const isShortHistory =
    period.kind === 'all' &&
    period.grain === 'month' &&
    buckets.length <= MAX_MONTH_INITIALS;

  if (period.kind === 'year' || isShortHistory) {
    return {
      labels: buckets.map(({start}, index) => ({
        index,
        text: text.monthInitial(start),
      })),
      labelAnchor: 'center',
    };
  }
  switch (period.kind) {
    case 'week':
      return {
        labels: buckets.map(({start}, index) => ({
          index,
          text: text.weekday(start),
        })),
        labelAnchor: 'center',
      };
    case 'month':
      return {
        labels: buckets.flatMap(({start}, index) =>
          index % LABELLED_DAYS_STEP === 0
            ? [{index, text: String(text.dayOfMonth(start))}]
            : [],
        ),
        labelAnchor: 'center',
      };
    case 'halfYear':
      // Under the week in which the month begins.
      return {
        labels: buckets.flatMap(({start, end}, index) =>
          text.dayOfMonth(end) <= end - start + 1
            ? [{index, text: text.shortMonth(end)}]
            : [],
        ),
        labelAnchor: 'start',
      };
    case 'all':
    default:
      return {
        labels: buckets.flatMap(({start}, index) => {
          const year = text.year(start);
          const isNewYear =
            index === 0 || text.year(buckets[index - 1].start) !== year;
          return isNewYear ? [{index, text: year}] : [];
        }),
        labelAnchor: 'start',
      };
  }
}

export {
  averageFinishedBucket,
  bucketWindow,
  countSessions,
  getAxis,
  getBusiestHours,
  getChartKey,
  getComparison,
  getPatternsToCome,
  getPlainBars,
  getReferences,
  getSessions,
  getStepOfDay,
  getToneOfStep,
  getUnitsBars,
  getUnitsOfHour,
  hasHourPattern,
  hasWeekdayPattern,
  isPartialBar,
  pickReference,
  runningTotal,
  STEPS,
};
export type {AxisText, ComparisonFigures, SessionFilter};
