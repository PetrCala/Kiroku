/**
 * @jest-environment node
 */

/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/no-api-in-views -- this test asserts on the mocked API.write pipeline; it is not a view */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test references the mocked Onyx.merge/set to assert what the action issues; it is not app code */

import type {OnyxKey} from 'react-native-onyx';
import Onyx from 'react-native-onyx';
import * as API from '@libs/API';
import {WRITE_COMMANDS} from '@libs/API/types';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import * as FeatureFlags from '@libs/FeatureFlags';
import ONYXKEYS from '@src/ONYXKEYS';
import CONST from '@src/CONST';
import type {DrinkingSession} from '@src/types/onyx';
import type {DateString} from '@src/types/onyx/OnyxCommon';
import * as DS from '@userActions/DrinkingSession';
import * as PersistedRequests from '@userActions/PersistedRequests';
import * as QueuedOnyxUpdates from '@userActions/QueuedOnyxUpdates';

// Registry of captured Onyx.connect callbacks so the test can drive the
// module-level caches in DrinkingSession.ts (the live persist reads
// `ongoingSessionData` at flush time). Declared as a `mock`-prefixed, lazily
// initialized `var` so babel-plugin-jest-hoist lets the hoisted jest.mock factory
// reference it and so `var` hoisting keeps it defined when DrinkingSession.ts
// registers its callbacks at import time.
// eslint-disable-next-line no-var, vars-on-top, @typescript-eslint/init-declarations
var mockOnyxConnectCallbacks:
  Record<string, Array<(value: unknown) => void>> | undefined;

// Drive the module-level caches by replaying captured connect callbacks for a key.
function driveOnyx(key: string, value: unknown) {
  (mockOnyxConnectCallbacks?.[key] ?? []).forEach(cb => cb(value));
}

jest.mock('react-native-onyx', () => ({
  __esModule: true,
  default: {
    connect: jest.fn(
      ({key, callback}: {key: string; callback: (value: unknown) => void}) => {
        mockOnyxConnectCallbacks ??= {};
        (mockOnyxConnectCallbacks[key] ??= []).push(callback);
        return mockOnyxConnectCallbacks[key].length;
      },
    ),
    // SessionWindow keeps its own floor cache; these tests never drive it.
    connectWithoutView: jest.fn(),
    disconnect: jest.fn(),
    update: jest.fn(() => Promise.resolve()),
    merge: jest.fn(() => Promise.resolve()),
    set: jest.fn(() => Promise.resolve()),
    METHOD: {MERGE: 'merge', SET: 'set'},
  },
  useOnyx: jest.fn(),
}));

jest.mock('@libs/API', () => ({write: jest.fn()}));

// Run the debounced persist's deferred body synchronously when the InteractionManager
// callback is invoked, and hand back a cancel handle the action layer can call.
// The action layer detects this synchronous completion and must not store the
// handle as a pending task (see scheduleLiveSessionPersist).
jest.mock('react-native', () => ({
  Alert: {alert: jest.fn()},
  InteractionManager: {
    runAfterInteractions: jest.fn((callback: () => void) => {
      callback();
      return {cancel: jest.fn()};
    }),
  },
}));

jest.mock('@libs/generatePushID', () => ({
  __esModule: true,
  default: jest.fn(() => 'generated-id'),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn(), dismissModal: jest.fn()},
}));
jest.mock('@libs/Localize', () => ({translateLocal: (key: string) => key}));
jest.mock('@libs/DrinkingSessionUtils');
jest.mock('@libs/FeatureFlags', () => ({isEnabled: jest.fn(() => false)}));
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: jest.fn(() => ({currentUser: {uid: 'uid-me'}})),
}));
jest.mock('@libs/getPlatform', () => ({
  __esModule: true,
  default: jest.fn(() => 'ios'),
}));

const mockedWrite = jest.mocked(API.write);
const mockedDSUtils = jest.mocked(DSUtils);
const mockedIsEnabled = jest.mocked(FeatureFlags.isEnabled);

const DRINKS_TO_UNITS = {beer: 1} as never;

function makeOngoing(id: string): DrinkingSession {
  return {
    id,
    start_time: 1_000,
    end_time: 1_000,
    blackout: false,
    note: '',
    timezone: 'Europe/Prague',
    type: CONST.SESSION.TYPES.LIVE,
    ongoing: true,
    drinks: {},
  };
}

/** Route `updateDrinks` into the given onyx key, returning a live drink list. */
function routeTo(
  onyxKey: OnyxKey | null,
  session: DrinkingSession | undefined,
) {
  mockedDSUtils.getDrinkingSessionData.mockReturnValue(session);
  mockedDSUtils.getDrinkingSessionOnyxKey.mockReturnValue(onyxKey);
  mockedDSUtils.modifySessionDrinks.mockReturnValue({1_000: {beer: 1}});
}

function tap(sessionId = 's1') {
  DS.updateDrinks(
    sessionId,
    CONST.DRINKS.KEYS.BEER,
    1,
    CONST.DRINKS.ACTIONS.ADD,
    DRINKS_TO_UNITS,
  );
}

function liveUpdateCalls() {
  return mockedWrite.mock.calls.filter(
    call => call[0] === WRITE_COMMANDS.UPDATE_SESSION,
  );
}

/**
 * Let the debounced live persist run to completion (or prove it has nothing to
 * run): past the 500ms debounce the mocked InteractionManager runs the flush
 * synchronously.
 */
function runLivePersistDebounce() {
  jest.advanceTimersByTime(500);
}

/** Extract the `session` payload from a captured UPDATE_SESSION write call. */
function sessionOf(
  call: ReturnType<typeof liveUpdateCalls>[number],
): DrinkingSession | undefined {
  return (call[1] as {session?: DrinkingSession}).session;
}

// Install fake timers ONCE for the whole suite (jest/setupAfterEnv.ts forces
// real timers per file). Per-test useFakeTimers would re-install and DISCARD
// pending timers without running them, leaking the module-level persist
// handles (`hasPendingLiveSessionPersist` would read armed-forever).
beforeAll(() => {
  jest.useFakeTimers();
});

beforeEach(() => {
  // Drain whatever a previous test left armed (debounce and/or interaction
  // task) so the module-level pending handles reset, then clear the mock calls
  // that draining produced.
  jest.runAllTimers();
  jest.clearAllMocks();
  // Reset the DrinkingSession.ts module caches the flush and sync guards read.
  driveOnyx(ONYXKEYS.ONGOING_SESSION_DATA, null);
  driveOnyx(ONYXKEYS.ONGOING_SESSION_SYNC, null);
  driveOnyx(ONYXKEYS.SESSION_WRITE_ACKS, null);
  driveOnyx(ONYXKEYS.PERSISTED_ONGOING_REQUESTS, null);
  driveOnyx(ONYXKEYS.PERSISTED_REQUESTS, []);
  // Drop any write answer a test left waiting for the queue to drain.
  QueuedOnyxUpdates.flushQueue();
  mockedDSUtils.clearOngoingSessionCache.mockReset();
});

