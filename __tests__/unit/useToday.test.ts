/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Today on a phone that moves. `Date` stays on the test machine's timezone all
 * along, as it can on a phone, and `Intl` says where the phone is.
 */
import {act, cleanup, renderHook} from '@testing-library/react-native';
import useToday from '@hooks/useToday';
import {timestampToDateString} from '@libs/DataHandling';
import * as TimezoneUtils from '@libs/TimezoneUtils';
import type {SelectedTimezone} from '@src/types/onyx/UserData';

let deviceTimezone: SelectedTimezone = 'Europe/Prague';
const getDeviceTimezone = jest.spyOn(TimezoneUtils, 'getDeviceTimezone');

/** Called when the app comes to the front or leaves it. */
const mockOnVisibilityChange = new Set<() => void>();
jest.mock('@libs/Visibility', () => ({
  __esModule: true,
  default: {
    onVisibilityChange: (callback: () => void) => {
      mockOnVisibilityChange.add(callback);
      return () => mockOnVisibilityChange.delete(callback);
    },
  },
}));
const comeToFront = () =>
  act(() => mockOnVisibilityChange.forEach(onChange => onChange()));

const show = (timezone: SelectedTimezone, now: string) => {
  deviceTimezone = timezone;
  jest.useFakeTimers({now: new Date(now)});
  const {result} = renderHook(() => useToday());
  return () => timestampToDateString(result.current);
};

beforeEach(() => {
  getDeviceTimezone.mockImplementation(() => deviceTimezone);
});

afterEach(() => {
  cleanup();
  jest.useRealTimers();
});

describe('useToday', () => {
  // At one instant these are three days, so no machine has them all by `Date`.
  it.each<[SelectedTimezone, string]>([
    ['Pacific/Pago_Pago', '2026-12-24'],
    ['Europe/Prague', '2026-12-25'],
    ['Pacific/Kiritimati', '2026-12-26'],
  ])('is the day in %s, whatever `Date` thinks', (timezone, day) => {
    expect(show(timezone, '2026-12-25T10:30:00Z')()).toBe(day);
  });

  it('follows a phone that lands in another country, once it is looked at', () => {
    const today = show('Europe/Prague', '2026-12-25T23:30:00Z');
    expect(today()).toBe('2026-12-26');
    deviceTimezone = 'America/New_York';
    comeToFront();
    expect(today()).toBe('2026-12-25');
  });

  it('moves on at the midnight of the place the phone is in', () => {
    const today = show('America/New_York', '2026-12-26T04:59:59Z');
    expect(today()).toBe('2026-12-25');
    act(() => jest.advanceTimersByTime(1000));
    expect(today()).toBe('2026-12-26');
    act(() => jest.advanceTimersByTime(24 * 60 * 60 * 1000));
    expect(today()).toBe('2026-12-27');
  });

  it('moves on where the clocks change at midnight', () => {
    // 5 September 2026 in Santiago ends at 24:00, which is 01:00 of the 6th.
    const today = show('America/Santiago', '2026-09-06T03:59:59Z');
    expect(today()).toBe('2026-09-05');
    act(() => jest.advanceTimersByTime(1000));
    expect(today()).toBe('2026-09-06');
  });

  it('looks once for a whole feed', () => {
    show('Europe/Prague', '2026-12-25T10:30:00Z');
    getDeviceTimezone.mockClear();
    const cards = Array.from({length: 20}, () => renderHook(() => useToday()));
    cards.forEach(({rerender}) => rerender({}));
    expect(getDeviceTimezone).not.toHaveBeenCalled();
    comeToFront();
    expect(getDeviceTimezone).toHaveBeenCalledTimes(1);
    expect(mockOnVisibilityChange.size).toBe(1);
  });
});
