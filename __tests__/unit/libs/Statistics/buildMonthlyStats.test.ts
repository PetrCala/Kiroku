import {buildMonthlyStats} from '@libs/Statistics/overview';
import type {DrinkEvent} from '@libs/Statistics/types';
import type {DateString} from '@src/types/onyx/OnyxCommon';

const THRESHOLDS = {yellow: 5, orange: 10};

function event(
  localDay: string,
  units: number,
  overrides?: Partial<DrinkEvent>,
): DrinkEvent {
  const ts = overrides?.ts ?? new Date(`${localDay}T12:00:00`).getTime();
  return {
    userId: 'u1',
    sessionId: `s-${localDay}`,
    ts,
    localDay,
    localIsoWeek: '2026-W01',
    localMonth: localDay.slice(0, 7),
    localHour: 12,
    localDow: 0,
    isWeekend: false,
    drinkKey: 'beer',
    count: 1,
    units,
    blackoutSession: false,
    ...overrides,
  };
}

describe('buildMonthlyStats — same-chunk previous window', () => {
  it('clamps the previous month to the current month-to-date chunk', () => {
    // Viewing June while it is in progress (June 16).
    const now = new Date(2026, 5, 16, 12, 0, 0);
    const events = [
      event('2026-06-10', 5), // current month, day 10
      event('2026-05-10', 3), // previous month, within the 1–16 chunk
      event('2026-05-25', 100), // previous month, AFTER the chunk — must be excluded
    ];

    const {current, previous, isCurrentMonth} = buildMonthlyStats(
      events,
      2026,
      6,
      now,
      now,
      THRESHOLDS,
    );

    expect(isCurrentMonth).toBe(true);
    expect(current.elapsedDays).toBe(16);
    expect(current.totalUnits).toBe(5);
    // Previous window is May 1–16, so the May 25 spike is NOT counted.
    expect(previous.elapsedDays).toBe(16);
    expect(previous.totalUnits).toBe(3);
  });

  it('keeps the full previous month for a past complete month', () => {
    // It is June; viewing March (fully elapsed).
    const now = new Date(2026, 5, 16, 12, 0, 0);
    const events = [
      event('2026-03-10', 4),
      event('2026-02-25', 7), // late February — included only with a full window
    ];

    const {current, previous, isCurrentMonth} = buildMonthlyStats(
      events,
      2026,
      3,
      now,
      now,
      THRESHOLDS,
    );

    expect(isCurrentMonth).toBe(false);
    expect(current.elapsedDays).toBe(31);
    expect(previous.elapsedDays).toBe(28);
    expect(previous.totalUnits).toBe(7);
  });

  it('falls back to the whole short previous month near a long month end', () => {
    // March 30: 30 elapsed days, but February only has 28 — no overflow.
    const now = new Date(2026, 2, 30, 12, 0, 0);
    const events = [event('2026-03-05', 9), event('2026-02-15', 6)];

    const {current, previous} = buildMonthlyStats(
      events,
      2026,
      3,
      now,
      now,
      THRESHOLDS,
    );

    expect(current.elapsedDays).toBe(30);
    // Clamped to February's real length, not March 2.
    expect(previous.elapsedDays).toBe(28);
    expect(previous.totalUnits).toBe(6);
  });
});

describe('buildMonthlyStats — comparisonAvailable', () => {
  const trackingStartDay = '2026-01-01' as DateString;

  it('is false for a future month (no elapsed days)', () => {
    const now = new Date(2026, 5, 16, 12, 0, 0);
    const {current, comparisonAvailable} = buildMonthlyStats(
      [event('2026-06-10', 5)],
      2026,
      7, // July — future
      now,
      now,
      THRESHOLDS,
      trackingStartDay,
    );
    expect(current.elapsedDays).toBe(0);
    expect(comparisonAvailable).toBe(false);
  });

  it('is false when the previous window predates the first tracked day', () => {
    // First ever activity April 5; viewing April ⇒ previous (March) has no baseline.
    const now = new Date(2026, 5, 16, 12, 0, 0);
    const {comparisonAvailable} = buildMonthlyStats(
      [event('2026-04-10', 5)],
      2026,
      4,
      now,
      now,
      THRESHOLDS,
      '2026-04-05' as DateString,
    );
    expect(comparisonAvailable).toBe(false);
  });

  it('is true for a normal month with a prior baseline', () => {
    const now = new Date(2026, 5, 16, 12, 0, 0);
    const {comparisonAvailable} = buildMonthlyStats(
      [event('2026-04-10', 5), event('2026-05-10', 3)],
      2026,
      5,
      now,
      now,
      THRESHOLDS,
      trackingStartDay,
    );
    expect(comparisonAvailable).toBe(true);
  });

  it('keeps the comparison for a genuinely alcohol-free tracked month', () => {
    // Tracking started in January; May and April have zero drinks but are still
    // tracked — the comparison stays available.
    const now = new Date(2026, 5, 16, 12, 0, 0);
    const {current, previous, comparisonAvailable} = buildMonthlyStats(
      [event('2026-01-10', 5)],
      2026,
      5,
      now,
      now,
      THRESHOLDS,
      trackingStartDay,
    );
    expect(current.totalUnits).toBe(0);
    expect(previous.totalUnits).toBe(0);
    expect(comparisonAvailable).toBe(true);
  });

  it('falls back to the earliest event when no floor is supplied', () => {
    const now = new Date(2026, 5, 16, 12, 0, 0);

    // First event is April 10 ⇒ viewing April has no baseline (March predates it).
    const firstMonth = buildMonthlyStats(
      [event('2026-04-10', 5)],
      2026,
      4,
      now,
      now,
      THRESHOLDS,
    );
    expect(firstMonth.comparisonAvailable).toBe(false);

    // With an earlier April event, May has a baseline.
    const laterMonth = buildMonthlyStats(
      [event('2026-04-10', 5), event('2026-05-10', 3)],
      2026,
      5,
      now,
      now,
      THRESHOLDS,
    );
    expect(laterMonth.comparisonAvailable).toBe(true);
  });
});