describe('live-session persistence', () => {
  it('debounces a tap burst into a single UPDATE_SESSION with no optimistic data', () => {
    const session = makeOngoing('s1');
    routeTo(ONYXKEYS.ONGOING_SESSION_DATA, session);
    driveOnyx(ONYXKEYS.ONGOING_SESSION_DATA, session);

    tap();
    tap();
    tap();
    // Debounced: nothing is written until the user pauses.
    expect(mockedWrite).not.toHaveBeenCalled();

    runLivePersistDebounce();

    expect(liveUpdateCalls()).toHaveLength(1);
    const call = liveUpdateCalls()[0];
    expect(call[1]).toEqual({
      sessionId: 's1',
      session,
      sessionIsLive: true,
    });
    // No optimistic cachedDrinkingSessions merge; the flush only carries
    // successData (the sync acknowledgement stamp and the write ack), which
    // applies off the touch frame when the response lands.
    const onyxData = call[2] as
      | {optimisticData?: unknown; successData?: Array<{key: string}>}
      | undefined;
    expect(onyxData?.optimisticData).toBeUndefined();
    expect(onyxData?.successData).toEqual([
      expect.objectContaining({key: ONYXKEYS.ONGOING_SESSION_SYNC}),
      expect.objectContaining({key: ONYXKEYS.SESSION_WRITE_ACKS}),
    ]);
  });

  it('synchronously caches the composed session so rapid taps compose on the latest', () => {
    const session = makeOngoing('s1');
    routeTo(ONYXKEYS.ONGOING_SESSION_DATA, session);
    driveOnyx(ONYXKEYS.ONGOING_SESSION_DATA, session);

    tap();

    // updateDrinks must push the freshly-composed session into the synchronous
    // cache (not wait on Onyx.connect), so a follow-up remove reads it instead of
    // a stale base and its Onyx.set can't wipe un-propagated adds.
    expect(mockedDSUtils.setLocalSessionCache).toHaveBeenCalledWith(
      ONYXKEYS.ONGOING_SESSION_DATA,
      expect.objectContaining({drinks: {1_000: {beer: 1}}}),
    );
  });

  it('does not persist edit sessions through the live pipeline', () => {
    const session = {...makeOngoing('e1'), type: CONST.SESSION.TYPES.EDIT};
    routeTo(ONYXKEYS.EDIT_SESSION_DATA, session);

    tap('e1');
    runLivePersistDebounce();

    expect(mockedWrite).not.toHaveBeenCalled();
  });

  it('skips the flush if the session is no longer ongoing at flush time', () => {
    const session = makeOngoing('s1');
    routeTo(ONYXKEYS.ONGOING_SESSION_DATA, session);
    driveOnyx(ONYXKEYS.ONGOING_SESSION_DATA, session);

    tap();
    // The session is finalized/cleared before the debounce fires.
    driveOnyx(ONYXKEYS.ONGOING_SESSION_DATA, null);
    runLivePersistDebounce();

    expect(mockedWrite).not.toHaveBeenCalled();
  });
});

describe('finalize is the deterministic last writer', () => {
  it('cancels a pending live persist when the session is saved', async () => {
    const session = makeOngoing('s1');
    routeTo(ONYXKEYS.ONGOING_SESSION_DATA, session);
    driveOnyx(ONYXKEYS.ONGOING_SESSION_DATA, session);

    tap(); // arms the debounce timer

    await DS.saveDrinkingSessionData(
      'uid',
      {...session, ongoing: false},
      's1',
      ONYXKEYS.ONGOING_SESSION_DATA,
      true,
    );

    expect(mockedDSUtils.clearOngoingSessionCache).toHaveBeenCalledTimes(1);
    expect(liveUpdateCalls()).toHaveLength(1);
    expect(liveUpdateCalls()[0][1]).toEqual(
      expect.objectContaining({
        sessionId: 's1',
        sessionIsLive: true,
        session: expect.objectContaining({ongoing: false}),
      }),
    );

    // The cancelled debounce must not fire a trailing live write.
    runLivePersistDebounce();
    expect(liveUpdateCalls()).toHaveLength(1);
  });

  it('clean-replaces the cached session on save so removed drinks do not linger', async () => {
    const session = makeOngoing('s1');
    routeTo(ONYXKEYS.ONGOING_SESSION_DATA, session);
    driveOnyx(ONYXKEYS.ONGOING_SESSION_DATA, session);

    await DS.saveDrinkingSessionData(
      'uid',
      {...session, ongoing: false},
      's1',
      ONYXKEYS.ONGOING_SESSION_DATA,
      true,
    );

    const onyxData = liveUpdateCalls()[0][2] as {
      optimisticData?: Array<{
        key: string;
        value: Record<string, Record<string, unknown>>;
      }>;
    };
    const cacheWrites = (onyxData.optimisticData ?? []).filter(
      update => update.key === ONYXKEYS.CACHED_DRINKING_SESSIONS,
    );
    // A merge can't drop removed drinks, so the finalize must delete the cached
    // entry first, then re-add the finalized session.
    expect(cacheWrites).toHaveLength(2);
    expect(cacheWrites[0].value).toEqual({uid: {s1: null}});
    expect(cacheWrites[1].value.uid.s1).toEqual(
      expect.objectContaining({ongoing: false}),
    );
  });

  it('keeps the finalize last when a tap lands after Save (save-mid-tap)', async () => {
    const session = makeOngoing('s1');
    routeTo(ONYXKEYS.ONGOING_SESSION_DATA, session);
    driveOnyx(ONYXKEYS.ONGOING_SESSION_DATA, session);

    // Rapid tapping, then Save.
    tap();
    tap();

    // Saving synchronously clears the ongoing cache; model that by routing any
    // later tap to a dead end (the real clearOngoingSessionCache makes
    // getDrinkingSessionOnyxKey return null).
    mockedDSUtils.clearOngoingSessionCache.mockImplementation(() => {
      routeTo(null, undefined);
      driveOnyx(ONYXKEYS.ONGOING_SESSION_DATA, null);
    });

    await DS.saveDrinkingSessionData(
      'uid',
      {...session, ongoing: false},
      's1',
      ONYXKEYS.ONGOING_SESSION_DATA,
      true,
    );

    // A straggler tap whose handler runs after Save must be a no-op.
    tap();
    runLivePersistDebounce();

    const updates = liveUpdateCalls();
    expect(updates).toHaveLength(1);
    expect(sessionOf(updates[0])?.ongoing).toBe(false);
    // No live write ever re-asserted ongoing:true after the finalize.
    expect(
      updates.filter(call => sessionOf(call)?.ongoing === true),
    ).toHaveLength(0);
  });

  it('cancels a pending live persist when the session is discarded', async () => {
    const session = makeOngoing('s1');
    routeTo(ONYXKEYS.ONGOING_SESSION_DATA, session);
    driveOnyx(ONYXKEYS.ONGOING_SESSION_DATA, session);

    tap();

    await DS.removeDrinkingSessionData(
      'uid',
      's1',
      ONYXKEYS.ONGOING_SESSION_DATA,
      true,
    );

    expect(mockedDSUtils.clearOngoingSessionCache).toHaveBeenCalledTimes(1);
    // Discard issues a DELETE_SESSION, never an UPDATE_SESSION.
    runLivePersistDebounce();
    expect(liveUpdateCalls()).toHaveLength(0);
    expect(
      mockedWrite.mock.calls.filter(
        call => call[0] === WRITE_COMMANDS.DELETE_SESSION,
      ),
    ).toHaveLength(1);
  });

  // Kiroku#1917: a stale read put a just-finished session back into the live
  // buffer, then the user deleted it as a finished session.
  it('clears the live buffer when a finished session it still holds is deleted', async () => {
    const session = makeOngoing('s1');
    routeTo(ONYXKEYS.ONGOING_SESSION_DATA, session);
    driveOnyx(ONYXKEYS.ONGOING_SESSION_DATA, session);
    tap();

    await DS.removeDrinkingSessionData(
      'uid',
      's1',
      ONYXKEYS.EDIT_SESSION_DATA,
      false,
    );

    const [, , onyxData] = mockedWrite.mock.calls.find(
      call => call[0] === WRITE_COMMANDS.DELETE_SESSION,
    ) ?? [undefined, undefined, undefined];
    expect(onyxData?.optimisticData).toContainEqual({
      onyxMethod: 'set',
      key: ONYXKEYS.ONGOING_SESSION_DATA,
      value: null,
    });
    // The ghost's pending persist must not re-create the session either.
    runLivePersistDebounce();
    expect(liveUpdateCalls()).toHaveLength(0);
  });

  it('leaves the live buffer alone when another session is deleted', async () => {
    driveOnyx(ONYXKEYS.ONGOING_SESSION_DATA, makeOngoing('live'));

    await DS.removeDrinkingSessionData(
      'uid',
      'old',
      ONYXKEYS.EDIT_SESSION_DATA,
      false,
    );

    const [, , onyxData] = mockedWrite.mock.calls.find(
      call => call[0] === WRITE_COMMANDS.DELETE_SESSION,
    ) ?? [undefined, undefined, undefined];
    expect(
      onyxData?.optimisticData?.some(
        update => update.key === ONYXKEYS.ONGOING_SESSION_DATA,
      ),
    ).toBe(false);
    expect(mockedDSUtils.clearOngoingSessionCache).not.toHaveBeenCalled();
  });
});

