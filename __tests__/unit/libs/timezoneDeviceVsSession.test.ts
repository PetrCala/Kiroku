/**
 * @jest-environment node
 *
 * Device timezone ≠ session/selected timezone.
 *
 * The rest of the suite runs under `TZ=utc`, which hides a whole class of bugs:
 * code that accidentally reads the *device* timezone instead of the session's
 * own timezone looks correct as long as the device is UTC. These tests assert
 * that resolution and bucketing depend only on the *session* timezone.
 *
 * The Jest process timezone is fixed at launch and cannot be changed reliably
 * mid-process (Node honours `TZ` only at startup, so `Intl` with an explicit
 * zone updates but date-fns `format`/the default zone do not). So instead of
 * mutating `process.env.TZ`, these expectations are written to hold under ANY
 * launch timezone: they are fixed values, so a device leak would change them and
 * fail. The file is verified by launching it under several zones, e.g.:
 *
 *   TZ=America/Los_Angeles jest timezoneDeviceVsSession
 *   TZ=Pacific/Kiritimati   jest timezoneDeviceVsSession   // UTC+14
 *   TZ=Asia/Kolkata         jest timezoneDeviceVsSession   // UTC+5:30
 *
 * CI runs it under the default `TZ=utc`.
 */

import * as DSUtils from '@libs/DrinkingSessionUtils';
import {resolveLocalParts} from '@libs/Statistics/localParts';
import type {DrinkingSessionArray, DrinkingSessionList} from '@src/types/onyx';
import type {DateString} from '@src/types/onyx/OnyxCommon';
import type {SelectedTimezone} from '@src/types/onyx/UserData';

const UTC = 'UTC' as SelectedTimezone;
const TOKYO = 'Asia/Tokyo' as SelectedTimezone; // UTC+9
const LA = 'America/Los_Angeles' as SelectedTimezone; // UTC-8 (Jan)

/** The timezone the Jest process actually launched with. */
const DEVICE_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;

// 10:00 UTC on 2024-01-15 (a Monday).
const INSTANT = Date.UTC(2024, 0, 15, 10, 0);

describe(`device tz = ${DEVICE_TZ} — session tz is the only input that matters`, () => {
  it('resolveLocalParts reads the session tz, not the device', () => {
    // Fixed expectations: were the device tz to leak in, a non-UTC launch would
    // shift these and fail.
    expect(resolveLocalParts(INSTANT, UTC)).toMatchObject({
      localDay: '2024-01-15',
      localHour: 10,
      calendarDow: 1,
      localIsoWeek: '2024-W03',
    });
    expect(resolveLocalParts(INSTANT, TOKYO)).toMatchObject({
      localDay: '2024-01-15',
      localHour: 19, // 10:00 UTC + 9
    });
    expect(resolveLocalParts(INSTANT, LA)).toMatchObject({
      localDay: '2024-01-15',
      localHour: 2, // 10:00 UTC − 8
    });
  });

  it('getSessionDay reads the session tz, not the device', () => {
    const lateEvening = Date.UTC(2024, 0, 15, 23, 30);
    expect(
      DSUtils.getSessionDay({start_time: lateEvening, timezone: UTC}, 0),
    ).toBe('2024-01-15');
    expect(
      DSUtils.getSessionDay({start_time: lateEvening, timezone: TOKYO}, 0),
    ).toBe('2024-01-16');
    expect(
      DSUtils.getSessionDay({start_time: lateEvening, timezone: LA}, 0),
    ).toBe('2024-01-15');
  });

  it('getSingleDayDrinkingSessions buckets by the session tz, not the device', () => {
    // A UTC-tagged session at 10:00 UTC belongs to Jan 15 in its own tz. Under a
    // +14 device a device-based window would push it off Jan 15, so stable
    // membership here proves the device tz never leaks in.
    const sessions: DrinkingSessionList = {
      u: {start_time: INSTANT, timezone: UTC},
    };
    expect(
      DSUtils.getSingleDayDrinkingSessions(
        '2024-01-15' as DateString,
        sessions,
        0,
      ),
    ).toEqual(sessions);
    expect(
      DSUtils.getSingleDayDrinkingSessions(
        '2024-01-16' as DateString,
        sessions,
        0,
      ),
    ).toEqual({});
  });

  it('getSingleMonthDrinkingSessions buckets by the session tz, not the device', () => {
    const sessions: DrinkingSessionArray = [
      {start_time: INSTANT, timezone: UTC},
    ];
    expect(
      DSUtils.getSingleMonthDrinkingSessions('2024-01', sessions, 0),
    ).toHaveLength(1);
    expect(
      DSUtils.getSingleMonthDrinkingSessions('2024-02', sessions, 0),
    ).toHaveLength(0);
  });

  it('getSingleMonthDrinkingSessions cuts the month where each session was logged', () => {
    // The first and the last instant of January there, and one on either side.
    const january: DrinkingSessionArray = [];
    const others: DrinkingSessionArray = [];
    [
      {timezone: 'Pacific/Honolulu' as SelectedTimezone, offset: '-10:00'},
      {timezone: LA, offset: '-08:00'},
      {timezone: UTC, offset: 'Z'},
      {timezone: TOKYO, offset: '+09:00'},
      {timezone: 'Pacific/Kiritimati' as SelectedTimezone, offset: '+14:00'},
    ].forEach(({timezone, offset}) => {
      const first = Date.parse(`2024-01-01T00:00:00${offset}`);
      const next = Date.parse(`2024-02-01T00:00:00${offset}`);
      january.push(
        {start_time: first, timezone},
        {start_time: next - 1, timezone},
      );
      others.push(
        {start_time: first - 1, timezone},
        {start_time: next, timezone},
      );
    });
    expect(
      DSUtils.getSingleMonthDrinkingSessions(
        '2024-01',
        [...others, ...january],
        0,
      ),
    ).toEqual(january);
  });
});
