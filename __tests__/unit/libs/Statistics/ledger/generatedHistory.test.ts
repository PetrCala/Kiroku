import {
  deriveCalendarMonth,
  groupSessionsByMonth,
} from '@components/SessionsCalendar/deriveCalendarMonth';
import {sessionsToDayMarking} from '@libs/DataHandling';
import {
  bucketWindow,
  countDays,
  DAY_STEPS,
  getDayStep,
  getReference,
  hoursOfDay,
  listPeriods,
  runningTotal,
  summarizeWindow,
  toDayKey,
  toDayNumber,
} from '@libs/Statistics/ledger';
import type {
  Bucket,
  DayStep,
  PeriodKind,
  StepTotals,
} from '@libs/Statistics/ledger';
import type {WeekStart} from '@libs/Statistics/types';
import CONST from '@src/CONST';
import type {DrinkingSessionList, Preferences} from '@src/types/onyx';
import type Drinks from '@src/types/onyx/Drinks';
import type {SelectedTimezone} from '@src/types/onyx/UserData';
import {
  LIMITS,
  makeLedger,
  makeSession,
  UNITS,
} from '../../../../utils/ledgerSessions';

const TODAY = '2026-12-23';
const HISTORY_DAYS = 1250;
const FALLBACK_ZONE = 'Europe/Prague';
const ZONES = [
  'Europe/Prague',
  'Europe/Prague',
  'America/New_York',
  'Asia/Tokyo',
  'Australia/Lord_Howe',
  undefined,
];
const KINDS: PeriodKind[] = ['week', 'month', 'halfYear', 'year', 'all'];

/** Always the same numbers, so a failure can be run again. */
function makeRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

/**
 * Sessions over three and a half years, in no order: some days have several,
 * some sessions nothing in them, a few are blackouts, and they come from zones
 * whose clocks change at different times.
 */
function makeRandomHistory(): DrinkingSessionList {
  const random = makeRandom(20261223);
  const pick = <T>(items: readonly T[]) =>
    items[Math.floor(random() * items.length)];
  const lastMs = Date.parse(`${TODAY}T10:00:00Z`);
  const sessions: DrinkingSessionList = {};
  for (let i = 0; i < 700; i++) {
    const startMs =
      lastMs - Math.floor(random() * HISTORY_DAYS * 24 * 60) * 60 * 1000;
    const drinks: Drinks = {};
    const kinds = Math.floor(random() * 4);
    for (let j = 0; j < kinds; j++) {
      drinks[pick(Object.values(CONST.DRINKS.KEYS))] =
        1 + Math.floor(random() * 5);
    }
    sessions[`s${i}`] = makeSession(new Date(startMs).toISOString(), drinks, {
      timezone: pick(ZONES) as SelectedTimezone | undefined,
      blackout: random() < 0.04,
      type: random() < 0.3 ? 'live' : 'edit',
    });
  }
  return sessions;
}

const PALETTE = {
  green: '#00aa00',
  yellow: '#ffff00',
  orange: '#ff8800',
  red: '#ff0000',
  black: '#000000',
};
const PREFERENCES = {
  first_day_of_week: 'Monday',
  drinks_to_units: UNITS,
  units_to_colors: LIMITS,
  session_color_palette: PALETTE,
} as Preferences;
const STEP_COLORS = new Map<DayStep, string>([
  [0, PALETTE.green],
  [1, PALETTE.yellow],
  [2, PALETTE.orange],
  [3, PALETTE.red],
  ['blackout', PALETTE.black],
]);

function sumSteps(totals: StepTotals): number {
  return DAY_STEPS.reduce<number>((sum, step) => sum + totals[step], 0);
}

const sessions = makeRandomHistory();
const ledger = makeLedger(sessions, {timezone: FALLBACK_ZONE});
const today = toDayNumber(TODAY);