describe('offline live-session persistence across restarts', () => {
  // The module is fully mocked above; these are the jest.fn instances the
  // action layer writes through. Typed explicitly (not the bare `jest.Mock`
  // the real `Onyx.set`/`Onyx.merge` declarations widen to) so `.mock.calls`
  // stays a known tuple instead of `any`.
  const mockedOnyx = {
    set: Onyx.set as unknown as jest.Mock<Promise<void>, [OnyxKey, unknown]>,
    merge: Onyx.merge as unknown as jest.Mock<
      Promise<void>,
      [OnyxKey, unknown]
    >,
  };

  /** The stamp of the last persisted ONGOING_SESSION_SYNC write. */
  function lastSyncMarker(): {sessionId: string; editedAt: number} {
    const setCalls = mockedOnyx.set.mock.calls.filter(
      call => call[0] === ONYXKEYS.ONGOING_SESSION_SYNC && call[1] !== null,
    );
    return setCalls[setCalls.length - 1][1] as {
      sessionId: string;
      editedAt: number;
    };
  }

  it('stamps a persisted un-synced edit marker on every live tap', () => {
    const session = makeOngoing('s1');
    routeTo(ONYXKEYS.ONGOING_SESSION_DATA, session);
    driveOnyx(ONYXKEYS.ONGOING_SESSION_DATA, session);

    tap();

    // Assert via the typed helper (not `expect.any(Number)`, which is `any`
    // and trips the type-checked lint): a marker for this session with a
    // numeric edit stamp was persisted.
    const marker = lastSyncMarker();
    expect(marker.sessionId).toBe('s1');
    expect(typeof marker.editedAt).toBe('number');
  });

  it('flush stamps enqueuedAt synchronously and acknowledges via successData', () => {
    const session = makeOngoing('s1');
    routeTo(ONYXKEYS.ONGOING_SESSION_DATA, session);
    driveOnyx(ONYXKEYS.ONGOING_SESSION_DATA, session);

    tap();
    const {editedAt} = lastSyncMarker();
    // The marker must feed the flush through the synchronous module cache, not
    // wait on an Onyx.connect round-trip, so no driveOnyx here on purpose.
    runLivePersistDebounce();

    // Enqueued: stamped at flush time so a restart won't re-enqueue these edits.
    expect(mockedOnyx.merge).toHaveBeenCalledWith(
      ONYXKEYS.ONGOING_SESSION_SYNC,
      {enqueuedAt: editedAt},
    );
    // Synced: only a successful response may clear the dirty state. Dropped:
    // if the queue permanently drops the request, failureData re-opens the
    // "never enqueued" state so the persist re-arms and re-sends.
    const call = liveUpdateCalls()[0];
    expect(call[2]).toEqual({
      successData: [
        expect.objectContaining({
          key: ONYXKEYS.ONGOING_SESSION_SYNC,
          value: {syncedAt: editedAt},
        }),
        // The write ack: the placeholder is swapped for the response's
        // lastUpdateID when the success data is applied.
        expect.objectContaining({
          key: ONYXKEYS.SESSION_WRITE_ACKS,
          value: {s1: CONST.ONYX_UPDATE_TEMPLATE.LAST_UPDATE_ID},
        }),
      ],
      failureData: [
        expect.objectContaining({
          key: ONYXKEYS.ONGOING_SESSION_SYNC,
          value: {enqueuedAt: null, flushDropCount: 1},
        }),
      ],
    });
  });

  it('never touches the buffer while the snapshot has not hydrated', async () => {
    const session = {...makeOngoing('s1'), drinks: {1_000: {beer: 2}}};
    driveOnyx(ONYXKEYS.ONGOING_SESSION_DATA, session);

    // Cold start: the cached snapshot has not loaded yet (undefined). This used
    // to Onyx.set(ONGOING_SESSION_DATA, null) and destroy the persisted buffer.
    await DS.syncLocalLiveSessionData(undefined);

    expect(mockedOnyx.set).not.toHaveBeenCalledWith(
      ONYXKEYS.ONGOING_SESSION_DATA,
      expect.anything(),
    );
  });

  it('keeps un-synced offline edits instead of rolling back to a stale snapshot', async () => {
    // Restart state: buffer hydrated with offline drinks, marker says the
    // edits were enqueued but never acknowledged (the queue is waiting for
    // connectivity), no in-memory debounce (it died with the app).
    const buffered = {...makeOngoing('s1'), drinks: {1_000: {beer: 2}}};
    driveOnyx(ONYXKEYS.ONGOING_SESSION_DATA, buffered);
    driveOnyx(ONYXKEYS.ONGOING_SESSION_SYNC, {
      sessionId: 's1',
      editedAt: 100,
      enqueuedAt: 100,
    });

    // The snapshot only has the optimistic (empty) session from session start.
    const stale = makeOngoing('s1');
    await DS.syncLocalLiveSessionData({s1: stale});

    expect(mockedOnyx.set).not.toHaveBeenCalledWith(
      ONYXKEYS.ONGOING_SESSION_DATA,
      expect.anything(),
    );
    expect(mockedDSUtils.setLocalSessionCache).not.toHaveBeenCalled();
  });

  it('adopts the snapshot once the server has acknowledged every local edit', async () => {
    const buffered = makeOngoing('s1');
    driveOnyx(ONYXKEYS.ONGOING_SESSION_DATA, buffered);
    driveOnyx(ONYXKEYS.ONGOING_SESSION_SYNC, {
      sessionId: 's1',
      editedAt: 100,
      enqueuedAt: 100,
      syncedAt: 100,
    });

    const serverSession = {...makeOngoing('s1'), drinks: {2_000: {beer: 3}}};
    await DS.syncLocalLiveSessionData({s1: serverSession});

    expect(mockedOnyx.set).toHaveBeenCalledWith(
      ONYXKEYS.ONGOING_SESSION_DATA,
      expect.objectContaining({id: 's1', drinks: {2_000: {beer: 3}}}),
    );
  });

  it('clears the buffer when a fresh snapshot no longer holds the session and nothing is un-synced', async () => {
    // Finished or discarded on another device: every local edit was
    // acknowledged, and the snapshot is not older than that acknowledgement.
    driveOnyx(ONYXKEYS.ONGOING_SESSION_DATA, makeOngoing('s1'));
    driveOnyx(ONYXKEYS.ONGOING_SESSION_SYNC, {
      sessionId: 's1',
      editedAt: 100,
      enqueuedAt: 100,
      syncedAt: 100,
    });

    await DS.syncLocalLiveSessionData({});

    expect(mockedOnyx.set).toHaveBeenCalledWith(
      ONYXKEYS.ONGOING_SESSION_DATA,
      null,
    );
  });

  it('keeps an un-synced offline session even when the snapshot lacks it', async () => {
    const buffered = {...makeOngoing('s1'), drinks: {1_000: {beer: 2}}};
    driveOnyx(ONYXKEYS.ONGOING_SESSION_DATA, buffered);
    driveOnyx(ONYXKEYS.ONGOING_SESSION_SYNC, {sessionId: 's1', editedAt: 100});

    await DS.syncLocalLiveSessionData({});

    expect(mockedOnyx.set).not.toHaveBeenCalledWith(
      ONYXKEYS.ONGOING_SESSION_DATA,
      null,
    );
  });

  it('re-arms the persist on launch for edits killed inside the debounce window', () => {
    // Restart state: buffer hydrated with drinks whose flush never ran (the
    // app was killed inside the 500ms debounce), so editedAt > enqueuedAt.
    const buffered = {...makeOngoing('s1'), drinks: {1_000: {beer: 2}}};
    driveOnyx(ONYXKEYS.ONGOING_SESSION_DATA, buffered);
    driveOnyx(ONYXKEYS.ONGOING_SESSION_SYNC, {sessionId: 's1', editedAt: 100});

    runLivePersistDebounce();

    const updates = liveUpdateCalls();
    expect(updates).toHaveLength(1);
    expect(sessionOf(updates[0])).toEqual(buffered);
    expect(mockedOnyx.merge).toHaveBeenCalledWith(
      ONYXKEYS.ONGOING_SESSION_SYNC,
      {enqueuedAt: 100},
    );
  });

  it('does not re-arm when the queued request already covers the edits', () => {
    const buffered = {...makeOngoing('s1'), drinks: {1_000: {beer: 2}}};
    driveOnyx(ONYXKEYS.ONGOING_SESSION_DATA, buffered);
    driveOnyx(ONYXKEYS.ONGOING_SESSION_SYNC, {
      sessionId: 's1',
      editedAt: 100,
      enqueuedAt: 100,
    });

    runLivePersistDebounce();

    expect(liveUpdateCalls()).toHaveLength(0);
  });

  it('clears the sync marker when the live session is finalized', async () => {
    const session = makeOngoing('s1');
    routeTo(ONYXKEYS.ONGOING_SESSION_DATA, session);
    driveOnyx(ONYXKEYS.ONGOING_SESSION_DATA, session);
    tap();

    await DS.saveDrinkingSessionData(
      'uid',
      {...session, ongoing: false},
      's1',
      ONYXKEYS.ONGOING_SESSION_DATA,
      true,
    );

    expect(mockedOnyx.set).toHaveBeenCalledWith(
      ONYXKEYS.ONGOING_SESSION_SYNC,
      null,
    );
  });
});

