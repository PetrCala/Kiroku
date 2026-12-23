/* eslint-disable @typescript-eslint/naming-convention -- the keys are dates, colour steps and hours */

import {summarizeWindow, toDayKey, toDayNumber} from '@libs/Statistics/ledger';
import type {DayRun, Ledger} from '@libs/Statistics/ledger';
import type {WeekStart} from '@libs/Statistics/types';
import {
  LIMITS,
  makeHistory,
  makeLedger,
  makeSession,
  windowOf,
} from '../../../../utils/ledgerSessions';

const DECEMBER = windowOf('2026-12-01', '2026-12-31');

function summarize(
  ledger: Ledger,
  today = '2026-12-23',
  window = DECEMBER,
  weekStart: WeekStart = 1,
) {
  return summarizeWindow(ledger, window, {
    limits: LIMITS,
    weekStart,
    today: toDayNumber(today),
  });
}

function writeRun(run: DayRun | undefined) {
  return run && [toDayKey(run.start), toDayKey(run.end), run.length];
}

describe('summarizeWindow', () => {
  it('says nothing about a person who never logged', () => {
    const summary = summarize(makeLedger({}));
    expect(summary).toMatchObject({
      units: 0,
      sessions: 0,
      drinkingDays: 0,
      trackedDays: 0,
      alcoholFreeDays: 0,
      unitsPerDrinkingDay: 0,
      biggestDay: undefined,
      longestAlcoholFreeRun: undefined,
      byDrink: [],
      daysByStep: {0: 0, 1: 0, 2: 0, 3: 0, blackout: 0},
    });
    expect(summary.unitsByWeekday.map(({days}) => days)).toEqual([
      0, 0, 0, 0, 0, 0, 0,
    ]);
  });

  it('counts alcohol-free days from the first logged day to today', () => {
    const ledger = makeLedger(
      makeHistory({'2026-12-05': 4, '2026-12-06': 0, '2026-12-12': 6}),
    );
    const summary = summarize(ledger);
    // 5 to 23 December.
    expect(summary.trackedDays).toBe(19);
    expect(summary.drinkingDays).toBe(2);
    expect(summary.alcoholFreeDays).toBe(17);
    expect(summary.sessions).toBe(3);
    expect(summary.units).toBe(10);
    expect(summary.unitsPerDrinkingDay).toBe(5);
    expect(summary.daysByStep).toEqual({0: 17, 1: 1, 2: 1, 3: 0, blackout: 0});
  });

  it('counts every day of a past period, and none before the first session', () => {
    const ledger = makeLedger(makeHistory({'2026-11-10': 1, '2026-12-02': 1}));
    const november = windowOf('2026-11-01', '2026-11-30');
    const october = windowOf('2026-10-01', '2026-10-31');
    expect(summarize(ledger, '2026-12-23', november).trackedDays).toBe(21);
    expect(summarize(ledger, '2026-12-23', october)).toMatchObject({
      trackedDays: 0,
      alcoholFreeDays: 0,
      longestAlcoholFreeRun: undefined,
    });
  });

  it('puts a day right at a limit on the lower step', () => {
    const {daysByStep} = summarize(
      makeLedger(
        makeHistory({
          '2026-12-01': 5,
          '2026-12-02': 6,
          '2026-12-03': 10,
          '2026-12-04': 11,
        }),
      ),
      '2026-12-04',
    );
    expect(daysByStep).toEqual({0: 0, 1: 1, 2: 2, 3: 1, blackout: 0});
  });

  it('never takes a blackout for alcohol-free, also with nothing logged', () => {
    const summary = summarize(
      makeLedger({
        empty: makeSession('2026-12-20T12:00:00Z', {}, {blackout: true}),
        full: makeSession('2026-12-21T12:00:00Z', {beer: 2}, {blackout: true}),
      }),
    );
    expect(summary.daysByStep).toEqual({0: 2, 1: 0, 2: 0, 3: 0, blackout: 2});
    expect(summary.alcoholFreeDays).toBe(2);
    expect(summary.drinkingDays).toBe(2);
  });

  it('has every day on the first step without limits, as the calendar has', () => {
    const {daysByStep, alcoholFreeDays} = summarizeWindow(
      makeLedger(makeHistory({'2026-12-22': 20})),
      DECEMBER,
      {limits: undefined, weekStart: 1, today: toDayNumber('2026-12-23')},
    );
    expect(daysByStep).toEqual({0: 2, 1: 0, 2: 0, 3: 0, blackout: 0});
    expect(alcoholFreeDays).toBe(1);
  });

  it('finds the biggest day by its total, and the later one of two', () => {
    const {biggestDay} = summarize(
      makeLedger({
        one: makeSession('2026-12-04T12:00:00Z', {beer: 6}),
        two: makeSession('2026-12-05T12:00:00Z', {beer: 4}),
        three: makeSession('2026-12-05T20:00:00Z', {beer: 4}),
        four: makeSession('2026-12-09T20:00:00Z', {beer: 8}),
      }),
    );
    expect(biggestDay && toDayKey(biggestDay.day)).toBe('2026-12-09');
    expect(
      summarize(makeLedger(makeHistory({'2026-12-05': 0}))).biggestDay,
    ).toBe(undefined);
  });

  describe('the longest alcohol-free run', () => {
    it('lies between, before or after the days with drinks', () => {
      const run = (beersByDay: Record<string, number>, today?: string) =>
        writeRun(
          summarize(
            // Logging began before the window, so it is tracked from its start.
            makeLedger(makeHistory({'2026-11-01': 1, ...beersByDay})),
            today,
          ).longestAlcoholFreeRun,
        );
      expect(run({'2026-12-02': 1, '2026-12-10': 1, '2026-12-20': 1})).toEqual([
        '2026-12-11',
        '2026-12-19',
        9,
      ]);
      expect(run({'2026-12-15': 1})).toEqual(['2026-12-01', '2026-12-14', 14]);
      expect(run({'2026-12-05': 1})).toEqual(['2026-12-06', '2026-12-23', 18]);
      expect(run({}, '2027-02-01')).toEqual(['2026-12-01', '2026-12-31', 31]);
      // A session with nothing in it doesn't end a run.
      expect(run({'2026-12-05': 1, '2026-12-10': 0})?.at(2)).toBe(18);
    });

    it('is the later one of two, and none when there was a drink every day', () => {
      const {longestAlcoholFreeRun} = summarize(
        makeLedger(makeHistory({'2026-12-01': 1, '2026-12-04': 1})),
        '2026-12-06',
      );
      expect(writeRun(longestAlcoholFreeRun)).toEqual([
        '2026-12-05',
        '2026-12-06',
        2,
      ]);
      expect(
        summarize(makeLedger(makeHistory({'2026-12-01': 1})), '2026-12-01')
          .longestAlcoholFreeRun,
      ).toBeUndefined();
    });
  });

  it.each([0, 1, 2, 3, 4, 5, 6] as WeekStart[])(
    'averages the weekdays over dry ones too, in a week that starts on %d',
    weekStart => {
      // 1 December 2026 is a Tuesday.
      const {unitsByWeekday} = summarize(
        makeLedger(
          makeHistory({'2026-12-01': 3, '2026-12-08': 6, '2026-12-11': 8}),
        ),
        '2026-12-23',
        DECEMBER,
        weekStart,
      );
      expect(unitsByWeekday.map(({weekday}) => weekday)).toEqual(
        Array.from({length: 7}, (_, i) => (weekStart + i) % 7),
      );
      const on = (weekday: number) =>
        unitsByWeekday.find(item => item.weekday === weekday);
      expect(on(2)).toEqual({weekday: 2, units: 9, days: 4, average: 9 / 4});
      expect(on(5)).toEqual({weekday: 5, units: 8, days: 3, average: 8 / 3});
      expect(on(1)).toEqual({weekday: 1, units: 0, days: 3, average: 0});
      expect(unitsByWeekday.reduce((sum, {days}) => sum + days, 0)).toBe(23);
    },
  );

  it('splits the units by drink, largest first', () => {
    const {byDrink, sdu, drinks} = summarize(
      makeLedger({
        one: makeSession('2026-12-04T12:00:00Z', {beer: 2, weak_shot: 4}),
        two: makeSession('2026-12-05T12:00:00Z', {beer: 1, cocktail: 4}),
      }),
    );
    expect(byDrink.map(({key}) => key)).toEqual([
      'cocktail',
      'beer',
      'weak_shot',
    ]);
    expect(byDrink.at(0)).toMatchObject({units: 6, drinks: 4});
    expect(byDrink.at(0)?.share).toBeCloseTo(6 / 10.2);
    expect(byDrink.reduce((sum, {share}) => sum + share, 0)).toBeCloseTo(1);
    expect(drinks).toBe(11);
    expect(sdu).toBeGreaterThan(0);
  });

  it('counts a session dated in the future on its day, but no day after today', () => {
    const ledger = makeLedger(
      makeHistory({'2026-12-20': 2, '2026-12-23': 0, '2026-12-28': 9}),
    );
    const summary = summarize(ledger);
    expect(summary.units).toBe(11);
    expect(summary.sessions).toBe(3);
    expect(summary.drinkingDays).toBe(2);
    expect(summary.trackedDays).toBe(4);
    expect(summary.alcoholFreeDays).toBe(3);
    expect(summary.daysByStep).toEqual({0: 3, 1: 1, 2: 0, 3: 0, blackout: 0});
    expect(writeRun(summary.longestAlcoholFreeRun)?.at(2)).toBe(3);

    const onlyFuture = summarize(makeLedger(makeHistory({'2026-12-28': 9})));
    expect(onlyFuture).toMatchObject({
      units: 9,
      trackedDays: 0,
      alcoholFreeDays: 0,
      longestAlcoholFreeRun: undefined,
    });
  });
});
