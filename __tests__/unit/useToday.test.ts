/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly, the way the server's updates do */

/**
 * Today on a phone that moves. `Date` stays on the test machine's timezone all
 * along, as it can on a phone, and `Intl` says where the phone is.
 */
import {act, cleanup, renderHook} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import useToday from '@hooks/useToday';
import {timestampToDateString} from '@libs/DataHandling';
import * as TimezoneUtils from '@libs/TimezoneUtils';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Preferences} from '@src/types/onyx';
import type {DayStartHour} from '@src/types/onyx/Preferences';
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

describe('useToday for somebody whose day starts at another hour', () => {
  const HOUR = 60 * 60 * 1000;

  const isOn = (value: boolean) => ({feature_flags: {DAY_BOUNDARY: value}});
  const startsAt = (hour: DayStartHour) =>
    ({day_start_hour: hour}) as Preferences;

  /** Moves the clock, and lets Onyx answer and every timer due by then run. */
  const pass = (ms: number) =>
    act(async () => {
      await jest.advanceTimersByTimeAsync(ms);
    });

  async function showWith(hour: DayStartHour, now: string, isFlagOn = true) {
    deviceTimezone = 'Europe/Prague';
    await Onyx.multiSet({
      [ONYXKEYS.CONFIG]: isOn(isFlagOn),
      [ONYXKEYS.PREFERENCES]: startsAt(hour),
    });
    jest.useFakeTimers({
      now: new Date(now),
      // What an async `act` waits on.
      doNotFake: [
        'nextTick',
        'queueMicrotask',
        'setImmediate',
        'clearImmediate',
      ],
    });
    const onRender = jest.fn();
    const {result} = renderHook(() => {
      onRender();
      return useToday();
    });
    return {today: () => timestampToDateString(result.current), onRender};
  }

  beforeAll(() => {
    Onyx.init({keys: ONYXKEYS});
  });

  afterEach(async () => {
    cleanup();
    jest.useRealTimers();
    await Onyx.clear();
  });

  it('moves on at that hour and not at midnight', async () => {
    // 23:30 on Friday 25 December
    const {today, onRender} = await showWith(6, '2026-12-25T22:30:00Z');
    expect(today()).toBe('2026-12-25');
    onRender.mockClear();
    await pass(6.5 * HOUR - 1000);
    expect(today()).toBe('2026-12-25');
    expect(onRender).not.toHaveBeenCalled();
    await pass(1000);
    expect(today()).toBe('2026-12-26');
    await pass(24 * HOUR - 1);
    expect(today()).toBe('2026-12-26');
    await pass(1);
    expect(today()).toBe('2026-12-27');
  });

  it.each([
    // The Sundays on which that hour comes 23 and 25 hours after Saturday's
    {night: 'forward', now: '2026-03-28T05:00:00Z', hours: 23},
    {night: 'back', now: '2026-10-24T04:00:00Z', hours: 25},
  ])(
    'moves on with the clock on the night it goes $night',
    async ({now, hours}) => {
      const {today} = await showWith(6, now);
      const saturday = today();
      expect(saturday).toBe(now.slice(0, 10));
      await pass(hours * HOUR - 1000);
      expect(today()).toBe(saturday);
      await pass(1000);
      expect(today()).not.toBe(saturday);
    },
  );

  it('follows another choice at once', async () => {
    // 05:00 on Saturday
    const {today} = await showWith(6, '2026-12-26T04:00:00Z');
    expect(today()).toBe('2026-12-25');
    Onyx.merge(ONYXKEYS.PREFERENCES, startsAt(4));
    await pass(1);
    expect(today()).toBe('2026-12-26');
    Onyx.merge(ONYXKEYS.PREFERENCES, startsAt(12));
    await pass(1);
    expect(today()).toBe('2026-12-25');
    // And waits for the new hour from then on.
    await pass(7 * HOUR);
    expect(today()).toBe('2026-12-26');
  });

  it('is on midnight while the feature is off, and follows its switch', async () => {
    const {today} = await showWith(6, '2026-12-26T00:30:00Z', false);
    expect(today()).toBe('2026-12-26');
    Onyx.merge(ONYXKEYS.CONFIG, isOn(true));
    await pass(1);
    expect(today()).toBe('2026-12-25');
    Onyx.merge(ONYXKEYS.CONFIG, isOn(false));
    await pass(1);
    expect(today()).toBe('2026-12-26');
  });

  it("doesn't draw again for another preference", async () => {
    const {onRender} = await showWith(6, '2026-12-25T10:00:00Z');
    onRender.mockClear();
    Onyx.merge(ONYXKEYS.PREFERENCES, {first_day_of_week: 'Sunday'});
    await pass(1);
    expect(onRender).not.toHaveBeenCalled();
  });
});