describe('the live buffer is the source of truth for its own session', () => {
  // Push ids sort chronologically, so the older session sorts first.
  const OLD = '-Nold00000000000000';
  const NEW = '-Nnew00000000000000';
  const ACKS = ONYXKEYS.SESSION_WRITE_ACKS;
  const {getOngoingSessionId} = jest.requireActual<typeof DSUtils>(
    '@libs/DrinkingSessionUtils',
  );
  const mockedOnyx = {
    set: Onyx.set as unknown as jest.Mock<Promise<void>, [OnyxKey, unknown]>,
    merge: Onyx.merge as unknown as jest.Mock<
      Promise<void>,
      [OnyxKey, unknown]
    >,
  };

  function bufferWrites() {
    return mockedOnyx.set.mock.calls.filter(
      call => call[0] === ONYXKEYS.ONGOING_SESSION_DATA,
    );
  }

  beforeEach(() => {
    mockedDSUtils.getOngoingSessionId.mockImplementation(getOngoingSessionId);
  });

  afterEach(() => {
    mockedDSUtils.getOngoingSessionId.mockReset();
  });

  it('never switches to another ongoing session the snapshot lists', async () => {
    const buffered = {
      ...makeOngoing(NEW),
      start_time: 2_000,
      drinks: {2_000: {beer: 3}},
    };
    driveOnyx(ONYXKEYS.ONGOING_SESSION_DATA, buffered);
    driveOnyx(ONYXKEYS.ONGOING_SESSION_SYNC, {
      sessionId: NEW,
      editedAt: 100,
      enqueuedAt: 100,
      syncedAt: 100,
    });
    // Two sessions flagged ongoing on the server: the buffered one and an
    // older one it orphaned. The old code picked the first key, the older
    // session, and adopted its copy over the buffer.
    const snapshot = {
      [OLD]: {...makeOngoing(OLD), start_time: 1_000},
      [NEW]: {...makeOngoing(NEW), start_time: 2_000, drinks: buffered.drinks},
    };

    await DS.syncLocalLiveSessionData(snapshot, 5);

    // Nothing un-synced and a fresh snapshot: the buffer adopts its OWN server
    // copy, and only that.
    expect(bufferWrites()).toEqual([
      [ONYXKEYS.ONGOING_SESSION_DATA, expect.objectContaining({id: NEW})],
    ]);
  });

  it('resumes the newest ongoing session when the buffer is empty', async () => {
    const snapshot = {
      [OLD]: {...makeOngoing(OLD), start_time: 1_000},
      [NEW]: {...makeOngoing(NEW), start_time: 2_000},
    };

    await DS.syncLocalLiveSessionData(snapshot, 5);

    expect(bufferWrites()).toEqual([
      [ONYXKEYS.ONGOING_SESSION_DATA, expect.objectContaining({id: NEW})],
    ]);
  });

  it('ignores a snapshot older than the acknowledged writes: no clear, no rollback', async () => {
    const buffered = {...makeOngoing('s1'), drinks: {1_000: {beer: 2}}};
    driveOnyx(ONYXKEYS.ONGOING_SESSION_DATA, buffered);
    driveOnyx(ONYXKEYS.ONGOING_SESSION_SYNC, {
      sessionId: 's1',
      editedAt: 100,
      enqueuedAt: 100,
      syncedAt: 100,
    });
    // The flush was acknowledged by server update 12. The snapshot in hand
    // was taken at update 10, before the session's writes landed (an
    // `app/open` queued ahead of them while offline), so it does not list
    // the session at all.
    driveOnyx(ACKS, {s1: 12});

    await DS.syncLocalLiveSessionData({}, 10);
    // The same snapshot holding only the empty optimistic copy must not roll
    // the drinks back either.
    await DS.syncLocalLiveSessionData({s1: makeOngoing('s1')}, 10);
    // A snapshot of unknown age counts as older.
    await DS.syncLocalLiveSessionData({}, undefined);

    expect(bufferWrites()).toEqual([]);
  });

  it('honours a snapshot at or past the acknowledged write', async () => {
    driveOnyx(ONYXKEYS.ONGOING_SESSION_DATA, makeOngoing('s1'));
    driveOnyx(ONYXKEYS.ONGOING_SESSION_SYNC, {
      sessionId: 's1',
      editedAt: 100,
      enqueuedAt: 100,
      syncedAt: 100,
    });
    driveOnyx(ACKS, {s1: 12});

    await DS.syncLocalLiveSessionData({}, 12);

    expect(bufferWrites()).toEqual([[ONYXKEYS.ONGOING_SESSION_DATA, null]]);
  });

  it('does not resurrect a session this device finished from a snapshot older than the finalize', async () => {
    // The save cleared the buffer, and the finalize was acknowledged by
    // update 20. A snapshot from update 15 still lists the session as ongoing.
    driveOnyx(ACKS, {s1: 20});

    await DS.syncLocalLiveSessionData({s1: makeOngoing('s1')}, 15);
    expect(bufferWrites()).toEqual([]);

    // A snapshot past the finalize that still lists it as ongoing is the
    // server's word (it was re-opened elsewhere), so it is resumed.
    await DS.syncLocalLiveSessionData({s1: makeOngoing('s1')}, 21);
    expect(bufferWrites()).toEqual([
      [ONYXKEYS.ONGOING_SESSION_DATA, expect.objectContaining({id: 's1'})],
    ]);
  });

  it('prunes the acks a fresh snapshot has caught up with, keeping the live session', async () => {
    driveOnyx(ONYXKEYS.ONGOING_SESSION_DATA, makeOngoing('s1'));
    driveOnyx(ONYXKEYS.ONGOING_SESSION_SYNC, {
      sessionId: 's1',
      editedAt: 100,
      enqueuedAt: 100,
      syncedAt: 100,
    });
    driveOnyx(ACKS, {s1: 12, done: 9, later: 30});

    await DS.syncLocalLiveSessionData({s1: makeOngoing('s1')}, 12);

    expect(mockedOnyx.merge).toHaveBeenCalledWith(ACKS, {done: null});
  });

  // Kiroku#1918: the ack check only protects a session once its write has
  // been acknowledged. Until then the queue itself says a write is pending.
  describe('while this device still has a write to the session pending', () => {
    const write = (command: string, sessionId: string) => ({
      command,
      data: {sessionId},
    });

    it('does not resume a session whose finalize is still queued', async () => {
      // The previous live flush was acknowledged at update 4; the snapshot
      // (update 5) passes that check, but the finalize has not been answered.
      driveOnyx(ACKS, {s1: 4});
      driveOnyx(ONYXKEYS.PERSISTED_REQUESTS, [
        write(WRITE_COMMANDS.UPDATE_SESSION, 's1'),
      ]);

      await DS.syncLocalLiveSessionData({s1: makeOngoing('s1')}, 5);
      expect(bufferWrites()).toEqual([]);

      // Once the write has left the queue with no answer to apply (dropped),
      // nothing is pending and the snapshot is the server's word again.
      driveOnyx(ONYXKEYS.PERSISTED_REQUESTS, []);
      await DS.syncLocalLiveSessionData({s1: makeOngoing('s1')}, 5);
      expect(bufferWrites()).toEqual([
        [ONYXKEYS.ONGOING_SESSION_DATA, expect.objectContaining({id: 's1'})],
      ]);
    });

    it('does not resume a session whose delete or op is in flight', async () => {
      driveOnyx(
        ONYXKEYS.PERSISTED_ONGOING_REQUESTS,
        write(WRITE_COMMANDS.DELETE_SESSION, 's1'),
      );
      await DS.syncLocalLiveSessionData({s1: makeOngoing('s1')}, 5);

      driveOnyx(ONYXKEYS.PERSISTED_ONGOING_REQUESTS, null);
      driveOnyx(ONYXKEYS.PERSISTED_REQUESTS, [
        write(WRITE_COMMANDS.SESSION_OP, 's1'),
      ]);
      await DS.syncLocalLiveSessionData({s1: makeOngoing('s1')}, 5);

      expect(bufferWrites()).toEqual([]);
    });

    it('waits for an answered write whose ack has not been applied yet', async () => {
      // The finalize was answered at update 20 and has left the queue, but its
      // success data waits for the queue to drain.
      QueuedOnyxUpdates.queueOnyxUpdates([
        {onyxMethod: Onyx.METHOD.MERGE, key: ACKS, value: {s1: 20}},
      ]);
      await DS.syncLocalLiveSessionData({s1: makeOngoing('s1')}, 5);
      expect(bufferWrites()).toEqual([]);

      // Drained: the ack takes over and still rejects the older snapshot.
      await QueuedOnyxUpdates.flushQueue();
      driveOnyx(ACKS, {s1: 20});
      await DS.syncLocalLiveSessionData({s1: makeOngoing('s1')}, 5);
      expect(bufferWrites()).toEqual([]);
    });

    it('ignores writes to other sessions', async () => {
      driveOnyx(ONYXKEYS.PERSISTED_REQUESTS, [
        write(WRITE_COMMANDS.UPDATE_SESSION, 'other'),
        write(WRITE_COMMANDS.CAPTURE_SESSION_LOCATION, 's1'),
      ]);

      await DS.syncLocalLiveSessionData({s1: makeOngoing('s1')}, 5);

      expect(bufferWrites()).toEqual([
        [ONYXKEYS.ONGOING_SESSION_DATA, expect.objectContaining({id: 's1'})],
      ]);
    });

    it('keeps the buffer over a snapshot while a write to it is queued', async () => {
      // Every stamp says synced, so only the queue knows a write is pending.
      const buffered = {...makeOngoing('s1'), drinks: {1_000: {beer: 2}}};
      driveOnyx(ONYXKEYS.ONGOING_SESSION_DATA, buffered);
      driveOnyx(ONYXKEYS.ONGOING_SESSION_SYNC, {
        sessionId: 's1',
        editedAt: 100,
        enqueuedAt: 100,
        syncedAt: 100,
      });
      driveOnyx(ONYXKEYS.PERSISTED_REQUESTS, [
        write(WRITE_COMMANDS.UPDATE_SESSION, 's1'),
      ]);

      await DS.syncLocalLiveSessionData({}, 5);
      await DS.syncLocalLiveSessionData({s1: makeOngoing('s1')}, 5);

      expect(bufferWrites()).toEqual([]);
    });
  });
});

