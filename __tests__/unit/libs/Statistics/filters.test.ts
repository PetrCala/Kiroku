import {
  composeFilters,
  dateRange,
  drinkTypeSubset,
  excludeBlackouts,
  forUsers,
  liveSessionsOnly,
} from '@libs/Statistics/filters';
import type {DrinkEvent} from '@libs/Statistics/types';
import CONST from '@src/CONST';

function event(overrides: Partial<DrinkEvent>): DrinkEvent {
  const ts = overrides.ts ?? Date.UTC(2024, 0, 15, 12);
  return {
    userId: 'u1',
    sessionId: 's1',
    ts,
    localDay: '2024-01-15',
    localIsoWeek: '2024-W03',
    localMonth: '2024-01',
    localHour: 12,
    localDow: 0,
    isWeekend: false,
    drinkKey: 'beer',
    count: 1,
    units: 1,
    blackoutSession: false,
    ...overrides,
  };
}

describe('dateRange', () => {
  const start = new Date(2024, 0, 10).getTime();
  const end = new Date(2024, 0, 20, 23, 59, 59, 999).getTime();
  const daysIn = (startMs: number, endMs: number) =>
    [
      '2024-01-09',
      '2024-01-10',
      '2024-01-15',
      '2024-01-20',
      '2024-01-21',
    ].filter(localDay => dateRange(startMs, endMs)(event({localDay})));

  it('keeps the days from the first to the last, both included', () => {
    expect(daysIn(start, end)).toEqual([
      '2024-01-10',
      '2024-01-15',
      '2024-01-20',
    ]);
  });

  it('goes by the days of its bounds, whatever their time', () => {
    const noon = (day: number) => new Date(2024, 0, day, 12).getTime();
    expect(daysIn(noon(10), noon(20))).toEqual(daysIn(start, end));
  });

  it('keeps nothing when it ends before it starts', () => {
    expect(daysIn(end, start)).toEqual([]);
  });

  it("goes by the session's own day, not by the instant", () => {
    const filter = dateRange(start, end);
    // The first day of the range, somewhere further east: on this device it was
    // still the day before.
    expect(
      filter(event({localDay: '2024-01-10', ts: start - 3 * 60 * 60 * 1000})),
    ).toBe(true);
    // The day before the range, somewhere further west.
    expect(
      filter(event({localDay: '2024-01-09', ts: start + 3 * 60 * 60 * 1000})),
    ).toBe(false);
  });
});

describe('drinkTypeSubset', () => {
  it('accepts an array of keys', () => {
    const filter = drinkTypeSubset(['beer', 'wine']);
    expect(filter(event({drinkKey: 'beer'}))).toBe(true);
    expect(filter(event({drinkKey: 'wine'}))).toBe(true);
    expect(filter(event({drinkKey: 'cocktail'}))).toBe(false);
  });

  it('accepts a Set of keys', () => {
    const filter = drinkTypeSubset(new Set(['cocktail']));
    expect(filter(event({drinkKey: 'cocktail'}))).toBe(true);
    expect(filter(event({drinkKey: 'beer'}))).toBe(false);
  });
});

describe('excludeBlackouts', () => {
  it('keeps non-blackout events', () => {
    expect(excludeBlackouts(event({blackoutSession: false}))).toBe(true);
  });

  it('drops blackout events', () => {
    expect(excludeBlackouts(event({blackoutSession: true}))).toBe(false);
  });
});

describe('liveSessionsOnly', () => {
  it('keeps events from live sessions', () => {
    expect(
      liveSessionsOnly(event({sessionType: CONST.SESSION.TYPES.LIVE})),
    ).toBe(true);
  });

  it('drops events from edit sessions', () => {
    expect(
      liveSessionsOnly(event({sessionType: CONST.SESSION.TYPES.EDIT})),
    ).toBe(false);
  });

  it('drops events from legacy untyped sessions', () => {
    expect(liveSessionsOnly(event({sessionType: undefined}))).toBe(false);
  });

  it('composes with other filters (AND)', () => {
    const filter = composeFilters(liveSessionsOnly, drinkTypeSubset(['beer']));
    expect(
      filter?.(
        event({sessionType: CONST.SESSION.TYPES.LIVE, drinkKey: 'beer'}),
      ),
    ).toBe(true);
    expect(
      filter?.(
        event({sessionType: CONST.SESSION.TYPES.EDIT, drinkKey: 'beer'}),
      ),
    ).toBe(false);
  });
});

describe('forUsers', () => {
  it('accepts an array of user ids', () => {
    const filter = forUsers(['alice', 'bob']);
    expect(filter(event({userId: 'alice'}))).toBe(true);
    expect(filter(event({userId: 'carol'}))).toBe(false);
  });

  it('accepts a Set of user ids', () => {
    const filter = forUsers(new Set(['carol']));
    expect(filter(event({userId: 'carol'}))).toBe(true);
    expect(filter(event({userId: 'alice'}))).toBe(false);
  });
});

describe('composeFilters', () => {
  it('returns undefined when all inputs are undefined', () => {
    expect(composeFilters(undefined, undefined)).toBeUndefined();
  });

  it('returns the lone filter when only one is provided', () => {
    const only = excludeBlackouts;
    expect(composeFilters(undefined, only)).toBe(only);
  });

  it('ANDs multiple filters', () => {
    const filter = composeFilters(excludeBlackouts, drinkTypeSubset(['beer']));
    expect(filter?.(event({drinkKey: 'beer'}))).toBe(true);
    expect(filter?.(event({blackoutSession: true, drinkKey: 'beer'}))).toBe(
      false,
    );
    expect(filter?.(event({drinkKey: 'wine'}))).toBe(false);
  });

  it('short-circuits on the first failing predicate', () => {
    let secondCalled = false;
    const composed = composeFilters(
      () => false,
      () => {
        secondCalled = true;
        return true;
      },
    );
    composed?.(event({}));
    expect(secondCalled).toBe(false);
  });
});
