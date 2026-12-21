/* eslint-disable @typescript-eslint/naming-convention -- per-user map keys are dictated by the real envelope shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what the device holds */
import Onyx from 'react-native-onyx';
import type {OnyxUpdate} from 'react-native-onyx';
import {
  READ_COMMANDS,
  SIDE_EFFECT_REQUEST_COMMANDS,
  WRITE_COMMANDS,
} from '@libs/API/types';
import {
  getAppliedUpdateCount,
  getConfirmedFloors,
  getPushBookkeeping,
  getResponseBookkeeping,
  getRollbackMarkUpdates,
  getStoredUpdateRangeUpdates,
  noteAppliedUpdate,
  touchesSessions,
} from '@libs/SessionHistory';
import type {SessionsBookkeeping} from '@libs/SessionHistory';
import {getBootSessionsFrom} from '@libs/SessionWindow';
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
// A mid-month "now", so the window visibly starts at a month start.
const NOW = new Date(2026, 8, 23, 15, 30);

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

/**
 * Store the three parts one after the other, the way `OnyxUpdates` does: what
 * is withdrawn, then the data, then what the stored data proves.
 */
async function applyInOrder({
  before,
  data,
  after,
}: SessionsBookkeeping): Promise<void> {
  if (before.length > 0) {
    await Onyx.update(before);
  }
  await Onyx.update(data());
  const proven = after();
  if (proven.length > 0) {
    await Onyx.update(proven);
  }
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  jest.useRealTimers();
  await Onyx.clear();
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
    rebuild: 'built',
    userID: UID,
    at: BUILT_AT,
    updateID: BUILT_AT_UPDATE,
    windowFrom: WINDOW_FROM,
    floor: 0,
  };
  // What a rebuild leaves when it does not vouch for the history.
  const NOT_VOUCHED = {rebuild: expect.any(String) as string};

  type Sessions = Record<string, Record<string, unknown>>;
  type Ranges = Record<string, number>;
  type Device = {
    sessions?: Sessions;
    floor?: number;
    baseline?: SessionsHistoryBaseline | null;
    ranges?: Ranges | null;
  };

  /**
   * What the device holds when the snapshot arrives. The baseline vouches
   * down to the map's floor unless a test says otherwise.
   */
  async function seedDevice({
    sessions = HELD,
    floor = 0,
    baseline = {...BASELINE, floor},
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
      /** The id the app keeps of the last update it applied */
      appliedUpdateID?: number;
      sessionsFrom?: number;
      now?: number;
    } = {},
  ) {
    await Onyx.set(
      ONYXKEYS.ONYX_UPDATES_LAST_UPDATE_ID_APPLIED_TO_CLIENT,
      appliedUpdateID,
    );
    await applyInOrder(
      getResponseBookkeeping(
        request(WRITE_COMMANDS.OPEN_APP, {sessionsFrom}),
        snapshot(sessions, lastUpdateID),
        {
          replacedUserIDs: [UID],
          lastUpdateID,
          previousUpdateID: undefined,
          isLogReplay: false,
          appliedUpdateCount: 0,
          isAheadOfQueue: false,
        },
        now,
      ),
    );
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
    expect(device.baseline).toEqual({...BASELINE, floor: 1000});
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

    it('takes a range that covers more than one update', async () => {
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
     * the snapshot's update and floor unless a test passes what it expects,
     * and no ranges left.
     */
    const rebuiltAt = (updateID: number): SessionsHistoryBaseline => ({
      rebuild: expect.any(String) as string,
      userID: UID,
      at: NOW_MS,
      updateID,
      windowFrom: WINDOW_FROM,
      floor: WINDOW_FROM,
    });
    function expectRebuilt(
      device: Awaited<ReturnType<typeof open>>,
      baseline: SessionsHistoryBaseline = rebuiltAt(BUILT_AT_UPDATE),
    ) {
      expect(device.sessions).toEqual({recent: RECENT});
      expect(device.floor).toBe(WINDOW_FROM);
      expect(device.baseline).toEqual(baseline);
      expect(device.ranges).toEqual({});
    }

    it('when the device holds an update newer than the snapshot', async () => {
      // Update 9 was pushed and stored while this answer was on its way. The
      // snapshot puts the state of 8 over it, so the range of 9 goes too, and
      // the next launch finds an update it holds no data of.
      await seedDevice({ranges: {8: 7, 9: 8}});

      expectRebuilt(
        await open({recent: RECENT}, {lastUpdateID: 8}),
        rebuiltAt(8),
      );
      expectRebuilt(
        await open({recent: RECENT}, {lastUpdateID: 9}),
        rebuiltAt(9),
      );
    });

    it('when the window has moved since the history was rebuilt', async () => {
      // The month has turned. `olderMonth` was inside the window of every
      // snapshot until now, so its copy is an app-open answer's, and those
      // can miss a write they counted. Below the window nothing would ever
      // replace it, so it is read again with the rest.
      await seedDevice({baseline: {...BASELINE, windowFrom: 3500}});

      expectRebuilt(await open({recent: RECENT}));
    });

    it('when the baseline does not say which window it was rebuilt with', async () => {
      const {windowFrom, ...withoutWindow} = BASELINE;
      await seedDevice({baseline: withoutWindow});

      expectRebuilt(await open({recent: RECENT}));
    });

    it('when the app was killed in the middle of a rebuild', async () => {
      // The baseline was emptied, and the sessions may or may not have been
      // replaced. Nothing vouches for what is there.
      await seedDevice({baseline: {rebuild: 'killed'}});

      expectRebuilt(await open({recent: RECENT}));
    });

    it('when the floor was stored and the app was killed before the sessions were', async () => {
      // A read lowers the floor in the batch of its sessions, and storage may
      // write the floor first. The baseline's floor is only lowered after.
      await seedDevice({
        sessions: {olderMonth: OLDER_MONTH, recent: RECENT},
        floor: 0,
        baseline: {...BASELINE, floor: 3000},
      });

      expectRebuilt(await open({recent: RECENT}));
    });

    it('when the history is marked as one that may not match the server', async () => {
      await seedDevice({baseline: {...BASELINE, suspect: true}});

      expectRebuilt(await open({recent: RECENT}));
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
      await applyInOrder(
        getResponseBookkeeping(
          request(WRITE_COMMANDS.OPEN_APP, {sessionsFrom: WINDOW_FROM}),
          snapshot({recent: RECENT}),
          {
            replacedUserIDs: [UID],
            lastUpdateID: undefined,
            previousUpdateID: undefined,
            isLogReplay: false,
            appliedUpdateCount: 0,
            isAheadOfQueue: false,
          },
          NOW_MS,
        ),
      );

      expectRebuilt(await readDevice(), NOT_VOUCHED);
    });

    it('when this build has not rebuilt the history yet (an upgrade, a reinstall)', async () => {
      // The floor of 0 is what the build before this one left behind.
      await seedDevice({baseline: null});

      expectRebuilt(await open({recent: RECENT}));
    });

    it('when the history on the device was rebuilt for someone else', async () => {
      // Their ranges would line up with this user's counter. They go too.
      await seedDevice({
        baseline: {...BASELINE, userID: 'someone-else'},
        ranges: {8: 7},
      });

      expectRebuilt(
        await open({recent: RECENT}, {lastUpdateID: 8}),
        rebuiltAt(8),
      );
    });

    it('when the baseline does not say which update it is current as of', async () => {
      await seedDevice({
        baseline: {rebuild: 'built', userID: UID, at: BUILT_AT, floor: 0},
      });

      expectRebuilt(await open({recent: RECENT}));
    });

    it('when nothing says how far down the history reaches', async () => {
      // Neither the baseline nor the map has a floor, so the two agree.
      await seedDevice({
        baseline: {
          rebuild: 'built',
          userID: UID,
          at: BUILT_AT,
          updateID: BUILT_AT_UPDATE,
        },
      });
      await Onyx.set(ONYXKEYS.SESSIONS_LOADED_FROM, {});

      expectRebuilt(await open({recent: RECENT}));
    });

    it('when the history is older than SESSIONS_HISTORY_MAX_AGE_DAYS', async () => {
      expect(CONST.SESSIONS_HISTORY_MAX_AGE_DAYS).toBe(30);
      await seedDevice();
      const tooLate = BUILT_AT + 30 * DAY;

      const device = await open({recent: RECENT}, {now: tooLate});

      expectRebuilt(device, {...rebuiltAt(BUILT_AT_UPDATE), at: tooLate});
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
        ...rebuiltAt(BUILT_AT_UPDATE),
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
      await applyInOrder(
        getResponseBookkeeping(
          request(WRITE_COMMANDS.RECONNECT_APP, {updateIDFrom: 8}),
          snapshot({old: OLD, recent: RECENT}, 900),
          {
            replacedUserIDs: [UID],
            lastUpdateID: 900,
            previousUpdateID: undefined,
            // The reconnect asked for the log. A snapshot came instead.
            isLogReplay: true,
            appliedUpdateCount: 8,
            isAheadOfQueue: false,
          },
          NOW_MS,
        ),
      );

      const device = await readDevice();
      // `olderMonth` is not in the server's history any more: no ghost.
      expect(device.sessions).toEqual({old: OLD, recent: RECENT});
      expect(device.floor).toBe(0);
      expect(device.baseline).toEqual({
        ...rebuiltAt(900),
        windowFrom: 0,
        floor: 0,
      });
      expect(device.ranges).toEqual({});
    });
  });

  describe('the order a snapshot is stored in', () => {
    const keysOf = (updates: OnyxUpdate[]) => updates.map(update => update.key);
    const plan = (sessions: Sessions, lastUpdateID = BUILT_AT_UPDATE) =>
      getResponseBookkeeping(
        request(WRITE_COMMANDS.OPEN_APP, {sessionsFrom: WINDOW_FROM}),
        snapshot(sessions, lastUpdateID),
        {
          replacedUserIDs: [UID],
          lastUpdateID,
          previousUpdateID: undefined,
          isLogReplay: false,
          appliedUpdateCount: lastUpdateID,
          isAheadOfQueue: false,
        },
        NOW_MS,
      );

    it('empties the baseline and the ranges before a rebuild touches the sessions', async () => {
      await seedDevice({ranges: {8: 7}});

      const {before, data} = plan({recent: RECENT}, 9);

      expect(before).toEqual([
        {
          onyxMethod: Onyx.METHOD.SET,
          key: ONYXKEYS.SESSIONS_HISTORY_BASELINE,
          value: NOT_VOUCHED,
        },
        {
          onyxMethod: Onyx.METHOD.SET,
          key: ONYXKEYS.SESSIONS_STORED_UPDATE_RANGES,
          value: {},
        },
      ]);
      // The sessions and their floor go together. Nothing that vouches for
      // them is in their batch.
      expect(keysOf(data())).toEqual([
        ONYXKEYS.CACHED_DRINKING_SESSIONS,
        ONYXKEYS.CACHED_DRINKING_SESSIONS,
        ONYXKEYS.SESSIONS_LOADED_FROM,
      ]);
    });

    it('leaves a device killed before the rebuilt sessions were vouched for with nothing to keep', async () => {
      await seedDevice({ranges: {8: 7}});
      const {before, data} = plan({recent: RECENT}, 9);

      // Killed after the first part: the old sessions, and no baseline.
      await Onyx.update(before);
      expect((await readDevice()).baseline).toEqual(NOT_VOUCHED);
      expect((await readDevice()).sessions).toEqual(HELD);

      // Killed after the second: the new sessions, and still no baseline.
      await Onyx.update(data());
      const killed = await readDevice();
      expect(killed.sessions).toEqual({recent: RECENT});
      expect(killed.baseline).toEqual(NOT_VOUCHED);

      // Either way the next launch replaces the map and reads the rest.
      const next = await open({recent: RECENT}, {lastUpdateID: 9});
      expect(next.floor).toBe(WINDOW_FROM);
      expect(next.baseline).toEqual({
        rebuild: expect.any(String) as string,
        userID: UID,
        at: NOW_MS,
        updateID: 9,
        windowFrom: WINDOW_FROM,
        floor: WINDOW_FROM,
      });
    });

    it('vouches for a rebuild only once its own baseline is the one in place', async () => {
      await seedDevice({baseline: null});
      const first = plan({recent: RECENT}, 9);
      const second = plan({recent: RECENT}, 10);

      // Nothing was withdrawn yet, so there is nothing to fill in.
      expect(first.after()).toEqual([]);

      // A second snapshot arrived before the first was applied. Its rebuild
      // owns the baseline now, and the first one's claim is dropped.
      await Onyx.update(first.before);
      await Onyx.update(second.before);
      expect(first.after()).toEqual([]);
      expect(second.after()).toEqual([
        {
          onyxMethod: Onyx.METHOD.MERGE,
          key: ONYXKEYS.SESSIONS_HISTORY_BASELINE,
          value: {
            userID: UID,
            at: NOW_MS,
            updateID: 10,
            windowFrom: WINDOW_FROM,
            floor: WINDOW_FROM,
          },
        },
      ]);
    });

    it('keeps a mark set while the rebuild was under way', async () => {
      await seedDevice({baseline: null});
      const rebuild = plan({recent: RECENT}, 9);
      await Onyx.update(rebuild.before);
      await Onyx.update(rebuild.data());

      // A read that an update overtook lands in the meantime.
      await Onyx.merge(ONYXKEYS.SESSIONS_HISTORY_BASELINE, {suspect: true});
      await Onyx.update(rebuild.after());

      // The next launch does not keep on this baseline.
      expectNotKept(await open({recent: RECENT}, {lastUpdateID: 9}));
    });

    it('withdraws nothing for a snapshot that keeps the older sessions, and leaves the floor alone', async () => {
      await seedDevice({ranges: {8: 7}});

      const {before, data} = plan({recent: RECENT}, 8);

      expect(before).toEqual([]);
      expect(keysOf(data())).toEqual([
        ONYXKEYS.CACHED_DRINKING_SESSIONS,
        ONYXKEYS.CACHED_DRINKING_SESSIONS,
      ]);
    });

    it('moves the baseline up only while it is still the one the snapshot was kept on', async () => {
      await seedDevice({ranges: {8: 7}});
      const kept = plan({recent: RECENT}, 8);
      await Onyx.update(kept.data());

      // A rebuild started in between.
      await Onyx.set(ONYXKEYS.SESSIONS_HISTORY_BASELINE, {rebuild: 'later'});
      expect(kept.after()).toEqual([]);

      // And finished. Its baseline vouches, but for the map that rebuild
      // stored, as of the update it was taken at.
      await Onyx.set(ONYXKEYS.SESSIONS_HISTORY_BASELINE, {
        ...BASELINE,
        rebuild: 'later',
      });
      expect(kept.after()).toEqual([]);
    });

    it('does not move it up once the history is marked', async () => {
      await seedDevice({ranges: {8: 7}});
      const kept = plan({recent: RECENT}, 8);
      await Onyx.update(kept.data());

      await Onyx.merge(ONYXKEYS.SESSIONS_HISTORY_BASELINE, {suspect: true});

      expect(kept.after()).toEqual([]);
    });

    /** The snapshot replaced the whole map: nothing older was kept. */
    function expectNotKept(device: Awaited<ReturnType<typeof open>>) {
      expect(device.sessions).toEqual({recent: RECENT});
      expect(device.floor).toBe(WINDOW_FROM);
    }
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
      getResponseBookkeeping(
        read,
        answer,
        {
          replacedUserIDs: [],
          lastUpdateID: undefined,
          previousUpdateID: undefined,
          isLogReplay: false,
          appliedUpdateCount: 7,
          isAheadOfQueue: false,
        },
        NOW_MS,
      );
    // What is written to the baseline before the read's data is applied.
    const baselineUpdates = ({before}: SessionsBookkeeping) => before;
    const MARK: OnyxUpdate = {
      onyxMethod: Onyx.METHOD.MERGE,
      key: ONYXKEYS.SESSIONS_HISTORY_BASELINE,
      value: {suspect: true},
    };

    beforeEach(async () => {
      await seedDevice({sessions: {recent: RECENT}, floor: WINDOW_FROM});
    });

    it('is stamped with how many updates this run has applied, counted the moment one is', () => {
      const stamp = getAppliedUpdateCount();
      noteAppliedUpdate();
      // No round trip through Onyx: the next read already carries it.
      expect(getAppliedUpdateCount()).toBe(stamp + 1);
    });

    it('counts an answer that changes a session, with an update id or without', () => {
      // `OnyxUpdates` asks this of an answer that is not a read's.
      expect(touchesSessions(response({old: OLD}).onyxData)).toBe(true);
      expect(
        touchesSessions([
          {
            onyxMethod: Onyx.METHOD.MERGE,
            key: ONYXKEYS.SESSIONS_LOADED_FROM,
            value: {[UID]: 0},
          },
        ]),
      ).toBe(false);
      expect(touchesSessions([])).toBe(false);
      expect(touchesSessions(undefined)).toBe(false);
    });

    it('leaves the baseline when no update was applied while it was in flight', () => {
      const updates = bookkeeping(
        ownRead({updatesAppliedAtRead: 7}),
        response({old: OLD}),
      );

      expect(baselineUpdates(updates)).toEqual([]);
      // And the floor still deepens, in the same batch as the sessions.
      expect(updates.data()).toContainEqual(
        expect.objectContaining({
          key: ONYXKEYS.SESSIONS_LOADED_FROM,
          value: {[UID]: 0},
        }),
      );
    });

    it('marks the history before it is merged when an update overtook it', () => {
      // The answer may carry a session as it was before that update, a
      // deleted one included, and nothing would take it off the device again.
      const updates = bookkeeping(
        ownRead({updatesAppliedAtRead: 6}),
        response({old: OLD}),
      );

      expect(baselineUpdates(updates)).toEqual([MARK]);
      expect(
        updates
          .data()
          .filter(update => update.key === ONYXKEYS.SESSIONS_HISTORY_BASELINE),
      ).toEqual([]);
    });

    it('marks it for a read that carries no stamp', () => {
      expect(
        baselineUpdates(bookkeeping(ownRead({}), response({old: OLD}))),
      ).toEqual([MARK]);
    });

    it('lowers the floor the baseline vouches for only once the sessions are stored', async () => {
      const read = bookkeeping(
        ownRead({updatesAppliedAtRead: 7}),
        response({old: OLD}),
      );

      // Not while the data is still on its way to storage.
      expect(read.after()).toEqual([]);

      await Onyx.update(read.data());
      const stored = await readDevice();
      expect(stored.floor).toBe(0);
      expect(stored.baseline?.floor).toBe(WINDOW_FROM);

      await Onyx.update(read.after());
      expect((await readDevice()).baseline).toEqual({...BASELINE, floor: 0});
    });

    it('keeps the history on the next launch once that is stored, and not before', async () => {
      const read = bookkeeping(
        ownRead({updatesAppliedAtRead: 7}),
        response({old: OLD, olderMonth: OLDER_MONTH}),
      );
      await Onyx.update(read.data());

      // Killed here: the floor says 0, the baseline does not.
      const killed = await open({recent: RECENT});
      expect(killed.sessions).toEqual({recent: RECENT});
      expect(killed.floor).toBe(WINDOW_FROM);

      // Read again, and this time all of it is stored.
      await applyInOrder(
        bookkeeping(
          ownRead({updatesAppliedAtRead: 7}),
          response({old: OLD, olderMonth: OLDER_MONTH}),
        ),
      );
      const next = await open({recent: RECENT});
      expect(next.sessions).toEqual(HELD);
      expect(next.floor).toBe(0);
    });

    it('does not lower it for a read that stops short of the history it vouches for', async () => {
      // The map's floor is at 3000 and the baseline's still at the window:
      // whatever lowered the first was never vouched for.
      await seedDevice({
        sessions: {recent: RECENT},
        floor: 3000,
        baseline: {...BASELINE, floor: WINDOW_FROM},
      });
      const read = bookkeeping(
        ownRead({updatesAppliedAtRead: 7, before: 3000}),
        response({old: OLD}),
      );
      await Onyx.update(read.data());

      expect(read.after()).toEqual([]);
    });

    it('does not lower it when a rebuild started while the read was being stored', async () => {
      const read = bookkeeping(
        ownRead({updatesAppliedAtRead: 7}),
        response({old: OLD}),
      );
      await Onyx.update(read.data());
      await Onyx.set(ONYXKEYS.SESSIONS_HISTORY_BASELINE, {
        ...BASELINE,
        rebuild: 'later',
        floor: WINDOW_FROM,
      });

      expect(read.after()).toEqual([]);
    });

    it('does not lower it for a read that left a gap above it', async () => {
      // App open replaced the map with a later window while the read was in
      // flight, so the read no longer reaches up to where the map ends.
      await seedDevice({
        sessions: {recent: RECENT},
        floor: WINDOW_FROM + 1000,
        baseline: {...BASELINE, floor: WINDOW_FROM + 1000},
      });
      const read = bookkeeping(
        ownRead({updatesAppliedAtRead: 7}),
        response({old: OLD}),
      );
      await Onyx.update(read.data());

      expect((await readDevice()).floor).toBe(WINDOW_FROM + 1000);
      expect(read.after()).toEqual([]);
    });

    it('judges the floor when the data is applied, not when the answer arrived', async () => {
      // An overtaken read waits for its mark to be stored before its data is
      // applied. App open replaced the map with a later window in between.
      const read = bookkeeping(
        ownRead({updatesAppliedAtRead: 6}),
        response({old: OLD}),
      );
      await Onyx.update(read.before);
      await Onyx.merge(ONYXKEYS.SESSIONS_LOADED_FROM, {
        [UID]: WINDOW_FROM + 1000,
      });

      const data = read.data();

      // The sessions are merged, and the floor is not taken down past the gap.
      expect(data.map(update => update.key)).toEqual([
        ONYXKEYS.CACHED_DRINKING_SESSIONS,
      ]);
      await Onyx.update(data);
      expect((await readDevice()).floor).toBe(WINDOW_FROM + 1000);
      expect(read.after()).toEqual([]);
    });

    it('holds a feed page to the same rule', () => {
      const page = (updatesAppliedAtRead: number) =>
        request(READ_COMMANDS.OPEN_SESSIONS_PAGE, {
          userID: UID,
          before: WINDOW_FROM,
          updatesAppliedAtRead,
        });

      expect(
        baselineUpdates(bookkeeping(page(7), response({old: OLD}, null))),
      ).toEqual([]);
      expect(
        baselineUpdates(bookkeeping(page(6), response({old: OLD}, null))),
      ).toEqual([MARK]);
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
        ownRead({updatesAppliedAtRead: 7}),
        response({old: OLD}),
      );

      expect(
        [...updates.before, ...updates.data(), ...updates.after()].filter(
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

  it('is kept out of the batch of the write it stands for, and recorded after it', () => {
    const data: OnyxUpdate = {
      onyxMethod: Onyx.METHOD.MERGE,
      key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
      value: {[UID]: {session: {start_time: 1000}}},
    };

    const updates = getResponseBookkeeping(
      request('UpdateDrinkingSession', {}),
      {jsonCode: 200, lastUpdateID: 8, previousUpdateID: 7, onyxData: [data]},
      {
        replacedUserIDs: [],
        lastUpdateID: 8,
        previousUpdateID: 7,
        isLogReplay: false,
        appliedUpdateCount: 7,
        isAheadOfQueue: false,
      },
    );

    expect(updates.before).toEqual([]);
    expect(updates.data()).toEqual([data]);
    expect(updates.after()).toEqual([range(7, 8)]);
  });

  it('is recorded for an update that carries no data at all', () => {
    const updates = getResponseBookkeeping(
      request('UpdateDrinkingSession', {}),
      {jsonCode: 200, lastUpdateID: 8, previousUpdateID: 7},
      {
        replacedUserIDs: [],
        lastUpdateID: 8,
        previousUpdateID: 7,
        isLogReplay: false,
        appliedUpdateCount: 7,
        isAheadOfQueue: false,
      },
    );

    expect(updates.data()).toEqual([]);
    expect(updates.after()).toEqual([range(7, 8)]);
  });

  it('is left out when the data is not applied as an update', () => {
    const updates = getResponseBookkeeping(
      request('UpdateDrinkingSession', {}),
      {jsonCode: 200, lastUpdateID: 8, onyxData: []},
      {
        replacedUserIDs: [],
        lastUpdateID: 8,
        previousUpdateID: undefined,
        isLogReplay: false,
        appliedUpdateCount: 8,
        isAheadOfQueue: false,
      },
    );

    expect(updates.data()).toEqual([]);
    expect(updates.after()).toEqual([]);
  });

  it('is not recorded for a replay of the log, whose answer does not show it is complete', () => {
    const data: OnyxUpdate = {
      onyxMethod: Onyx.METHOD.MERGE,
      key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
      value: {[UID]: {session: {start_time: 1000}}},
    };
    const updates = getResponseBookkeeping(
      request(SIDE_EFFECT_REQUEST_COMMANDS.GET_MISSING_ONYX_MESSAGES, {
        updateIDFrom: 7,
        updateIDTo: 9,
      }),
      {jsonCode: 200, lastUpdateID: 9, onyxData: [data]},
      {
        replacedUserIDs: [],
        lastUpdateID: 9,
        previousUpdateID: undefined,
        isLogReplay: true,
        appliedUpdateCount: 7,
        isAheadOfQueue: false,
      },
    );

    // The data is applied like any update's.
    expect(updates.data()).toEqual([data]);
    expect(updates.after()).toEqual([]);
  });

  it('is not recorded for a replay that names where its updates start either', () => {
    // kiroku-api names none on a replay. If one ever did, it would still be
    // the log's word for it.
    const updates = getResponseBookkeeping(
      request(SIDE_EFFECT_REQUEST_COMMANDS.GET_MISSING_ONYX_MESSAGES, {
        updateIDFrom: 7,
        updateIDTo: 9,
      }),
      {jsonCode: 200, lastUpdateID: 9, previousUpdateID: 7, onyxData: []},
      {
        replacedUserIDs: [],
        lastUpdateID: 9,
        previousUpdateID: 7,
        isLogReplay: true,
        appliedUpdateCount: 7,
        isAheadOfQueue: false,
      },
    );

    expect(updates.after()).toEqual([]);
  });

  it('is what a push records once its data is stored', () => {
    const push = getPushBookkeeping([], {
      previousUpdateID: 7,
      lastUpdateID: 8,
      isAheadOfQueue: false,
    });

    expect(push.before).toEqual([]);
    expect(push.after()).toEqual([range(7, 8)]);
  });

  it('is dropped when a snapshot came in before the data was stored', () => {
    // The snapshot may be older than the update and still land on top of it.
    const context = {
      previousUpdateID: 7,
      lastUpdateID: 8,
      isAheadOfQueue: false,
    };
    const push = getPushBookkeeping([], context);
    const answer = getResponseBookkeeping(
      request('UpdateDrinkingSession', {}),
      {jsonCode: 200, lastUpdateID: 8, previousUpdateID: 7},
      {
        ...context,
        replacedUserIDs: [],
        isLogReplay: false,
        appliedUpdateCount: 7,
      },
    );

    getResponseBookkeeping(
      request(WRITE_COMMANDS.OPEN_APP, {sessionsFrom: 5000}),
      {jsonCode: 200, lastUpdateID: 7, onyxData: []},
      {
        replacedUserIDs: [UID],
        lastUpdateID: 7,
        previousUpdateID: undefined,
        isLogReplay: false,
        appliedUpdateCount: 8,
        isAheadOfQueue: false,
      },
    );

    expect(push.after()).toEqual([]);
    expect(answer.after()).toEqual([]);
    // One that is met after the snapshot is recorded as ever.
    expect(getPushBookkeeping([], context).after()).toEqual([range(7, 8)]);
  });
});

describe('data that may not match the server', () => {
  const NOW_MS = NOW.getTime();
  const DAY = 24 * 60 * 60 * 1000;
  // Inside the window of every app open for as long as a history counts.
  const RECENT_START = NOW_MS - DAY;
  // Inside today's window, and out of it once the month has turned.
  const AGEING_START = getBootSessionsFrom(NOW) + DAY;
  const OLD_START = new Date(2025, 0, 5).getTime();
  const MARK: OnyxUpdate = {
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.SESSIONS_HISTORY_BASELINE,
    value: {suspect: true},
  };
  const sessionUpdate = (sessions: unknown, userID = UID) =>
    ({
      onyxMethod: Onyx.METHOD.MERGE,
      key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
      value: {[userID]: sessions},
    }) as OnyxUpdate;
  const push = (onyxData: OnyxUpdate[], isAheadOfQueue = true) =>
    getPushBookkeeping(
      onyxData,
      {previousUpdateID: 7, lastUpdateID: 8, isAheadOfQueue},
      NOW_MS,
    ).before;

  beforeEach(async () => {
    await Onyx.set(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
      [UID]: {
        old: {start_time: OLD_START},
        ageing: {start_time: AGEING_START},
        recent: {start_time: RECENT_START},
      },
    });
  });

  describe('an update applied ahead of answers that still wait', () => {
    it('marks the history when it changes an old session', () => {
      expect(push([sessionUpdate({old: {note: 'edited'}})])).toEqual([MARK]);
    });

    it('marks it when it deletes one', () => {
      expect(push([sessionUpdate({old: null})])).toEqual([MARK]);
    });

    it('marks it for a session that leaves the window within the time a history counts', () => {
      expect(push([sessionUpdate({ageing: {note: 'edited'}})])).toEqual([MARK]);
    });

    it('marks it for a session it moves to an old date, or adds at one', () => {
      expect(push([sessionUpdate({recent: {start_time: OLD_START}})])).toEqual([
        MARK,
      ]);
      expect(push([sessionUpdate({added: {start_time: OLD_START}})])).toEqual([
        MARK,
      ]);
    });

    it('marks it when it cannot tell which session, or when', () => {
      expect(push([sessionUpdate({unknown: {note: 'edited'}})])).toEqual([
        MARK,
      ]);
      expect(push([sessionUpdate(null)])).toEqual([MARK]);
      expect(
        push([
          {
            onyxMethod: Onyx.METHOD.SET,
            key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
            value: {},
          },
        ]),
      ).toEqual([MARK]);
    });

    it('leaves it for a session every app open replaces', () => {
      // The live session, in the middle of a run of writes.
      expect(push([sessionUpdate({recent: {note: 'edited'}})])).toEqual([]);
      expect(
        push([sessionUpdate({added: {start_time: RECENT_START}})]),
      ).toEqual([]);
    });

    it('leaves it for data that is not a session', () => {
      expect(
        push([
          {
            onyxMethod: Onyx.METHOD.MERGE,
            key: ONYXKEYS.SESSIONS_LOADED_FROM,
            value: {[UID]: 0},
          },
        ]),
      ).toEqual([]);
    });

    it('leaves it when nothing waits', () => {
      expect(push([sessionUpdate({old: {note: 'edited'}})], false)).toEqual([]);
    });

    it('holds a replay of the log to the same rule', () => {
      const before = (isAheadOfQueue: boolean) =>
        getResponseBookkeeping(
          request(SIDE_EFFECT_REQUEST_COMMANDS.GET_MISSING_ONYX_MESSAGES, {
            updateIDFrom: 7,
            updateIDTo: 8,
          }),
          {
            jsonCode: 200,
            lastUpdateID: 8,
            onyxData: [sessionUpdate({old: {note: 'edited'}})],
          },
          {
            replacedUserIDs: [],
            lastUpdateID: 8,
            previousUpdateID: undefined,
            isLogReplay: true,
            appliedUpdateCount: 7,
            isAheadOfQueue,
          },
          NOW_MS,
        ).before;

      expect(before(true)).toEqual([MARK]);
      expect(before(false)).toEqual([]);
    });

    it('holds an answer that carries its own update to it too, when it does not queue', () => {
      const before = (isAheadOfQueue: boolean) =>
        getResponseBookkeeping(
          request('UpdateDrinkingSession', {}),
          {
            jsonCode: 200,
            lastUpdateID: 8,
            previousUpdateID: 7,
            onyxData: [sessionUpdate({old: {note: 'edited'}})],
          },
          {
            replacedUserIDs: [],
            lastUpdateID: 8,
            previousUpdateID: 7,
            isLogReplay: false,
            appliedUpdateCount: 7,
            isAheadOfQueue,
          },
          NOW_MS,
        ).before;

      expect(before(true)).toEqual([MARK]);
      // A write's answer takes its place in the queue, so it is never ahead.
      expect(before(false)).toEqual([]);
    });

    it('leaves it for anything else applied ahead, a read for one', () => {
      expect(
        getResponseBookkeeping(
          request(READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS, {
            userID: 'a-friend',
            from: 0,
          }),
          {
            jsonCode: 200,
            onyxData: [sessionUpdate({old: {note: 'edited'}})],
          },
          {
            replacedUserIDs: [],
            lastUpdateID: undefined,
            previousUpdateID: undefined,
            isLogReplay: false,
            appliedUpdateCount: 7,
            isAheadOfQueue: true,
          },
          NOW_MS,
        ).before,
      ).toEqual([]);
    });
  });

  describe('a write the server refused', () => {
    const refused = (failureData: OnyxUpdate[] | undefined, jsonCode = 400) =>
      getResponseBookkeeping(
        {command: 'UpdateDrinkingSession', data: {}, failureData},
        {jsonCode},
        {
          replacedUserIDs: [],
          lastUpdateID: undefined,
          previousUpdateID: undefined,
          isLogReplay: false,
          appliedUpdateCount: 7,
          isAheadOfQueue: false,
        },
        NOW_MS,
      ).before;

    it('marks the history when its rollback touches an old session', () => {
      expect(refused([sessionUpdate({old: {note: 'as before'}})])).toEqual([
        MARK,
      ]);
    });

    it('leaves it when the rollback touches a session every app open replaces', () => {
      expect(refused([sessionUpdate({recent: {note: 'as before'}})])).toEqual(
        [],
      );
    });

    it('holds the request queue to the same rule when it rolls a write back itself', () => {
      // A write answered with a 4xx never comes back as a response.
      expect(
        getRollbackMarkUpdates(
          [sessionUpdate({old: {note: 'as before'}})],
          NOW_MS,
        ),
      ).toEqual([MARK]);
      expect(
        getRollbackMarkUpdates(
          [sessionUpdate({recent: {note: 'as before'}})],
          NOW_MS,
        ),
      ).toEqual([]);
      expect(getRollbackMarkUpdates(undefined, NOW_MS)).toEqual([]);
    });

    it('leaves it when there is nothing to roll back, and when the write went through', () => {
      expect(refused(undefined)).toEqual([]);
      expect(refused([sessionUpdate({old: {note: 'as before'}})], 200)).toEqual(
        [],
      );
    });
  });
});

describe('the floors a cold start keeps', () => {
  const FRIEND = 'a-friend';
  const BASELINE: SessionsHistoryBaseline = {
    rebuild: 'built',
    userID: UID,
    at: 1_000_000_000,
    updateID: 7,
    floor: 0,
  };

  it('keeps the floor the baseline has on record too', () => {
    expect(getConfirmedFloors({[UID]: 0}, BASELINE)).toEqual({[UID]: 0});
    expect(
      getConfirmedFloors({[UID]: 5000}, {...BASELINE, floor: 5000}),
    ).toEqual({[UID]: 5000});
  });

  it('drops one that says more than the baseline: its sessions may not be stored', () => {
    // A read's batch was stored half way, or what it proves never was.
    expect(getConfirmedFloors({[UID]: 0}, {...BASELINE, floor: 5000})).toEqual(
      {},
    );
  });

  it('drops one that says less, since the two were not written by the same step', () => {
    expect(getConfirmedFloors({[UID]: 5000}, BASELINE)).toEqual({});
  });

  it('drops it when a rebuild was under way', () => {
    expect(getConfirmedFloors({[UID]: 0}, {rebuild: 'killed'})).toEqual({});
  });

  it('drops it when nothing vouches at all, as on the first launch of this build', () => {
    expect(getConfirmedFloors({[UID]: 0}, undefined)).toEqual({});
  });

  it('drops it when the baseline is someone else’s', () => {
    expect(
      getConfirmedFloors({[UID]: 0}, {...BASELINE, userID: FRIEND}),
    ).toEqual({});
  });

  it('drops every other user’s, a friend’s included', () => {
    expect(getConfirmedFloors({[UID]: 0, [FRIEND]: 3000}, BASELINE)).toEqual({
      [UID]: 0,
    });
  });

  it('keeps it under a mark, which is about a session and not about how far the map reaches', () => {
    expect(
      getConfirmedFloors({[UID]: 0}, {...BASELINE, suspect: true}),
    ).toEqual({[UID]: 0});
  });

  it('has nothing to keep when no floor is stored', () => {
    expect(getConfirmedFloors(undefined, BASELINE)).toEqual({});
    expect(getConfirmedFloors({}, BASELINE)).toEqual({});
  });
});