describe('buildMonthlyStats — windowed input is lossless', () => {
  // Codifies the home-screen optimisation (`useHomeStats` / `useDrinkEvents`'
  // `window` option): the scorecard reads only the visible + previous month, so
  // feeding just that window must yield a byte-identical summary to the full
  // multi-month history — provided the first-activity floor is supplied (which
  // bypasses the whole-array earliest-event scan). Guards the window bounds
  // against drift from `buildMonthlyStats`' own internal windows.
  it('matches the full-history result for the visible + previous month', () => {
    const now = new Date(2026, 5, 16, 12, 0, 0);
    const trackingStartDay = '2026-01-01' as DateString;
    const full = [
      event('2026-01-05', 8), // far history — outside the window
      event('2026-03-20', 4), // outside the window
      event('2026-05-03', 6), // previous month — inside the window
      event('2026-05-14', 2), // previous month — inside the window
      event('2026-06-02', 7), // current month — inside the window
      event('2026-06-11', 5), // current month — inside the window
    ];

    const year = 2026;
    const month = 6; // 1-based, matching buildMonthlyStats / useHomeStats
    const windowed = full.filter(e => e.localDay >= '2026-05-01');

    // Sanity: the window actually dropped the Jan/Mar far-history events.
    expect(windowed).toHaveLength(4);

    const fromFull = buildMonthlyStats(
      full,
      year,
      month,
      now,
      now,
      THRESHOLDS,
      trackingStartDay,
    );
    const fromWindow = buildMonthlyStats(
      windowed,
      year,
      month,
      now,
      now,
      THRESHOLDS,
      trackingStartDay,
    );

    // Deep-equals across current, previous, subPeriods, isCurrentMonth and
    // comparisonAvailable.
    expect(fromWindow).toEqual(fromFull);
  });
});

describe('buildMonthlyStats: days are those of the sessions', () => {
  const HOUR = 60 * 60 * 1000;
  // The device is in June since then.
  const juneStarts = new Date(2026, 5, 1).getTime();
  const lastDay = new Date(2026, 5, 16, 12);

  it('puts a session at the edge of a month where its own day is', () => {
    const {current, previous} = buildMonthlyStats(
      [
        // Further east it was June already.
        event('2026-06-01', 5, {ts: juneStarts - 3 * HOUR}),
        // Further west it was still May, and May 31 is past the same chunk.
        event('2026-05-31', 100, {ts: juneStarts + 3 * HOUR}),
        event('2026-05-01', 3, {ts: new Date(2026, 4, 1).getTime() - 3 * HOUR}),
      ],
      2026,
      6,
      lastDay,
      lastDay,
      THRESHOLDS,
    );
    expect(current.totalUnits).toBe(5);
    expect(previous.totalUnits).toBe(3);
  });

  it('counts the last day whole and nothing after it', () => {
    const {current} = buildMonthlyStats(
      [
        event('2026-06-16', 2, {ts: new Date(2026, 5, 16, 23).getTime()}),
        event('2026-06-17', 7, {ts: new Date(2026, 5, 16, 20).getTime()}),
      ],
      2026,
      6,
      lastDay,
      lastDay,
      THRESHOLDS,
    );
    expect(current.totalUnits).toBe(2);
    expect(current.elapsedDays).toBe(16);
  });
});

describe("buildMonthlyStats: the last day is in the next month and today isn't", () => {
  const today = new Date(2026, 11, 31);
  const lastDay = new Date(2027, 0, 1, 12);
  const events = [
    event('2026-11-30', 4),
    event('2026-12-01', 6),
    event('2026-12-31', 3),
    event('2027-01-01', 2),
  ];
  const build = (year: number, month: number) =>
    buildMonthlyStats(events, year, month, today, lastDay, THRESHOLDS);

  it('keeps the month of today the current one, up to its own end', () => {
    const {current, previous, subPeriods, isCurrentMonth} = build(2026, 12);
    expect(isCurrentMonth).toBe(true);
    expect(current.elapsedDays).toBe(31);
    expect(current.totalUnits).toBe(9);
    expect(previous.elapsedDays).toBe(30);
    expect(previous.totalUnits).toBe(4);
    // The week of 28 December, which 1 January is in too.
    expect(subPeriods.at(-1)?.key).toBe('2026-W53');
  });

  it('has the next month begun', () => {
    const {current, previous, isCurrentMonth, comparisonAvailable} = build(
      2027,
      1,
    );
    expect(isCurrentMonth).toBe(true);
    expect(current.elapsedDays).toBe(1);
    expect(current.totalUnits).toBe(2);
    // The same chunk of December.
    expect(previous.elapsedDays).toBe(1);
    expect(previous.totalUnits).toBe(6);
    expect(comparisonAvailable).toBe(true);
  });

  it('has the month before over', () => {
    expect(build(2026, 11).isCurrentMonth).toBe(false);
  });
});
