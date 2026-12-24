import Str from '@libs/common/str';
import DateUtils from '@libs/DateUtils';
import {findDrinkNameTranslationKey} from '@libs/DataHandling';
import LocaleUtils from '@libs/LocaleUtils';
import type {
  Bucket,
  Change,
  Comparison,
  DayNumber,
  DayStep,
  DayWindow,
  Grain,
  HoursOfDay,
  Period,
  PeriodKind,
  Reference,
  Weekday,
  WeekdayTotal,
  WindowSummary,
} from '@libs/Statistics/ledger';
import type {LocaleContextProps} from '@components/LocaleContextProvider';
import type {EnglishTranslation} from '@src/languages/types';
import type {DrinkKey} from '@src/types/onyx/Drinks';
import type {UnitsToColors} from '@src/types/onyx/Preferences';
import {startOfMonth} from '@libs/Statistics/ledger';
import type {AxisText} from './figures';
import {getBusiestHours, isPartialBar} from './figures';
import {roundFigure} from './rounding';
import {formatDay, getDayOfMonth, getMonthAndYear} from './dates';

type WordsOptions = {
  translate: LocaleContextProps['translate'];
  preferredLocale: LocaleContextProps['preferredLocale'];

  /** A year is only written out when it isn't this day's. */
  today: DayNumber;
};

/**
 * One weekday is named by itself from this part of the units, unless the second
 * one's average is nearly as large...
 */
const ONE_WEEKDAY_SHARE = 0.4;
const NEARLY_AS_LARGE = 2 / 3;
/** ...and two of them from this one. Spread evenly, two hold 29%. */
const TWO_WEEKDAYS_SHARE = 0.4;

type DateFormat = keyof EnglishTranslation['periodStatistics']['dateFormats'];

/** A Sunday, to name the days of the week from. */
const SUNDAY: DayNumber = 3;

/**
 * 26 weeks begin in the middle of a month. A half-year is named from the month
 * it's in so many days after its start, up to the month before the one that
 * names the next half-year, so every month is in the name of exactly one.
 */
const HALF_YEAR_NAMED_AFTER = 15;

/** A day in the first and one in the last of the months that name a half-year. */
function getNamedMonths({start, end}: DayWindow): DayWindow {
  const nextStart = end + 1;
  return {
    start: start + HALF_YEAR_NAMED_AFTER,
    end: startOfMonth(nextStart + HALF_YEAR_NAMED_AFTER) - 1,
  };
}

/**
 * Every sentence, name and number on the Statistics screen, for one language.
 * Plain functions of figures, so that which sentence is picked can be tested
 * without a screen.
 */
