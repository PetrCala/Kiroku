/* eslint-disable @typescript-eslint/naming-convention -- per-user map keys are dictated by the real envelope shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what the device holds */
import Onyx from 'react-native-onyx';
import type {OnyxUpdate} from 'react-native-onyx';
import {READ_COMMANDS, WRITE_COMMANDS} from '@libs/API/types';
import {
  getAppliedUpdateID,
  getBootSessionsFrom,
  getLoadedFromUpdates,
  getOwnSessionsReadBefore,
  getSnapshotSessionsFrom,
  getStoredUpdateRangeUpdates,
  needsOwnSessionsRead,
  withSessionsBookkeeping,
} from '@libs/SessionWindow';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {SessionsHistoryBaseline} from '@src/types/onyx';
import type Request from '@src/types/onyx/Request';
import type Response from '@src/types/onyx/Response';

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
function recorded(updates: OnyxUpdate[]): number | undefined {
  return (updates.at(0)?.value as Record<string, number> | undefined)?.[UID];
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  jest.useRealTimers();
  await Onyx.clear();
});

describe('SessionWindow floors', () => {
  it('boots from the start of the month SESSIONS_INITIAL_FETCH_MONTHS back', () => {
    expect(CONST.SESSIONS_INITIAL_FETCH_MONTHS).toBe(3);
    expect(getBootSessionsFrom(NOW)).toBe(new Date(2026, 5, 1).getTime());
  });

  it('asks a re-baseline for the deeper of the boot floor and what is loaded', async () => {
    const boot = getBootSessionsFrom(NOW);
    expect(getSnapshotSessionsFrom(undefined, NOW)).toBe(boot);
    await setFloor(boot + 1);
    expect(getSnapshotSessionsFrom(UID, NOW)).toBe(boot);
    await setFloor(boot - 10);
    expect(getSnapshotSessionsFrom(UID, NOW)).toBe(boot - 10);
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

describe('a snapshot over a history the device already holds', () => {
  const DAY = 24 * 60 * 60 * 1000;
  const BUILT_AT = 1_000_000_000;
  const NOW_MS = BUILT_AT + DAY;
  // The snapshot's window starts at 5000. Below it the device holds a whole
  // history (floor 0) unless a test says otherwise.
  const WINDOW_FROM = 5000;
  const OLD = {start_time: 1000, note: 'old'};
  const OLDER_MONTH = {start_time: 4000};
  const RECENT = {start_time: 6000, note: 'recent'};
  const HELD = {old: OLD, olderMonth: OLDER_MONTH, recent: RECENT};
  // The update the history on the device is current as of.
  const BUILT_AT_UPDATE = 7;
  const BASELINE: SessionsHistoryBaseline = {
    userID: UID,
    at: BUILT_AT,
    updateID: BUILT_AT_UPDATE,
  };

  type Sessions = Record<string, Record<string, unknown>>;
  type Ranges = Record<string, number>;
  type Device = {
    sessions?: Sessions;
    floor?: number;
    baseline?: SessionsHistoryBaseline | null;
    ranges?: Ranges | null;
  };

  /** What the device holds when the snapshot arrives. */
  async function seedDevice({
    sessions = HELD,
    floor = 0,
    baseline = BASELINE,
    ranges = null,
  }: Device = {}): Promise<void> {
    await Onyx.multiSet({
      [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {[UID]: sessions},
      [ONYXKEYS.SESSIONS_LOADED_FROM]: {[UID]: floor},
      [ONYXKEYS.SESSIONS_HISTORY_BASELINE]: baseline,
      [ONYXKEYS.SESSIONS_STORED_UPDATE_RANGES]: ranges,
    });
  }

  /** `GET /v1/app/open`'s sessions: the `null` that clears, then the window. */
  function snapshot(sessions: Sessions, lastUpdateID?: number): Response {
    const merge = (value: unknown) =>
      ({
        onyxMethod: Onyx.METHOD.MERGE,
        key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
        value: {[UID]: value},
      }) as OnyxUpdate;
    return {
      jsonCode: 200,
      lastUpdateID,
      onyxData: [merge(null), merge(sessions)],
    };
  }

  function readOnce<T>(key: string): Promise<T | undefined> {
    return new Promise(resolve => {
      // eslint-disable-next-line rulesdir/no-onyx-connect, rulesdir/prefer-onyx-connect-in-libs -- test-only read of the final Onyx state
      const connection = Onyx.connect({
        key: key as typeof ONYXKEYS.SESSIONS_LOADED_FROM,
        callback: (value: unknown) => {
          Onyx.disconnect(connection);
          resolve(value as T | undefined);
        },
      });
    });
  }

  async function readDevice() {
    const [cached, floors, baseline, ranges] = await Promise.all([
      readOnce<Record<string, Sessions>>(ONYXKEYS.CACHED_DRINKING_SESSIONS),
      readOnce<Record<string, number>>(ONYXKEYS.SESSIONS_LOADED_FROM),
      readOnce<SessionsHistoryBaseline>(ONYXKEYS.SESSIONS_HISTORY_BASELINE),
      readOnce<Ranges>(ONYXKEYS.SESSIONS_STORED_UPDATE_RANGES),
    ]);
    return {
      sessions: cached?.[UID],
      floor: floors?.[UID],
      baseline,
      ranges: ranges ?? {},
    };
  }

  /**
   * Apply an app-open answer the way `OnyxUpdates` does, and read back what
   * the device then holds. The server's counter is where the history was
   * built unless a test moves it.
   */
  async function open(
    sessions: Sessions,
    {
      lastUpdateID = BUILT_AT_UPDATE,
      appliedUpdateID = lastUpdateID,
      sessionsFrom = WINDOW_FROM,
      now = NOW_MS,
    }: {
      lastUpdateID?: number;
      appliedUpdateID?: number;
      sessionsFrom?: number;
      now?: number;
    } = {},
  ) {
    const updates = withSessionsBookkeeping(
      request(WRITE_COMMANDS.OPEN_APP, {sessionsFrom}),
      snapshot(sessions, lastUpdateID),
      {
        replacedUserIDs: [UID],
        lastUpdateID,
        previousUpdateID: undefined,
        appliedUpdateID,
      },
      now,
    );
    await Onyx.update(updates);
    return readDevice();
  }

  it('keeps the sessions older than its window when nothing was published since', async () => {
    await seedDevice();

    const device = await open({recent: RECENT});

    expect(device.sessions).toEqual(HELD);
    expect(device.floor).toBe(0);
    // They were not read again, so their age stands.
    expect(device.baseline).toEqual(BASELINE);
  });

  it('still replaces its own window cleanly', async () => {
    await seedDevice();

    // The server's copy has lost the note: a merge alone would keep it.
    const device = await open({recent: {start_time: 6000}});

    expect(device.sessions?.recent).toEqual({start_time: 6000});
    expect(device.sessions?.old).toEqual(OLD);
  });

  it('keeps what the previous window held once the month has moved on', async () => {
    // `olderMonth` came with an earlier snapshot. This one starts later, so it
    // no longer lists it, and nothing else would bring it back.
    await seedDevice();

    const device = await open({recent: RECENT});

    expect(device.sessions?.olderMonth).toEqual(OLDER_MONTH);
  });

  it('keeps a history that is not whole yet, down to its floor', async () => {
    const strayBelowFloor = {start_time: 500};
    await seedDevice({
      sessions: {...HELD, stray: strayBelowFloor},
      floor: 1000,
    });

    const device = await open({recent: RECENT});

    // The floor still says there is more to read below it, and a session
    // under it was never part of the run, so it goes.
    expect(device.floor).toBe(1000);
    expect(device.sessions).toEqual(HELD);
  });

  it('takes a live session older than the window from the snapshot', async () => {
    const live = {start_time: 2000, ongoing: true, note: 'device'};
    await seedDevice({sessions: {...HELD, live}});

    const device = await open({
      recent: RECENT,
      live: {start_time: 2000, ongoing: true},
    });

    expect(device.sessions?.live).toEqual({start_time: 2000, ongoing: true});
    expect(device.sessions?.old).toEqual(OLD);
  });

  describe('after updates the device stored itself', () => {
    it('keeps them when every update up to the server’s counter is stored', async () => {
      // Two of this device's own writes, or two pushes: 8 and 9.
      await seedDevice({ranges: {8: 7, 9: 8}});

      const device = await open({recent: RECENT}, {lastUpdateID: 9});

      expect(device.sessions).toEqual(HELD);
      expect(device.floor).toBe(0);
      // The history is now current as of 9, as old as it was, and the ranges
      // that showed it are spent.
      expect(device.baseline).toEqual({...BASELINE, updateID: 9});
      expect(device.ranges).toEqual({});
    });

    it('takes a replayed stretch of the log as one range', async () => {
      await seedDevice({ranges: {8: 7, 40: 8}});

      const device = await open({recent: RECENT}, {lastUpdateID: 40});

      expect(device.sessions).toEqual(HELD);
      expect(device.baseline).toEqual({...BASELINE, updateID: 40});
    });

    it('takes a range that starts before the history was built', async () => {
      await seedDevice({ranges: {9: 4}});

      const device = await open({recent: RECENT}, {lastUpdateID: 9});

      expect(device.sessions).toEqual(HELD);
    });

    it('leaves the ranges past its own update for the next snapshot', async () => {
      // Update 9 was pushed and stored while this answer was on its way.
      await seedDevice({ranges: {8: 7, 9: 8}});

      const device = await open({recent: RECENT}, {lastUpdateID: 8});

      expect(device.sessions).toEqual(HELD);
      expect(device.baseline).toEqual({...BASELINE, updateID: 8});
      expect(device.ranges).toEqual({9: 8});

      const next = await open({recent: RECENT}, {lastUpdateID: 9});
      expect(next.sessions).toEqual(HELD);
      expect(next.baseline).toEqual({...BASELINE, updateID: 9});
    });

    it('does not go by the id the app keeps of the last update applied', async () => {
      await seedDevice({ranges: {8: 7}});

      // Behind, or left ahead by another account: the ranges decide.
      const behind = await open(
        {recent: RECENT},
        {lastUpdateID: 8, appliedUpdateID: 3},
      );
      expect(behind.sessions).toEqual(HELD);

      const ahead = await open(
        {recent: RECENT},
        {lastUpdateID: 8, appliedUpdateID: 900},
      );
      expect(ahead.sessions).toEqual(HELD);
    });
  });

  describe('replaces the whole map instead', () => {
    /**
     * The whole map replaced: the window alone, its floor, a new baseline at
     * the snapshot's update unless a test passes what it expects (`null` for
     * none), and no ranges left.
     */
    function expectRebuilt(
      device: Awaited<ReturnType<typeof open>>,
      baseline: SessionsHistoryBaseline | null = {
        userID: UID,
        at: NOW_MS,
        updateID: BUILT_AT_UPDATE,
      },
    ) {
      expect(device.sessions).toEqual({recent: RECENT});
      expect(device.floor).toBe(WINDOW_FROM);
      expect(device.baseline ?? null).toEqual(baseline);
      expect(device.ranges).toEqual({});
    }
    const rebuiltAt = (updateID: number) => ({
      userID: UID,
      at: NOW_MS,
      updateID,
    });

    it('when the server has published an update the device holds no data of', async () => {
      // A session deleted or edited on another device moves the counter.
      await seedDevice();

      expectRebuilt(
        await open({recent: RECENT}, {lastUpdateID: 8}),
        rebuiltAt(8),
      );
    });

    it('when the app counts an update as applied but never stored its data', async () => {
      // The app was killed after it took note of update 8 and before the data
      // of 8, still waiting in memory, was stored. The id says 8. No range.
      await seedDevice();

      expectRebuilt(
        await open({recent: RECENT}, {lastUpdateID: 8, appliedUpdateID: 8}),
        rebuiltAt(8),
      );
    });

    it('when one update in between was never stored', async () => {
      await seedDevice({ranges: {8: 7, 10: 9}});

      expectRebuilt(
        await open({recent: RECENT}, {lastUpdateID: 10}),
        rebuiltAt(10),
      );
    });

    it('when the stored updates stop short of the server’s counter', async () => {
      await seedDevice({ranges: {8: 7}});

      expectRebuilt(
        await open({recent: RECENT}, {lastUpdateID: 9}),
        rebuiltAt(9),
      );
    });

    it('when the server’s counter is behind the history on the device', async () => {
      await seedDevice();

      expectRebuilt(
        await open({recent: RECENT}, {lastUpdateID: 5}),
        rebuiltAt(5),
      );
    });

    it.each([
      ['starts where it ends', {8: 8}],
      ['starts after it ends', {8: 9}],
      ['is not a number', {8: 'x'} as unknown as Ranges],
    ])('when a stored range %s', async (_name, ranges) => {
      await seedDevice({ranges});

      expectRebuilt(
        await open({recent: RECENT}, {lastUpdateID: 8}),
        rebuiltAt(8),
      );
    });

    it('when the answer carries no update id, and sets no baseline', async () => {
      await seedDevice({ranges: {8: 7}});
      const updates = withSessionsBookkeeping(
        request(WRITE_COMMANDS.OPEN_APP, {sessionsFrom: WINDOW_FROM}),
        snapshot({recent: RECENT}),
        {
          replacedUserIDs: [UID],
          lastUpdateID: undefined,
          previousUpdateID: undefined,
          appliedUpdateID: 0,
        },
        NOW_MS,
      );
      await Onyx.update(updates);

      expectRebuilt(await readDevice(), null);
    });

    it('when this build has not rebuilt the history yet (an upgrade, a reinstall)', async () => {
      // The floor of 0 is what the build before this one left behind.
      await seedDevice({baseline: null});

      expectRebuilt(await open({recent: RECENT}));
    });

    it('when the history on the device was rebuilt for someone else', async () => {
      // Their ranges would line up with this user's counter. They go too.
      await seedDevice({
        baseline: {userID: 'someone-else', at: BUILT_AT, updateID: 7},
        ranges: {8: 7},
      });

      expectRebuilt(
        await open({recent: RECENT}, {lastUpdateID: 8}),
        rebuiltAt(8),
      );
    });

    it('when the baseline does not say which update it is current as of', async () => {
      await seedDevice({
        baseline: {userID: UID, at: BUILT_AT} as SessionsHistoryBaseline,
      });

      expectRebuilt(await open({recent: RECENT}));
    });

    it('when the history is older than SESSIONS_HISTORY_MAX_AGE_DAYS', async () => {
      expect(CONST.SESSIONS_HISTORY_MAX_AGE_DAYS).toBe(30);
      await seedDevice();
      const tooLate = BUILT_AT + 30 * DAY;

      const device = await open({recent: RECENT}, {now: tooLate});

      expectRebuilt(device, {...BASELINE, at: tooLate});
    });

    it('but not a day before that', async () => {
      await seedDevice();

      const device = await open({recent: RECENT}, {now: BUILT_AT + 29 * DAY});

      expect(device.sessions).toEqual(HELD);
    });

    it('when the clock is behind the time the history was rebuilt', async () => {
      await seedDevice();
      const earlier = BUILT_AT - DAY;

      expectRebuilt(await open({recent: RECENT}, {now: earlier}), {
        ...BASELINE,
        at: earlier,
      });
    });

    it('when the device holds a recent session the server does not', async () => {
      await seedDevice({sessions: {...HELD, ghost: {start_time: 7000}}});

      expectRebuilt(await open({recent: RECENT}));
    });

    it('when the server holds a recent session the device does not', async () => {
      await seedDevice({sessions: {old: OLD}});

      expectRebuilt(await open({recent: RECENT}));
    });

    it('when the device holds a live session the snapshot does not carry', async () => {
      // Every snapshot carries the sessions still flagged ongoing, so one that
      // is missing has ended or gone on the server.
      await seedDevice({
        sessions: {...HELD, live: {start_time: 2000, ongoing: true}},
      });

      expectRebuilt(await open({recent: RECENT}));
    });

    it('when the device holds a session it cannot place', async () => {
      await seedDevice({sessions: {...HELD, partial: {note: 'no start'}}});

      expectRebuilt(await open({recent: RECENT}));
    });

    it('when the device holds nothing older than the window', async () => {
      await seedDevice({sessions: {recent: RECENT}, floor: WINDOW_FROM});

      expectRebuilt(await open({recent: RECENT}));
    });

    it('when the device has no map for the user', async () => {
      await Onyx.multiSet({
        [ONYXKEYS.SESSIONS_LOADED_FROM]: {[UID]: 0},
        [ONYXKEYS.SESSIONS_HISTORY_BASELINE]: BASELINE,
      });

      expectRebuilt(await open({recent: RECENT}));
    });

    it('when the snapshot carries the whole history', async () => {
      // A reconnect the server answered in full, with the whole history on
      // the device: it asks for all of it (no floor).
      await seedDevice({ranges: {8: 7}});
      const updates = withSessionsBookkeeping(
        request(WRITE_COMMANDS.RECONNECT_APP, {updateIDFrom: 8}),
        snapshot({old: OLD, recent: RECENT}, 900),
        {
          replacedUserIDs: [UID],
          lastUpdateID: 900,
          // What `OnyxUpdates` reads off a reconnect that asked for the log.
          // A snapshot is not a replay of it, so no range is recorded.
          previousUpdateID: 8,
          appliedUpdateID: 8,
        },
        NOW_MS,
      );
      await Onyx.update(updates);

      const device = await readDevice();
      // `olderMonth` is not in the server's history any more: no ghost.
      expect(device.sessions).toEqual({old: OLD, recent: RECENT});
      expect(device.floor).toBe(0);
      expect(device.baseline).toEqual(rebuiltAt(900));
      expect(device.ranges).toEqual({});
    });
  });

  describe('a read of the own sessions', () => {
    const ownRead = (data: Record<string, unknown>) =>
      request(READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS, {
        userID: UID,
        from: 0,
        before: WINDOW_FROM,
        ...data,
      });
    const bookkeeping = (read: Request, answer: Response) =>
      withSessionsBookkeeping(
        read,
        answer,
        {
          replacedUserIDs: [],
          lastUpdateID: undefined,
          previousUpdateID: undefined,
          appliedUpdateID: 7,
        },
        NOW_MS,
      );
    const baselineUpdates = (updates: OnyxUpdate[]) =>
      updates.filter(
        update => update.key === ONYXKEYS.SESSIONS_HISTORY_BASELINE,
      );

    beforeEach(async () => {
      await seedDevice({sessions: {recent: RECENT}, floor: WINDOW_FROM});
    });

    it('is stamped with the last update the device applied', async () => {
      expect(getAppliedUpdateID()).toBe(0);
      await Onyx.set(ONYXKEYS.ONYX_UPDATES_LAST_UPDATE_ID_APPLIED_TO_CLIENT, 7);
      expect(getAppliedUpdateID()).toBe(7);
    });

    it('leaves the baseline when no update was applied while it was in flight', () => {
      const updates = bookkeeping(
        ownRead({updateIDAtRead: 7}),
        response({old: OLD}),
      );

      expect(baselineUpdates(updates)).toEqual([]);
      // And the floor still deepens, in the same batch as the sessions.
      expect(updates).toContainEqual(
        expect.objectContaining({
          key: ONYXKEYS.SESSIONS_LOADED_FROM,
          value: {[UID]: 0},
        }),
      );
    });

    it('withdraws the baseline when an update overtook it', () => {
      // The answer may carry a session as it was before that update, a
      // deleted one included, and nothing would take it off the device again.
      const updates = bookkeeping(
        ownRead({updateIDAtRead: 6}),
        response({old: OLD}),
      );

      expect(baselineUpdates(updates)).toEqual([
        expect.objectContaining({onyxMethod: Onyx.METHOD.SET, value: null}),
      ]);
    });

    it('withdraws the baseline for a read that carries no stamp', () => {
      expect(
        baselineUpdates(bookkeeping(ownRead({}), response({old: OLD}))),
      ).toHaveLength(1);
    });

    it('holds a feed page to the same rule', () => {
      const page = (updateIDAtRead: number) =>
        request(READ_COMMANDS.OPEN_SESSIONS_PAGE, {
          userID: UID,
          before: WINDOW_FROM,
          updateIDAtRead,
        });

      expect(
        baselineUpdates(bookkeeping(page(7), response({old: OLD}, null))),
      ).toEqual([]);
      expect(
        baselineUpdates(bookkeeping(page(6), response({old: OLD}, null))),
      ).toHaveLength(1);
    });

    it('ignores a friend’s read and an answer without sessions', () => {
      const friendRead = request(READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS, {
        userID: 'friend',
        from: 0,
      });
      const friendAnswer: Response = {
        jsonCode: 200,
        onyxData: [
          {
            onyxMethod: Onyx.METHOD.MERGE,
            key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
            value: {friend: {theirs: OLD}},
          },
        ],
      };

      expect(baselineUpdates(bookkeeping(friendRead, friendAnswer))).toEqual(
        [],
      );
      expect(baselineUpdates(bookkeeping(ownRead({}), response(null)))).toEqual(
        [],
      );
    });

    it('records no range of updates: a read is not one', () => {
      const updates = bookkeeping(
        ownRead({updateIDAtRead: 7}),
        response({old: OLD}),
      );

      expect(
        updates.filter(
          update => update.key === ONYXKEYS.SESSIONS_STORED_UPDATE_RANGES,
        ),
      ).toEqual([]);
    });
  });
});

describe('the record of the updates a batch of data covers', () => {
  const range = (after: number, last: number): OnyxUpdate => ({
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.SESSIONS_STORED_UPDATE_RANGES,
    value: {[String(last)]: after},
  });

  it('is one range from the update before the first to the last', () => {
    expect(getStoredUpdateRangeUpdates(7, 8)).toEqual([range(7, 8)]);
    expect(getStoredUpdateRangeUpdates(0, 1)).toEqual([range(0, 1)]);
    expect(getStoredUpdateRangeUpdates(8, 40)).toEqual([range(8, 40)]);
  });

  it.each([
    ['no start', undefined, 8],
    ['no end', 7, undefined],
    ['an end at its start', 8, 8],
    ['an end before its start', 9, 8],
    ['a negative start', -1, 8],
    ['a start that is not whole', 7.5, 8],
    ['an end that is not a number', 7, Number.NaN],
  ])('is nothing for %s', (_name, after, last) => {
    expect(getStoredUpdateRangeUpdates(after, last)).toEqual([]);
  });

  it('comes after the data of the write it stands for, in the same batch', () => {
    const data: OnyxUpdate = {
      onyxMethod: Onyx.METHOD.MERGE,
      key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
      value: {[UID]: {session: {start_time: 1000}}},
    };

    const updates = withSessionsBookkeeping(
      request('UpdateDrinkingSession', {}),
      {jsonCode: 200, lastUpdateID: 8, previousUpdateID: 7, onyxData: [data]},
      {
        replacedUserIDs: [],
        lastUpdateID: 8,
        previousUpdateID: 7,
        appliedUpdateID: 7,
      },
    );

    expect(updates).toEqual([data, range(7, 8)]);
  });

  it('is recorded for an update that carries no data at all', () => {
    const updates = withSessionsBookkeeping(
      request('UpdateDrinkingSession', {}),
      {jsonCode: 200, lastUpdateID: 8, previousUpdateID: 7},
      {
        replacedUserIDs: [],
        lastUpdateID: 8,
        previousUpdateID: 7,
        appliedUpdateID: 7,
      },
    );

    expect(updates).toEqual([range(7, 8)]);
  });

  it('is left out when the data is not applied as an update', () => {
    const updates = withSessionsBookkeeping(
      request('UpdateDrinkingSession', {}),
      {jsonCode: 200, lastUpdateID: 8, onyxData: []},
      {
        replacedUserIDs: [],
        lastUpdateID: 8,
        previousUpdateID: undefined,
        appliedUpdateID: 8,
      },
    );

    expect(updates).toEqual([]);
  });
});