describe('session writes carry rebase data for reads that land meanwhile', () => {
  function onyxDataOf(command: string) {
    return mockedWrite.mock.calls.find(call => call[0] === command)?.[2];
  }

  it('puts a saved session back over a read', async () => {
    const saved = {...makeOngoing('s1'), ongoing: false};

    await DS.saveDrinkingSessionData(
      'uid',
      saved,
      's1',
      ONYXKEYS.EDIT_SESSION_DATA,
    );

    expect(onyxDataOf(WRITE_COMMANDS.UPDATE_SESSION)?.rebaseData).toEqual([
      {
        onyxMethod: 'merge',
        key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
        value: {uid: {s1: null}},
      },
      {
        onyxMethod: 'merge',
        key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
        value: {uid: {s1: expect.objectContaining({ongoing: false})}},
      },
    ]);
  });

  it('keeps a deleted session out of a read', async () => {
    await DS.removeDrinkingSessionData('uid', 's1', ONYXKEYS.EDIT_SESSION_DATA);

    expect(onyxDataOf(WRITE_COMMANDS.DELETE_SESSION)?.rebaseData).toEqual([
      {
        onyxMethod: 'merge',
        key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
        value: {uid: {s1: null}},
      },
    ]);
  });
});

describe('updateSessionDate shifts in the session timezone', () => {
  const DAY_MS = 24 * 60 * 60 * 1000;
  beforeEach(() => {
    // Pass the session through unchanged so the (real) updateLocalData runs and
    // we can assert on the millisecond shift this helper receives.
    mockedDSUtils.shiftSessionTimestamps.mockImplementation(
      (s: DrinkingSession) => s,
    );
    mockedDSUtils.getSessionTimezone.mockImplementation(
      s => s?.timezone ?? 'Europe/Prague',
    );
  });

  function makeEditSession(
    startTime: number,
    timezone: DrinkingSession['timezone'],
  ): DrinkingSession {
    return {
      id: 's1',
      start_time: startTime,
      end_time: startTime,
      blackout: false,
      note: '',
      timezone,
      type: CONST.SESSION.TYPES.EDIT,
      drinks: {},
    };
  }

  it('does not shift when the picked day already matches the session-tz day', async () => {
    // 2026-06-05 06:30 UTC is still 2026-06-04 23:30 in Los Angeles, so picking
    // June 4 is a no-op.
    const session = makeEditSession(
      Date.UTC(2026, 5, 5, 6, 30),
      'America/Los_Angeles',
    );

    await DS.updateSessionDate('s1', session, '2026-06-04' as DateString);

    expect(mockedDSUtils.shiftSessionTimestamps).toHaveBeenCalledWith(
      session,
      0,
    );
  });

  it('shifts by the calendar-day delta measured in the session tz', async () => {
    // Same instant (June 4 in LA); moving it to June 6 is a +2 calendar-day
    // move.
    const session = makeEditSession(
      Date.UTC(2026, 5, 5, 6, 30),
      'America/Los_Angeles',
    );

    await DS.updateSessionDate('s1', session, '2026-06-06' as DateString);

    expect(mockedDSUtils.shiftSessionTimestamps).toHaveBeenCalledWith(
      session,
      -2 * DAY_MS,
    );
  });

  it('computes the delta for a standard (non-diverging) session tz', async () => {
    // June 5 10:00 UTC is June 5 12:00 in Prague; moving to June 8 is -3 days.
    const session = makeEditSession(
      Date.UTC(2026, 5, 5, 10, 0),
      'Europe/Prague',
    );

    await DS.updateSessionDate('s1', session, '2026-06-08' as DateString);

    expect(mockedDSUtils.shiftSessionTimestamps).toHaveBeenCalledWith(
      session,
      -3 * DAY_MS,
    );
  });

  it('keeps the clock time of the start across a clock change', async () => {
    // 20:00 in Prague on the Saturday before the clocks go back. The Sunday has
    // 25 hours, so 20:00 is that much later on it.
    const saturday = Date.parse('2026-10-24T20:00:00+02:00');
    const sunday = Date.parse('2026-10-25T20:00:00+01:00');
    const session = makeEditSession(saturday, 'Europe/Prague');

    await DS.updateSessionDate('s1', session, '2026-10-25' as DateString);

    expect(mockedDSUtils.shiftSessionTimestamps).toHaveBeenCalledWith(
      session,
      saturday - sunday,
    );
    expect(sunday - saturday).toBe(25 * 60 * 60 * 1000);
  });

  it('reads a session without a timezone like the rest of the app does', async () => {
    // 00:30 on June 5 in Prague
    const session = makeEditSession(Date.UTC(2026, 5, 4, 22, 30), undefined);

    await DS.updateSessionDate('s1', session, '2026-06-05' as DateString);

    expect(mockedDSUtils.shiftSessionTimestamps).toHaveBeenCalledWith(
      session,
      0,
    );
  });
});