function createStatisticsWords({
  translate,
  preferredLocale,
  today,
}: WordsOptions) {
  const dateLocale = DateUtils.getDateFnsLocale(preferredLocale);
  const intlLocale = LocaleUtils.getIntlLocale(preferredLocale);
  // Kept, because making one costs far more than using it.
  const numberFormat = new Intl.NumberFormat(intlLocale, {
    maximumFractionDigits: 1,
  });
  const percentFormat = new Intl.NumberFormat(intlLocale, {
    style: 'percent',
    maximumFractionDigits: 0,
  });
  const thisYear = getMonthAndYear(today).year;

  const date = (day: DayNumber, name: DateFormat) =>
    formatDay(
      day,
      translate(`periodStatistics.dateFormats.${name}`),
      dateLocale,
    );
  const monthName = (day: DayNumber) => formatDay(day, 'LLLL', dateLocale);
  const yearIfOther = (day: DayNumber) => {
    const {year} = getMonthAndYear(day);
    return year === thisYear ? undefined : String(year);
  };
  const withYear = (text: string, year: string | undefined) =>
    year ? `${text} ${year}` : text;

  const figure = (value: number) => numberFormat.format(roundFigure(value));
  const percent = (share: number) => percentFormat.format(share);
  const counted = (value: number) => ({
    count: roundFigure(value),
    text: figure(value),
  });
  const units = (value: number) =>
    translate('periodStatistics.units', counted(value));
  const unitsLabel = (value: number) =>
    translate('periodStatistics.unitsLabel', {count: roundFigure(value)});
  const drinks = (value: number) =>
    translate('periodStatistics.drinks', counted(value));
  const days = (value: number) =>
    translate('periodStatistics.days', counted(value));
  const sessions = (value: number) =>
    translate('periodStatistics.sessions', counted(value));
  const daysWithDrinks = (value: number) =>
    translate('periodStatistics.daysWithDrinks', counted(value));

  /** "23 November", with the year when it isn't this one. */
  const longDay = (day: DayNumber) =>
    withYear(date(day, 'dayAndMonth'), yearIfOther(day));
  /** "Fri 12 Dec", with the year when it isn't this one. */
  const shortDay = (day: DayNumber) =>
    withYear(Str.UCFirst(date(day, 'weekdayAndDay')), yearIfOther(day));

  /** "15 to 21 Dec". */
  const dayRange = ({start, end}: DayWindow) => {
    if (start === end) {
      return withYear(date(start, 'lastDayInRange'), yearIfOther(end));
    }
    const isOneMonth =
      getMonthAndYear(start).month === getMonthAndYear(end).month;
    return withYear(
      translate('periodStatistics.range', {
        from: date(start, isOneMonth ? 'dayOfMonth' : 'dayInRange'),
        to: date(end, isOneMonth ? 'lastDayInRange' : 'dayInRange'),
      }),
      yearIfOther(end),
    );
  };

  /** "Jul to Dec 2026". */
  const monthRange = (window: DayWindow) => {
    const {start: from, end: to} = getNamedMonths(window);
    const fromYear = String(getMonthAndYear(from).year);
    const toYear = String(getMonthAndYear(to).year);
    return translate('periodStatistics.range', {
      from: withYear(
        date(from, 'monthInRange'),
        fromYear === toYear ? undefined : fromYear,
      ),
      to: withYear(date(to, 'monthInRange'), toYear),
    });
  };

  const monthAndYear = (day: DayNumber) =>
    withYear(monthName(day), String(getMonthAndYear(day).year));

  /** A window by its name, as it stands inside a sentence or a label. */
  const windowName = (kind: PeriodKind, window: DayWindow): string => {
    switch (kind) {
      case 'week':
        return dayRange(window);
      case 'month':
        return withYear(monthName(window.start), yearIfOther(window.start));
      case 'halfYear':
        return monthRange(window);
      case 'year':
        return String(getMonthAndYear(window.start).year);
      case 'all':
      default:
        return translate('periodStatistics.since', {
          // The month in the form a date takes, not the one it has by itself.
          date: formatDay(window.start, 'MMMM yyyy', dateLocale),
        });
    }
  };

  /**
   * The name on the time control. A month always carries its year there, and the
   * whole history begins with its first day and not with its first bar.
   */
  const periodName = ({
    kind,
    window,
    firstDay,
  }: Pick<Period, 'kind' | 'window' | 'firstDay'>) =>
    Str.UCFirst(
      kind === 'month'
        ? monthAndYear(window.start)
        : windowName(kind, {...window, start: firstDay ?? window.start}),
    );

  /** What the names of a month and of a year in a sentence are made of. */
  const monthParams = (day: DayNumber) => ({
    month: monthName(day),
    monthIndex: getMonthAndYear(day).month,
    year: yearIfOther(day),
  });
  const yearParams = (day: DayNumber) => ({
    year: String(getMonthAndYear(day).year),
  });
  const inMonth = (day: DayNumber) =>
    translate('periodStatistics.when.inMonth', monthParams(day));
  const inYear = (day: DayNumber) =>
    translate('periodStatistics.when.inYear', yearParams(day));

  /** "from July to December 2023" */
  const fromMonthToMonth = (window: DayWindow) => {
    const {start: from, end: to} = getNamedMonths(window);
    const fromYear = String(getMonthAndYear(from).year);
    const toYear = String(getMonthAndYear(to).year);
    // The months in the form a date takes, as in `since`.
    return translate('periodStatistics.when.fromMonthToMonth', {
      from: withYear(
        formatDay(from, 'MMMM', dateLocale),
        fromYear === toYear ? undefined : fromYear,
      ),
      to: withYear(formatDay(to, 'MMMM', dateLocale), toYear),
    });
  };

  /** The period on screen inside a sentence: "in November", "this week". */
  const whenPeriod = ({kind, window, isCurrent, firstDay}: Period) => {
    switch (kind) {
      case 'week':
        return translate(
          isCurrent
            ? 'periodStatistics.when.thisWeek'
            : 'periodStatistics.when.thatWeek',
        );
      case 'halfYear':
        return isCurrent
          ? translate('periodStatistics.when.theseSixMonths')
          : fromMonthToMonth(window);
      case 'year':
        return inYear(window.start);
      case 'all':
        // From the same month as the name on the time control.
        return translate('periodStatistics.when.since', {
          date: formatDay(firstDay ?? window.start, 'MMMM yyyy', dateLocale),
        });
      case 'month':
      default:
        return inMonth(window.start);
    }
  };

  /**
   * What a running period is compared with: as many days of the earlier one as
   * have passed of this one.
   */
  const whenAtThisPoint = (
    kind: PeriodKind,
    {window, kind: referenceKind}: Reference,
  ) => {
    switch (kind) {
      case 'week':
      case 'halfYear':
        if (referenceKind === 'yearBefore') {
          return translate('periodStatistics.when.atThisPoint.yearBefore');
        }
        return translate(
          kind === 'week'
            ? 'periodStatistics.when.atThisPoint.weekBefore'
            : 'periodStatistics.when.atThisPoint.sixMonthsBefore',
        );
      case 'year':
        return translate(
          'periodStatistics.when.atThisPoint.inYear',
          yearParams(window.start),
        );
      case 'month':
      case 'all':
      default:
        return translate(
          'periodStatistics.when.atThisPoint.inMonth',
          monthParams(window.start),
        );
    }
  };

  /**
   * What a period is compared with inside a sentence: "at this point in
   * November" while only a part of it counts, "in November" once all of it does.
   */
  const whenReference = (kind: PeriodKind, reference: Reference) => {
    const {window, comparable, kind: referenceKind} = reference;
    if (comparable.end !== window.end) {
      return whenAtThisPoint(kind, reference);
    }
    const isYearBefore = referenceKind === 'yearBefore';
    switch (kind) {
      case 'week':
        return translate(
          isYearBefore
            ? 'periodStatistics.when.weekYearBefore'
            : 'periodStatistics.when.weekBefore',
        );
      case 'halfYear':
        return translate(
          isYearBefore
            ? 'periodStatistics.when.sixMonthsYearBefore'
            : 'periodStatistics.when.sixMonthsBefore',
        );
      case 'year':
        return inYear(window.start);
      case 'month':
      case 'all':
      default:
        return inMonth(window.start);
    }
  };

  /** The sentence under the total, or how it's spread when nothing compares. */
  const unitsSentence = (
    summary: WindowSummary,
    comparison?: {before: WindowSummary; units: Change; when: string},
  ) => {
    if (!comparison) {
      return translate('periodStatistics.unitsCard.sessionsOnDays', {
        sessions: sessions(summary.sessions),
        days: days(summary.drinkingDays),
      });
    }
    const {before, units: change, when} = comparison;
    if (change.trend === 'same') {
      return translate('periodStatistics.unitsCard.same', {
        when,
        before: figure(before.units),
      });
    }
    // From the figures as they're shown, so that the reader can check the sum.
    const amount = figure(
      Math.abs(roundFigure(summary.units) - roundFigure(before.units)),
    );
    return translate(
      change.trend === 'more'
        ? 'periodStatistics.unitsCard.more'
        : 'periodStatistics.unitsCard.fewer',
      {amount, when, before: figure(before.units)},
    );
  };

  const startedLogging = (day: DayNumber) =>
    translate('periodStatistics.unitsCard.startedLogging', {
      date: withYear(
        date(day, 'dayAndMonth'),
        String(getMonthAndYear(day).year),
      ),
    });

  /** "2 fewer", under a half of the sum. */
  const changeText = (now: number, before: number, {trend}: Change) => {
    const difference = roundFigure(now) - roundFigure(before);
    if (difference === 0) {
      return translate('periodStatistics.change.none');
    }
    if (trend === 'same') {
      return translate('periodStatistics.change.same');
    }
    return translate(
      difference > 0
        ? 'periodStatistics.change.more'
        : 'periodStatistics.change.fewer',
      {amount: figure(Math.abs(difference))},
    );
  };

  /** What the change came from, or nothing when there is nothing to explain. */
  const driverSentence = (
    {units: change, drinkingDays, driver}: Comparison,
    when: string,
    hasUnitsOnBothSides: boolean,
  ): string | undefined => {
    const isMore = change.trend === 'more';
    switch (driver) {
      case 'opposite':
        return translate(
          drinkingDays.trend === 'more'
            ? 'periodStatistics.addsUp.moreDaysLessEachTime'
            : 'periodStatistics.addsUp.fewerDaysMoreEachTime',
        );
      case 'days':
        return translate(
          isMore
            ? 'periodStatistics.addsUp.moreDays'
            : 'periodStatistics.addsUp.fewerDays',
          {when},
        );
      case 'amount':
        return translate(
          isMore
            ? 'periodStatistics.addsUp.moreEachTime'
            : 'periodStatistics.addsUp.fewerEachTime',
          {when},
        );
      case 'both':
        return translate(
          isMore
            ? 'periodStatistics.addsUp.moreOfBoth'
            : 'periodStatistics.addsUp.fewerOfBoth',
          {when},
        );
      case 'none':
      default:
        return hasUnitsOnBothSides
          ? translate('periodStatistics.addsUp.same', {when})
          : undefined;
    }
  };

  const limitText = (limit: number) => ({count: limit, text: figure(limit)});

  /** The meaning of a colour, by the person's own limits. */
  const stepName = (step: DayStep, limits: UnitsToColors | undefined) => {
    if (step === 'blackout') {
      return translate('common.blackout');
    }
    if (step === 0 || !limits) {
      return translate('periodStatistics.steps.alcoholFree');
    }
    if (step === 1) {
      return translate('periodStatistics.steps.upTo', limitText(limits.yellow));
    }
    return step === 2
      ? translate('periodStatistics.steps.between', {
          from: figure(limits.yellow),
          to: figure(limits.orange),
          count: limits.orange,
        })
      : translate('periodStatistics.steps.over', limitText(limits.orange));
  };

  /**
   * The same as the end of the caption over the columns, which is where the
   * word "units" is.
   */
  const splitName = (step: Exclude<DayStep, 0>, limits: UnitsToColors) => {
    switch (step) {
      case 1:
        return translate('periodStatistics.split.upTo', {
          text: figure(limits.yellow),
        });
      case 2:
        return translate('periodStatistics.split.between', {
          from: figure(limits.yellow),
          to: figure(limits.orange),
        });
      case 3:
        return translate('periodStatistics.split.over', {
          text: figure(limits.orange),
        });
      case 'blackout':
      default:
        return translate('periodStatistics.split.blackout');
    }
  };

  /**
   * What a bar stands for: "November", and "1 to 23 Dec" for a month that is
   * still running or that logging began in, because it's only those days.
   */
  const barName = (bucket: Bucket, grain: Grain, firstDay?: DayNumber) => {
    if (isPartialBar(bucket)) {
      return dayRange({
        start: Math.max(bucket.start, firstDay ?? bucket.start),
        end: Math.min(bucket.end, today),
      });
    }
    switch (grain) {
      case 'day':
        return shortDay(bucket.start);
      case 'week':
        return dayRange(bucket);
      case 'month':
        return Str.UCFirst(
          withYear(monthName(bucket.start), yearIfOther(bucket.start)),
        );
      case 'quarter':
        return Str.UCFirst(
          withYear(
            translate('periodStatistics.range', {
              from: date(bucket.start, 'monthInRange'),
              to: date(bucket.end, 'monthInRange'),
            }),
            yearIfOther(bucket.start),
          ),
        );
      case 'year':
      default:
        return String(getMonthAndYear(bucket.start).year);
    }
  };

  const average = (value: number, grain: Exclude<Grain, 'day'>) =>
    translate(`periodStatistics.unitsCard.average.${grain}`, {
      amount: figure(value),
    });

  const weekdayName = (weekday: Weekday) =>
    Str.UCFirst(formatDay(SUNDAY + weekday, 'cccc', dateLocale));

  /**
   * Which weekdays have the tallest bars, and how much of all units they hold.
   * The bars are averages, and in a period where one weekday came more often
   * than another, the largest totals can belong to other days.
   */
  const weekdaySentence = (weekdays: readonly WeekdayTotal[]) => {
    const total = weekdays.reduce((sum, item) => sum + item.units, 0);
    const [first, second] = [...weekdays].sort(
      (a, b) => b.average - a.average || b.units - a.units,
    );
    const describe = (named: WeekdayTotal[]) => ({
      names: named.map(({weekday}) => weekdayName(weekday)),
      weekdays: named.map(({weekday}) => weekday),
      share: percent(named.reduce((sum, item) => sum + item.units, 0) / total),
    });
    if (
      total > 0 &&
      first.units / total >= ONE_WEEKDAY_SHARE &&
      second.average < first.average * NEARLY_AS_LARGE
    ) {
      return translate('periodStatistics.weekdays.one', describe([first]));
    }
    if (
      total > 0 &&
      (first.units + second.units) / total >= TWO_WEEKDAYS_SHARE
    ) {
      // In the order of the week and not of their size.
      const named = weekdays.filter(item => item === first || item === second);
      return translate('periodStatistics.weekdays.two', describe(named));
    }
    return translate('periodStatistics.weekdays.even');
  };

  const drinkName = (key: DrinkKey) =>
    translate(findDrinkNameTranslationKey(key));

  const drinkSentence = (key: DrinkKey, share: number) =>
    translate('periodStatistics.drinksCard.share', {
      name: drinkName(key),
      share: percent(share),
    });

  /** The app writes times of day in 24 hours, in every language. */
  const hourName = (hour: number) => `${hour}:00`;
  const hourRange = (hour: number) =>
    translate('periodStatistics.range', {
      from: hourName(hour),
      to: hourName((hour + 1) % 24),
    });

  const hourSentence = (hours: HoursOfDay): string | undefined => {
    const busiest = getBusiestHours(hours);
    return busiest
      ? translate('periodStatistics.hours.busiest', {
          from: hourName(busiest.fromHour),
          to: hourName(busiest.toHour),
          share: percent(busiest.share),
        })
      : undefined;
  };

  const axis: AxisText = {
    weekday: day => Str.UCFirst(date(day, 'weekdayInitial')),
    dayOfMonth: getDayOfMonth,
    monthInitial: day => formatDay(day, 'LLLLL', dateLocale),
    shortMonth: day => Str.UCFirst(formatDay(day, 'LLL', dateLocale)),
    year: day => String(getMonthAndYear(day).year),
  };

  return {
    average,
    axis,
    barName,
    changeText,
    dayRange,
    days,
    daysWithDrinks,
    drinkName,
    drinkSentence,
    drinks,
    driverSentence,
    figure,
    hourName,
    hourRange,
    hourSentence,
    longDay,
    percent,
    periodName,
    sessions,
    shortDay,
    splitName,
    startedLogging,
    stepName,
    units,
    unitsLabel,
    unitsSentence,
    weekdayName,
    weekdaySentence,
    whenPeriod,
    whenReference,
    windowName,
  };
}

type StatisticsWords = ReturnType<typeof createStatisticsWords>;

export default createStatisticsWords;
export type {StatisticsWords};
