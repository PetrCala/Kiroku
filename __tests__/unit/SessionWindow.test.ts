/* eslint-disable @typescript-eslint/naming-convention -- per-user map keys are dictated by the real envelope shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what the device holds */
import Onyx from 'react-native-onyx';
import type {OnyxUpdate} from 'react-native-onyx';
import {READ_COMMANDS, WRITE_COMMANDS} from '@libs/API/types';
import {
  getBootSessionsFrom,
  getLoadedFrom,
  getLoadedFromUpdates,
  getOwnSessionsReadBefore,
  getSnapshotSessionsFrom,
  getWindowFrom,
  needsOwnSessionsRead,
} from '@libs/SessionWindow';
import * as TimezoneUtils from '@libs/TimezoneUtils';
import {getStartOfDay} from '@libs/ZonedTime';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Preferences} from '@src/types/onyx';
import type {DateString} from '@src/types/onyx/OnyxCommon';
import type Request from '@src/types/onyx/Request';
import type Response from '@src/types/onyx/Response';
import type {SelectedTimezone} from '@src/types/onyx/UserData';

// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

const UID = 'u1';
// A mid-month "now", so the floor visibly snaps to a month start.
const NOW = new Date(2026, 8, 23, 15, 30);

async function setFloor(floor: number): Promise<void> {
  await Onyx.set(ONYXKEYS.SESSIONS_LOADED_FROM, {[UID]: floor});
}

function request(command: string, data: Record<string, unknown>): Request {
  return {command, data};
}

function response(sessions: unknown, nextCursor?: number | null): Response {
  return {
    jsonCode: 200,
    onyxData: [
      {
        onyxMethod: Onyx.METHOD.MERGE,
        key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
        value: {[UID]: sessions},
      } as OnyxUpdate,
    ],
    sessionsPage: nextCursor === undefined ? undefined : {nextCursor, count: 1},
  };
}