describe('Sessions v2 schema flag', () => {
  const user = {uid: 'uid-me'} as never;

  beforeEach(() => {
    mockedIsEnabled.mockReturnValue(false);
    mockedDSUtils.getEmptySession.mockImplementation(session => ({
      id: session.id,
      start_time: session.start_time ?? 1_000,
      end_time: session.end_time ?? 1_000,
      blackout: false,
      note: '',
      timezone: session.timezone ?? 'Europe/Prague',
      type: session.type ?? CONST.SESSION.TYPES.LIVE,
      ongoing: session.ongoing,
    }));
  });

  it('starts a legacy session while the flag is off', async () => {
    await DS.startLiveDrinkingSession(user, 'Europe/Prague', 'plus_live');
    const started = sessionOf(liveUpdateCalls()[0]);
    expect(started?.schema_version).toBeUndefined();
    expect(started?.name).toBeUndefined();
    expect(started?.visibility).toBeUndefined();
  });

  it('starts a schema 2 session with friends visibility and no stored name when on', async () => {
    mockedIsEnabled.mockImplementation(flag => flag === 'SESSIONS_V2_SCHEMA');
    await DS.startLiveDrinkingSession(user, 'Europe/Prague', 'plus_live');
    const started = sessionOf(liveUpdateCalls()[0]);
    expect(started).toMatchObject({
      id: 'generated-id',
      ongoing: true,
      schema_version: 2,
      visibility: 'friends',
    });
    // The default name is worked out where the session is shown, never stored.
    expect(started?.name).toBeUndefined();
    expect(started?.drinks).toBeUndefined();
    expect(started?.entries).toBeUndefined();
  });

  it("starts a schema 2 session private when that's the user's default", async () => {
    mockedIsEnabled.mockImplementation(flag => flag === 'SESSIONS_V2_SCHEMA');
    driveOnyx(ONYXKEYS.PREFERENCES, {
      default_session_visibility: CONST.SESSION.VISIBILITY.PRIVATE,
    });
    try {
      await DS.startLiveDrinkingSession(user, 'Europe/Prague', 'plus_live');
      expect(sessionOf(liveUpdateCalls()[0])?.visibility).toBe(
        CONST.SESSION.VISIBILITY.PRIVATE,
      );

      const edited = await DS.getNewSessionToEdit(
        user,
        new Date(1_700_000_000_000),
        'Europe/Prague',
        'plus_edit',
        false,
      );
      expect(edited.visibility).toBe(CONST.SESSION.VISIBILITY.PRIVATE);
    } finally {
      driveOnyx(ONYXKEYS.PREFERENCES, undefined);
    }
  });

  it('creates a schema 2 edit session when on', async () => {
    mockedIsEnabled.mockImplementation(flag => flag === 'SESSIONS_V2_SCHEMA');
    const session = await DS.getNewSessionToEdit(
      user,
      new Date(1_700_000_000_000),
      'Europe/Prague',
      'plus_edit',
      false,
    );
    expect(session).toMatchObject({
      schema_version: 2,
      visibility: 'friends',
      type: CONST.SESSION.TYPES.EDIT,
    });
    expect(session.name).toBeUndefined();
  });

  it('writes drinks on a schema 2 session as entries, merging only the change', () => {
    const live: DrinkingSession = {
      ...makeOngoing('v2'),
      schema_version: 2,
      drinks: undefined,
      entries: {},
    };
    const entry = {
      ts: 2_000,
      key: 'beer' as const,
      count: 1,
      source: 'phone' as const,
      author_uid: 'uid-me',
      target_uid: 'uid-me',
      created_at: 2_000,
    };
    driveOnyx(ONYXKEYS.ONGOING_SESSION_DATA, live);
    mockedDSUtils.getDrinkingSessionData.mockReturnValue(live);
    mockedDSUtils.getDrinkingSessionOnyxKey.mockReturnValue(
      ONYXKEYS.ONGOING_SESSION_DATA,
    );
    mockedDSUtils.modifySessionEntries.mockReturnValue({
      entries: {newEntry: entry},
      patch: {newEntry: entry},
      addedTs: 2_000,
    });

    const addedTs = DS.updateDrinks(
      'v2',
      CONST.DRINKS.KEYS.BEER,
      1,
      CONST.DRINKS.ACTIONS.ADD,
      DRINKS_TO_UNITS,
    );

    expect(addedTs).toBe(2_000);
    expect(mockedDSUtils.modifySessionEntries).toHaveBeenCalledWith(
      live,
      CONST.DRINKS.KEYS.BEER,
      1,
      CONST.DRINKS.ACTIONS.ADD,
      DRINKS_TO_UNITS,
      'uid-me',
      'phone',
      expect.any(Function),
      // No retro-add and no serving override for a plain tap.
      {},
    );
    expect(mockedDSUtils.modifySessionDrinks).not.toHaveBeenCalled();
    expect(mockedDSUtils.setLocalSessionCache).toHaveBeenCalledWith(
      ONYXKEYS.ONGOING_SESSION_DATA,
      {...live, entries: {newEntry: entry}},
    );
    expect(Onyx.merge).toHaveBeenCalledWith(ONYXKEYS.ONGOING_SESSION_DATA, {
      entries: {newEntry: entry},
    });
    // No whole-session replace: an entry change is always a merge.
    expect(Onyx.set).not.toHaveBeenCalledWith(
      ONYXKEYS.ONGOING_SESSION_DATA,
      expect.anything(),
    );
    // The live persist is armed like any other live edit.
    runLivePersistDebounce();
    expect(liveUpdateCalls()).toHaveLength(1);
  });

  it('does nothing when the entry change is empty', () => {
    const live: DrinkingSession = {...makeOngoing('v2'), schema_version: 2};
    mockedDSUtils.getDrinkingSessionData.mockReturnValue(live);
    mockedDSUtils.getDrinkingSessionOnyxKey.mockReturnValue(
      ONYXKEYS.ONGOING_SESSION_DATA,
    );
    mockedDSUtils.modifySessionEntries.mockReturnValue({
      entries: {},
      patch: {},
    });
    expect(
      DS.updateDrinks(
        'v2',
        CONST.DRINKS.KEYS.BEER,
        1,
        CONST.DRINKS.ACTIONS.REMOVE,
        DRINKS_TO_UNITS,
      ),
    ).toBeUndefined();
    expect(Onyx.merge).not.toHaveBeenCalled();
  });
});