describe('a generated history', () => {
  it('is one that puts the rules to the test', () => {
    expect(ledger.days.length).toBeGreaterThan(400);
    expect(ledger.days.some(day => day.sessions.length > 2)).toBe(true);
    const steps = new Set(ledger.days.map(day => getDayStep(day, LIMITS)));
    expect(steps.size).toBe(DAY_STEPS.length);
  });

  it('has the days, totals and colours of the calendar', () => {
    const byMonth = groupSessionsByMonth(
      sessions,
      FALLBACK_ZONE,
      CONST.DAY_BOUNDARY.MIDNIGHT,
    );
    const recordByDay = new Map(
      ledger.days.map(day => [toDayKey(day.day), day]),
    );
    let compared = 0;
    byMonth.forEach((monthEntriesByDay, monthKey) => {
      const [year, month] = monthKey.split('-').map(Number);
      const calendar = deriveCalendarMonth({
        year,
        month: month - 1,
        monthEntriesByDay,
        effectivePreferences: PREFERENCES,
        endClamp: null,
      });
      calendar.dayData.forEach((cell, dayKey) => {
        const record = recordByDay.get(dayKey);
        const step = record ? getDayStep(record, LIMITS) : 0;
        // Not "close to": a last digit apart is another colour at a limit.
        expect(record?.units).toBe(cell.units);
        expect(STEP_COLORS.get(step)).toBe(String(cell.marking.color));
        compared += record ? 1 : 0;
      });
      monthEntriesByDay.forEach((entries, dayKey) => {
        const marking = sessionsToDayMarking(
          entries.map(({session}) => session),
          PREFERENCES,
        );
        expect(recordByDay.get(dayKey)?.units).toBe(marking?.units);
        expect(recordByDay.get(dayKey)?.sessions).toHaveLength(entries.length);
      });
    });
    expect(compared).toBe(ledger.days.length);
  });

  describe.each(KINDS)('by %s', kind => {
    it.each([0, 1, 6] as WeekStart[])(
      'agrees with itself in every period, weeks starting on %d',
      weekStart => {
        const options = {limits: LIMITS, weekStart, today};
        const list = listPeriods(ledger, kind, options);
        let units = 0;
        list.forEach(({period, ...listed}) => {
          const summary = summarizeWindow(ledger, period.window, options);
          const buckets = bucketWindow(
            ledger,
            period.window,
            period.grain,
            options,
          );
          const sum = (of: (bucket: Bucket) => number) =>
            buckets.reduce((total, bucket) => total + of(bucket), 0);
          units += summary.units;

          expect(listed.units).toBeCloseTo(summary.units);
          expect(listed.drinkingDays).toBe(summary.drinkingDays);

          // The bars cover the period without a gap and add up to it.
          expect(buckets.at(0)?.start).toBe(period.window.start);
          expect(buckets.at(-1)?.end).toBe(period.window.end);
          buckets.slice(1).forEach((bucket, index) => {
            expect(bucket.start).toBe((buckets.at(index)?.end ?? NaN) + 1);
          });
          expect(sum(bucket => bucket.units)).toBeCloseTo(summary.units);
          expect(sum(bucket => bucket.drinks)).toBe(summary.drinks);
          expect(sum(bucket => bucket.drinkingDays)).toBe(summary.drinkingDays);
          expect(sum(({unitsByStep}) => sumSteps(unitsByStep))).toBeCloseTo(
            summary.units,
          );

          expect(sumSteps(summary.daysByStep)).toBe(summary.trackedDays);
          expect(summary.drinkingDays + summary.alcoholFreeDays).toBe(
            summary.trackedDays,
          );
          expect(
            summary.drinkingDays * summary.unitsPerDrinkingDay,
          ).toBeCloseTo(summary.units);
          expect(
            summary.unitsByWeekday.reduce((all, item) => all + item.days, 0),
          ).toBe(summary.trackedDays);
          expect(
            summary.unitsByWeekday.reduce((all, item) => all + item.units, 0),
          ).toBeCloseTo(summary.units);

          expect(
            summary.byDrink.reduce((all, drink) => all + drink.units, 0),
          ).toBeCloseTo(summary.units);
          summary.byDrink.forEach(drink => {
            const own = bucketWindow(ledger, period.window, period.grain, {
              ...options,
              drinkKey: drink.key,
            });
            expect(
              own.reduce((all, bucket) => all + bucket.units, 0),
            ).toBeCloseTo(drink.units);
          });

          expect(runningTotal(ledger, period.window).at(-1)?.units).toBeCloseTo(
            summary.units,
          );
          expect(
            hoursOfDay(ledger, period.window).hours.reduce(
              (all, hour) => all + hour.units,
              0,
            ),
          ).toBeLessThanOrEqual(summary.units + 1e-6);

          (['previous', 'yearBefore'] as const).forEach(referenceKind => {
            const reference = getReference(period, referenceKind, {
              ...options,
              firstDay: ledger.firstDay,
            });
            if (!reference) {
              return;
            }
            expect(reference.window.end).toBeLessThan(period.window.start);
            expect(reference.comparable.start).toBe(reference.window.start);
            expect(countDays(reference.comparable)).toBe(
              period.isCurrent
                ? Math.min(
                    countDays(period.elapsed),
                    countDays(reference.window),
                  )
                : countDays(reference.window),
            );
          });
        });
        // Every session is in one period of a kind, and in no second one.
        expect(units).toBeCloseTo(
          ledger.days.reduce((all, day) => all + day.units, 0),
        );
      },
    );
  });
});