/** The floor the updates would record, or `undefined` for none. */
function recorded(updates: OnyxUpdate[]): number | null | undefined {
  return (updates.at(0)?.value as Record<string, number | null> | undefined)?.[
    UID
  ];
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  jest.useRealTimers();
  await Onyx.clear();
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('SessionWindow floors', () => {
  it('boots from two days before the month SESSIONS_INITIAL_FETCH_MONTHS back', () => {
    expect(CONST.SESSIONS_INITIAL_FETCH_MONTHS).toBe(3);
    expect(new Date(getBootSessionsFrom(NOW)).toISOString()).toBe(
      '2026-05-30T00:00:00.000Z',
    );
  });

  it("is still in the month before until the user's day starts on the 1st", async () => {
    jest
      .spyOn(TimezoneUtils, 'getDeviceTimezone')
      .mockReturnValue('Europe/Prague');
    await Onyx.multiSet({
      [ONYXKEYS.CONFIG]: {feature_flags: {DAY_BOUNDARY: true}},
      [ONYXKEYS.PREFERENCES]: {day_start_hour: 6} as Preferences,
    });
    const from = (now: string) =>
      new Date(getWindowFrom(1, new Date(now))).toISOString().slice(0, 10);
    // 05:59 and 06:00 on 1 November
    expect(from('2026-11-01T04:59:00Z')).toBe('2026-08-30');
    expect(from('2026-11-01T05:00:00Z')).toBe('2026-09-29');

    await Onyx.merge(ONYXKEYS.CONFIG, {feature_flags: {DAY_BOUNDARY: false}});
    expect(from('2026-11-01T04:59:00Z')).toBe('2026-09-29');
  });

  // `SessionHistory` keeps the older sessions only under the same window.
  it.each<SelectedTimezone>([
    'Pacific/Pago_Pago',
    'Europe/Prague',
    'Pacific/Kiritimati',
  ])('has the same window when the phone is in %s', timezone => {
    jest.spyOn(TimezoneUtils, 'getDeviceTimezone').mockReturnValue(timezone);
    const now = new Date('2026-09-23T10:30:00Z');
    expect(new Date(getWindowFrom(12, now)).toISOString()).toBe(
      '2025-08-30T00:00:00.000Z',
    );
  });

  // `Date` has the 1st on every machine these tests run on, west of Auckland.
  it('goes by the month it is where the phone is', () => {
    jest
      .spyOn(TimezoneUtils, 'getDeviceTimezone')
      .mockReturnValue('Pacific/Pago_Pago');
    const now = new Date('2026-10-01T10:30:00Z');
    expect(new Date(getWindowFrom(3, now)).toISOString()).toBe(
      '2026-05-30T00:00:00.000Z',
    );
  });

  // The 1st begins there while it's still the day before nearly everywhere else.
  it('boots with the whole first day of that month, however far east it was', () => {
    const now = new Date('2026-09-23T10:30:00Z');
    const start = getStartOfDay(
      '2026-06-01' as DateString,
      'Pacific/Kiritimati',
    );
    expect(new Date(start).toISOString()).toBe('2026-05-31T10:00:00.000Z');
    expect(getBootSessionsFrom(now)).toBeLessThanOrEqual(start);
  });

  it('asks a re-baseline for the deeper of the boot floor and what is loaded', async () => {
    const boot = getBootSessionsFrom(NOW);
    expect(getSnapshotSessionsFrom(undefined, NOW)).toBe(boot);
    await setFloor(boot + 1);
    expect(getSnapshotSessionsFrom(UID, NOW)).toBe(boot);
    await setFloor(boot - 10);
    expect(getSnapshotSessionsFrom(UID, NOW)).toBe(boot - 10);
  });

  it('says how far back a user’s map reaches, and nothing when that is not known', async () => {
    expect(getLoadedFrom(UID)).toBeUndefined();
    await setFloor(1000);
    expect(getLoadedFrom(UID)).toBe(1000);
  });

  it('needs a read only for months older than the boot window and the map', () => {
    const boot = getBootSessionsFrom(NOW);
    expect(needsOwnSessionsRead(boot, undefined, NOW)).toBe(false);
    expect(needsOwnSessionsRead(boot - 10, undefined, NOW)).toBe(true);
    expect(needsOwnSessionsRead(boot - 10, boot, NOW)).toBe(true);
    expect(needsOwnSessionsRead(boot - 10, boot - 10, NOW)).toBe(false);
  });
});

describe('getLoadedFromUpdates', () => {
  const windowRead = (from: number) =>
    request(READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS, {userID: UID, from});
  const pageRead = (before?: number) =>
    request(READ_COMMANDS.OPEN_SESSIONS_PAGE, {userID: UID, before});

  it('sets the floor of a snapshot to the one it was asked for', async () => {
    await setFloor(1000);
    const open = request(WRITE_COMMANDS.OPEN_APP, {sessionsFrom: 3000});
    expect(recorded(getLoadedFromUpdates(open, response({}), [UID]))).toBe(
      3000,
    );
    // No floor asked: the whole history came.
    const whole = request(WRITE_COMMANDS.OPEN_APP, {});
    expect(recorded(getLoadedFromUpdates(whole, response({}), [UID]))).toBe(0);
  });

  it('only ever deepens on a month window', async () => {
    await setFloor(3000);
    expect(
      recorded(getLoadedFromUpdates(windowRead(5000), response({}), [])),
    ).toBe(3000);
    expect(
      recorded(getLoadedFromUpdates(windowRead(1000), response({}), [])),
    ).toBe(1000);
  });

  it('records nothing for an eviction', () => {
    expect(getLoadedFromUpdates(windowRead(1000), response(null), [])).toEqual(
      [],
    );
  });

  it('drops the floor along with the sessions of a friend who may not be read', async () => {
    await setFloor(3000);
    expect(
      recorded(getLoadedFromUpdates(windowRead(1000), response(null), [])),
    ).toBeNull();
  });

  it('follows a page to its cursor, and to 0 at the end of the history', async () => {
    await setFloor(3000);
    expect(
      recorded(getLoadedFromUpdates(pageRead(4000), response({}, 2000), [])),
    ).toBe(2000);
    expect(
      recorded(getLoadedFromUpdates(pageRead(4000), response({}, null), [])),
    ).toBe(0);
  });

  it('deepens on a bounded window that reaches up to where the map ends', async () => {
    await setFloor(3000);
    const bounded = request(READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS, {
      userID: UID,
      from: 0,
      before: 3000,
    });
    expect(recorded(getLoadedFromUpdates(bounded, response({}), []))).toBe(0);
  });

  it('ignores a bounded window that stops below where the map ends', async () => {
    // App open replaced the map with a shallower one while the read was out.
    await setFloor(5000);
    const bounded = request(READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS, {
      userID: UID,
      from: 0,
      before: 3000,
    });
    expect(getLoadedFromUpdates(bounded, response({}), [])).toEqual([]);
  });

  it('bounds an own read by the floor, or by the boot floor before app open', async () => {
    expect(getOwnSessionsReadBefore(UID, NOW)).toBe(getBootSessionsFrom(NOW));
    await setFloor(1000);
    expect(getOwnSessionsReadBefore(UID, NOW)).toBe(1000);
  });

  it('ignores a page that starts below where the map ends', async () => {
    await setFloor(3000);
    expect(
      getLoadedFromUpdates(pageRead(2000), response({}, 1000), []),
    ).toEqual([]);
  });
});