describe('photos come from the cached snapshot, never the buffer', () => {
  // The image finalize step writes a photo to the cached snapshot alone, and a
  // whole-session upsert replaces the stored session, photos included. These
  // pin the upserts to the snapshot's photos so neither wipes nor revives one.
  const PHOTO = {
    path: 'session-photos/uid-me/s1/p1.jpg',
    w: 1080,
    h: 720,
    added_at: 5_000,
    added_by: 'uid-me',
  };

  afterEach(() => {
    driveOnyx(ONYXKEYS.CACHED_DRINKING_SESSIONS, null);
  });

  it('sends a photo added during the session with the next live persist', () => {
    const session = makeOngoing('s1');
    routeTo(ONYXKEYS.ONGOING_SESSION_DATA, session);
    driveOnyx(ONYXKEYS.ONGOING_SESSION_DATA, session);
    driveOnyx(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
      'uid-me': {s1: {...session, photos: {p1: PHOTO}}},
    });

    tap();
    runLivePersistDebounce();

    expect(liveUpdateCalls()).toHaveLength(1);
    expect(sessionOf(liveUpdateCalls()[0])?.photos).toEqual({p1: PHOTO});
  });

  it("sends a photo's card-size file on as the snapshot has it, and makes none up", () => {
    // Only the server writes `card`. A whole-session save carries it as it
    // came, and a photo that has none goes out without one.
    const withCard = {
      ...PHOTO,
      card: {path: 'session-photos/uid-me/s1/card/p1.webp', w: 960, h: 640},
    };
    const session = makeOngoing('s1');
    routeTo(ONYXKEYS.ONGOING_SESSION_DATA, session);
    driveOnyx(ONYXKEYS.ONGOING_SESSION_DATA, session);
    driveOnyx(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
      'uid-me': {s1: {...session, photos: {p1: withCard, p2: PHOTO}}},
    });

    tap();
    runLivePersistDebounce();

    const sent = sessionOf(liveUpdateCalls()[0])?.photos;
    expect(sent).toEqual({p1: withCard, p2: PHOTO});
    expect(sent?.p2).not.toHaveProperty('card');
  });

  it('keeps a removed photo out of the live persist', () => {
    // The buffer adopted the photo before it was removed from the snapshot.
    const session = {...makeOngoing('s1'), photos: {p1: PHOTO}};
    routeTo(ONYXKEYS.ONGOING_SESSION_DATA, session);
    driveOnyx(ONYXKEYS.ONGOING_SESSION_DATA, session);
    driveOnyx(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
      'uid-me': {s1: makeOngoing('s1')},
    });

    tap();
    runLivePersistDebounce();

    expect(sessionOf(liveUpdateCalls()[0])).not.toHaveProperty('photos');
  });

  it('saves the snapshot photos with the session when it ends', async () => {
    const session = makeOngoing('s1');
    routeTo(ONYXKEYS.ONGOING_SESSION_DATA, session);
    driveOnyx(ONYXKEYS.ONGOING_SESSION_DATA, session);
    driveOnyx(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
      uid: {s1: {...session, photos: {p1: PHOTO}}},
    });

    await DS.saveDrinkingSessionData(
      'uid',
      {...session, ongoing: false},
      's1',
      ONYXKEYS.ONGOING_SESSION_DATA,
      true,
    );

    const call = liveUpdateCalls()[0];
    expect(sessionOf(call)?.photos).toEqual({p1: PHOTO});
    // The clean replace of the cached copy keeps them too, so the summary
    // the user lands on still shows the photos.
    const onyxData = call[2] as {
      optimisticData?: Array<{
        key: string;
        value: Record<string, Record<string, DrinkingSession | null>>;
      }>;
    };
    const cachedCopies = (onyxData.optimisticData ?? [])
      .filter(update => update.key === ONYXKEYS.CACHED_DRINKING_SESSIONS)
      .map(update => update.value.uid?.s1)
      .filter(Boolean);
    expect(cachedCopies).toEqual([
      expect.objectContaining({photos: {p1: PHOTO}}),
    ]);
  });

  it('leaves the photos of a session the snapshot does not hold alone', async () => {
    const session = {
      ...makeOngoing('s1'),
      type: CONST.SESSION.TYPES.EDIT,
      ongoing: false,
      photos: {p1: PHOTO},
    };

    await DS.saveDrinkingSessionData(
      'uid',
      session,
      's1',
      ONYXKEYS.EDIT_SESSION_DATA,
      false,
    );

    expect(sessionOf(liveUpdateCalls()[0])?.photos).toEqual({p1: PHOTO});
  });

  it('sends the live session again once a photo of it is stored', () => {
    const session = makeOngoing('s1');
    routeTo(ONYXKEYS.ONGOING_SESSION_DATA, session);
    driveOnyx(ONYXKEYS.ONGOING_SESSION_DATA, session);

    DS.resyncSessionAfterPhotoUpload('s1');
    runLivePersistDebounce();

    expect(liveUpdateCalls()).toHaveLength(1);
  });

  it('sends an ended session again when a whole write for it is still queued', () => {
    const ended = {...makeOngoing('s9'), ongoing: false, photos: {p1: PHOTO}};
    driveOnyx(ONYXKEYS.CACHED_DRINKING_SESSIONS, {'uid-me': {s9: ended}});
    const queued = jest
      .spyOn(PersistedRequests, 'getAll')
      .mockReturnValue([
        {command: WRITE_COMMANDS.UPDATE_SESSION, data: {sessionId: 's9'}},
      ] as never);

    DS.resyncSessionAfterPhotoUpload('s9');

    expect(liveUpdateCalls()).toHaveLength(1);
    expect(liveUpdateCalls()[0][1]).toEqual({
      sessionId: 's9',
      session: ended,
      sessionIsLive: false,
    });
    queued.mockRestore();
  });

  it('leaves an ended session alone when nothing for it is queued', () => {
    driveOnyx(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
      'uid-me': {s9: {...makeOngoing('s9'), ongoing: false}},
    });

    DS.resyncSessionAfterPhotoUpload('s9');

    expect(mockedWrite).not.toHaveBeenCalled();
  });

  it('does not resend for a photo on another session', () => {
    const session = makeOngoing('s1');
    routeTo(ONYXKEYS.ONGOING_SESSION_DATA, session);
    driveOnyx(ONYXKEYS.ONGOING_SESSION_DATA, session);

    DS.resyncSessionAfterPhotoUpload('s2');
    runLivePersistDebounce();

    expect(liveUpdateCalls()).toHaveLength(0);
  });
});
