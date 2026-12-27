/**
 * Where a session entered afterwards for a day starts (`docs/timezones.md`,
 * "A day entry"): the picked day always holds, and nothing is in the future.
 */
import DateUtils from '@libs/DateUtils';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import {getDeviceTimezone} from '@libs/TimezoneUtils';
import type * as TimezoneUtilsModule from '@libs/TimezoneUtils';
import type {DateString} from '@src/types/onyx/OnyxCommon';
import type {SelectedTimezone} from '@src/types/onyx/UserData';

jest.mock('@libs/TimezoneUtils', () => ({
  ...jest.requireActual<typeof TimezoneUtilsModule>('@libs/TimezoneUtils'),
  getDeviceTimezone: jest.fn(),
}));

function setTimezones(account: SelectedTimezone, device: SelectedTimezone) {
  jest.spyOn(DateUtils, 'getCurrentTimezone').mockReturnValue(account);
  jest.mocked(getDeviceTimezone).mockReturnValue(device);
}

beforeEach(() => {
  // 20:00 on the 15th in Prague, 14:00 in New York, 04:00 on the 16th in Tokyo
  jest.useFakeTimers({now: Date.UTC(2026, 11, 15, 19, 0)});
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('getDayEntryStart', () => {
  it('is the first instant of the day where the account is', () => {
    setTimezones('Europe/Prague', 'Europe/Prague');
    expect(DSUtils.getDayEntryStart('2026-12-15' as DateString)).toEqual({
      startTime: Date.parse('2026-12-15T00:00:00+01:00'),
      timezone: 'Europe/Prague',
    });
  });

  it("is where the account is, also when that's ahead of the device", () => {
    setTimezones('Asia/Tokyo', 'Europe/Prague');
    expect(DSUtils.getDayEntryStart('2026-12-15' as DateString)).toEqual({
      startTime: Date.parse('2026-12-15T00:00:00+09:00'),
      timezone: 'Asia/Tokyo',
    });
  });

  it("is where the device is, when the day hasn't begun where the account is", () => {
    setTimezones('America/New_York', 'Asia/Tokyo');
    // Today for the device, tomorrow for the account
    expect(DSUtils.getDayEntryStart('2026-12-16' as DateString)).toEqual({
      startTime: Date.parse('2026-12-16T00:00:00+09:00'),
      timezone: 'Asia/Tokyo',
    });
    expect(DSUtils.getDayEntryStart('2026-12-15' as DateString)).toEqual({
      startTime: Date.parse('2026-12-15T00:00:00-05:00'),
      timezone: 'America/New_York',
    });
  });

  it('is 01:00 where the clocks skip midnight', () => {
    setTimezones('America/Santiago', 'America/Santiago');
    expect(DSUtils.getDayEntryStart('2026-09-06' as DateString).startTime).toBe(
      Date.parse('2026-09-06T01:00:00-03:00'),
    );
  });

  it('belongs to the picked day in every case', () => {
    const zones = [
      'Pacific/Honolulu',
      'America/New_York',
      'Europe/Prague',
      'Asia/Kathmandu',
      'Pacific/Auckland',
    ] as SelectedTimezone[];
    zones.forEach(account =>
      zones.forEach(device => {
        setTimezones(account, device);
        const {startTime, timezone} = DSUtils.getDayEntryStart(
          '2026-12-15' as DateString,
        );
        expect(
          DSUtils.getSessionDay({start_time: startTime, timezone}, 0),
        ).toBe('2026-12-15');
        expect(startTime).toBeLessThanOrEqual(Date.now());
      }),
    );
  });
});
