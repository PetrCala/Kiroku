/* eslint-disable @typescript-eslint/naming-convention -- the keys are dates, colour steps and hours */

import {
  averageFinishedBucket,
  bucketWindow,
  runningTotal,
  toDayKey,
  toDayNumber,
} from '@libs/Statistics/ledger';
import type {Bucket, Grain, Ledger} from '@libs/Statistics/ledger';
import type {DrinkKey} from '@src/types/onyx/Drinks';
import {
  LIMITS,
  makeHistory,
  makeLedger,
  makeSession,
  windowOf,
} from '../../../../utils/ledgerSessions';

function cut(
  ledger: Ledger,
  window: ReturnType<typeof windowOf>,
  grain: Grain,
  {today = '2026-12-23', drinkKey}: {today?: string; drinkKey?: DrinkKey} = {},
) {
  return bucketWindow(ledger, window, grain, {
    limits: LIMITS,
    weekStart: 1,
    today: toDayNumber(today),
    drinkKey,
  });
}

const starts = (buckets: Bucket[]) => buckets.map(({start}) => toDayKey(start));

describe('bucketWindow', () => {
  it('has a bar for every day, with the days to come empty', () => {
    const buckets = cut(
      makeLedger(makeHistory({'2026-12-21': 2, '2026-12-23': 7})),
      windowOf('2026-12-21', '2026-12-27'),
      'day',
    );
    expect(buckets.map(({units}) => units)).toEqual([2, 0, 7, 0, 0, 0, 0]);
    expect(buckets.map(({isFuture}) => isFuture)).toEqual([
      false,
      false,
      false,
      true,
      true,
      true,
      true,
    ]);
    expect(buckets.map(({isPartial}) => isPartial).indexOf(true)).toBe(2);
    expect(buckets.at(2)?.unitsByStep).toEqual({
      0: 0,
      1: 0,
      2: 7,
      3: 0,
      blackout: 0,
    });
  });

  it('cuts weeks, months, quarters and years along the calendar', () => {
    const ledger = makeLedger({});
    const year = windowOf('2026-01-01', '2026-12-31');
    expect(cut(ledger, year, 'month')).toHaveLength(12);
    expect(starts(cut(ledger, year, 'quarter'))).toEqual([
      '2026-01-01',
      '2026-04-01',
      '2026-07-01',
      '2026-10-01',
    ]);
    expect(
      starts(cut(ledger, windowOf('2024-01-01', '2026-12-31'), 'year')),
    ).toEqual(['2024-01-01', '2025-01-01', '2026-01-01']);
    // A bar at either end stops where the window does.
    const weeks = cut(ledger, windowOf('2026-12-30', '2027-01-05'), 'week');
    expect(starts(weeks)).toEqual(['2026-12-30', '2027-01-04']);
    expect(weeks.at(1)?.end).toBe(toDayNumber('2027-01-05'));
  });

  it('stacks a longer bar by the colour of its days', () => {
    const [week] = cut(
      makeLedger({
        ...makeHistory({'2026-12-14': 2, '2026-12-15': 4, '2026-12-16': 12}),
        blackout: makeSession(
          '2026-12-18T20:00:00Z',
          {beer: 9},
          {blackout: true},
        ),
        empty: makeSession('2026-12-19T20:00:00Z'),
      }),
      windowOf('2026-12-14', '2026-12-20'),
      'week',
    );
    expect(week).toMatchObject({units: 27, drinks: 27, drinkingDays: 4});
    expect(week.unitsByStep).toEqual({0: 0, 1: 6, 2: 0, 3: 12, blackout: 9});
  });

  it('counts one drink on its own, in the colours of the whole days', () => {
    const ledger = makeLedger({
      one: makeSession('2026-12-14T12:00:00Z', {beer: 6, wine: 1}),
      two: makeSession('2026-12-14T20:00:00Z', {wine: 2}),
      three: makeSession('2026-12-15T12:00:00Z', {beer: 3}),
    });
    const [week] = cut(ledger, windowOf('2026-12-14', '2026-12-20'), 'week', {
      drinkKey: 'wine',
    });
    expect(week.units).toBeCloseTo(3.3);
    expect(week).toMatchObject({drinks: 3, drinkingDays: 1});
    expect(week.unitsByStep[1]).toBe(0);
    expect(week.unitsByStep[2]).toBeCloseTo(3.3);
  });

  it('averages the finished bars since logging began', () => {
    const ledger = makeLedger(
      makeHistory({
        // The first month is cut short by the first session, the last by today.
        '2026-08-10': 30,
        '2026-09-10': 4,
        '2026-10-10': 8,
        '2026-12-10': 50,
      }),
    );
    const months = cut(ledger, windowOf('2026-01-01', '2026-12-31'), 'month');
    expect(months.map(({isBeforeHistory}) => isBeforeHistory)).toEqual(
      Array.from({length: 12}, (_, month) => month < 7),
    );
    expect(months.flatMap(({isPartial}, i) => (isPartial ? [i] : []))).toEqual([
      7, 11,
    ]);
    expect(averageFinishedBucket(months)).toBe(4);
    expect(averageFinishedBucket([])).toBeUndefined();
    expect(averageFinishedBucket(months.slice(0, 8))).toBeUndefined();
  });

  it('takes a month whole when logging began on its first day', () => {
    const [november] = cut(
      makeLedger(makeHistory({'2026-11-01': 1})),
      windowOf('2026-11-01', '2026-11-30'),
      'month',
    );
    expect(november.isPartial).toBe(false);
  });
});

describe('runningTotal', () => {
  it('adds up day by day and ends in the total', () => {
    const points = runningTotal(
      makeLedger(
        makeHistory({'2026-11-30': 5, '2026-12-02': 2, '2026-12-04': 3}),
      ),
      windowOf('2026-12-01', '2026-12-05'),
    );
    expect(points.map(({units}) => units)).toEqual([0, 2, 2, 5, 5]);
    expect(points.at(0)?.day).toBe(toDayNumber('2026-12-01'));
    expect(points.at(4)?.day).toBe(toDayNumber('2026-12-05'));
  });
});
