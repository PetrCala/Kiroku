import {act, renderHook} from '@testing-library/react-native';
import {InteractionManager} from 'react-native';
import useAggregate from '@hooks/useStatistics/useAggregate';
import {
  aggregate,
  byDay,
  byDrinkKey,
  countEvents,
  sumUnits,
} from '@libs/Statistics';
import type {DrinkEvent} from '@libs/Statistics';

function makeEvent(overrides: Partial<DrinkEvent>): DrinkEvent {
  const ts = overrides.ts ?? 0;
  return {
    userId: 'u1',
    sessionId: 's1',
    ts,
    localDay: '2025-06-12',
    localIsoWeek: '2025-W24',
    localMonth: '2025-06',
    localHour: 12,
    localDow: 3,
    isWeekend: false,
    drinkKey: 'beer',
    count: 1,
    units: 1,
    sdu: undefined,
    blackoutSession: false,
    sessionDurationMin: undefined,
    ...overrides,
  };
}

const EVENTS: DrinkEvent[] = [
  makeEvent({
    ts: Date.UTC(2025, 5, 12, 15),
    localDay: '2025-06-12',
    isWeekend: false,
    drinkKey: 'beer',
    units: 3,
  }),
  makeEvent({
    ts: Date.UTC(2025, 5, 13, 15),
    localDay: '2025-06-13',
    isWeekend: false,
    drinkKey: 'wine',
    units: 2,
  }),
  makeEvent({
    ts: Date.UTC(2025, 5, 14, 20),
    localDay: '2025-06-14',
    isWeekend: true,
    drinkKey: 'cocktail',
    units: 4,
  }),
];

/** Has to be the same function each render, or the hook starts over. */
const isOnWeekend = (event: DrinkEvent) => event.isWeekend;

describe('useAggregate', () => {
  let runAfterSpy: jest.SpyInstance;

  beforeEach(() => {
    // Run the deferred aggregate synchronously by default so existing
    // assertions observe the post-compute Map. The transition tests below
    // override this spy locally to inspect the loading → loaded edge.
    runAfterSpy = jest
      .spyOn(InteractionManager, 'runAfterInteractions')
      .mockImplementation((cb: unknown) => {
        (cb as () => void)();
        return {cancel: jest.fn(), then: () => {}} as never;
      });
  });

  afterEach(() => {
    runAfterSpy.mockRestore();
  });

  test('delegates to aggregate() — by-day sum of units', () => {
    const {result} = renderHook(() => useAggregate(EVENTS, byDay, sumUnits));

    const expected = aggregate(EVENTS, byDay, sumUnits);

    expect(Array.from(result.current.entries())).toEqual(
      Array.from(expected.entries()),
    );
  });

  test('filter passthrough: only the events it keeps get a bucket', () => {
    const {result} = renderHook(() =>
      useAggregate(EVENTS, byDay, sumUnits, isOnWeekend),
    );

    expect(Array.from(result.current.keys())).toEqual(['2025-06-14']);
    expect(result.current.get('2025-06-14')).toBe(4);
  });

  test('different bucketer produces different shape', () => {
    const {result} = renderHook(() =>
      useAggregate(EVENTS, byDrinkKey, countEvents),
    );

    expect(result.current.get('beer')).toBe(1);
    expect(result.current.get('wine')).toBe(1);
    expect(result.current.get('cocktail')).toBe(1);
  });

  test('empty events yields empty map', () => {
    const {result} = renderHook(() => useAggregate([], byDay, sumUnits));

    expect(result.current.size).toBe(0);
  });

  test('content is identical when re-rendered with the same inputs', () => {
    const {result, rerender} = renderHook(() =>
      useAggregate(EVENTS, byDay, sumUnits),
    );
    const firstEntries = Array.from(result.current.entries());

    rerender(undefined);

    expect(Array.from(result.current.entries())).toEqual(firstEntries);
  });

  test('defers the aggregate pass past the interaction frame', () => {
    let pending: (() => void) | null = null;
    runAfterSpy.mockImplementation((cb: unknown) => {
      pending = cb as () => void;
      return {cancel: jest.fn(), then: () => {}} as never;
    });

    const {result} = renderHook(() => useAggregate(EVENTS, byDay, sumUnits));

    // Before the callback runs, the hook returns an empty map.
    expect(result.current.size).toBe(0);

    act(() => {
      pending?.();
    });

    expect(result.current.size).toBeGreaterThan(0);
  });

  test('cancels deferred aggregate work on unmount', () => {
    const cancel = jest.fn();
    runAfterSpy.mockImplementation(() => ({cancel, then: () => {}}) as never);

    const {unmount} = renderHook(() => useAggregate(EVENTS, byDay, sumUnits));
    unmount();

    expect(cancel).toHaveBeenCalled();
  });
});
