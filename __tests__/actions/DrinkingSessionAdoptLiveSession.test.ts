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
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession} from '@src/types/onyx';
import * as DS from '@userActions/DrinkingSession';
import * as QueuedOnyxUpdates from '@userActions/QueuedOnyxUpdates';

// Captured Onyx.connect callbacks, to drive the module-level caches of
// DrinkingSession.ts (see DrinkingSession.test.ts for why this is a var).
// eslint-disable-next-line no-var, vars-on-top, @typescript-eslint/init-declarations
var mockOnyxConnectCallbacks:
  Record<string, Array<(value: unknown) => void>> | undefined;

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
const mockedOnyx = {
  set: Onyx.set as unknown as jest.Mock<Promise<void>, [OnyxKey, unknown]>,
  merge: Onyx.merge as unknown as jest.Mock<Promise<void>, [OnyxKey, unknown]>,
};

const SOLO = '-Nsolo0000000000000';
const SHARED = '-Nshared00000000000';
const ACKS = ONYXKEYS.SESSION_WRITE_ACKS;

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

/** The joiner's slice of a shared session, as the join answer stores it. */
function makeSlice(): DrinkingSession {
  return {
    ...makeOngoing(SHARED),
    shared: true,
    admin_uid: 'uid-host',
    schema_version: CONST.SESSION.SCHEMA_VERSION,
  };
}

function bufferWrites() {
  return mockedOnyx.set.mock.calls.filter(
    call => call[0] === ONYXKEYS.ONGOING_SESSION_DATA,
  );
}

/** The ids the buffer was set to, in order; `null` for a clear. */
function bufferIds() {
  return bufferWrites().map(call =>
    call[1] === null ? null : (call[1] as DrinkingSession).id,
  );
}

beforeAll(() => {
  jest.useFakeTimers();
});

beforeEach(() => {
  jest.runAllTimers();
  jest.clearAllMocks();
  driveOnyx(ONYXKEYS.ONGOING_SESSION_DATA, null);
  driveOnyx(ONYXKEYS.ONGOING_SESSION_SYNC, null);
  driveOnyx(ACKS, null);
  driveOnyx(ONYXKEYS.PERSISTED_ONGOING_REQUESTS, null);
  driveOnyx(ONYXKEYS.PERSISTED_REQUESTS, []);
  QueuedOnyxUpdates.flushQueue();
  mockedDSUtils.getOngoingSessionId.mockImplementation(
    jest.requireActual<typeof DSUtils>('@libs/DrinkingSessionUtils')
      .getOngoingSessionId,
  );
});

/** A live solo session in the buffer, every edit acknowledged. */
function bufferSolo() {
  driveOnyx(ONYXKEYS.ONGOING_SESSION_DATA, makeOngoing(SOLO));
  driveOnyx(ONYXKEYS.ONGOING_SESSION_SYNC, {
    sessionId: SOLO,
    editedAt: 100,
    enqueuedAt: 100,
    syncedAt: 100,
  });
}

describe('opening a joined shared session in the live buffer', () => {
  it('switches the buffer, and a sync that still lists the solo session keeps it (keep separate)', async () => {
    bufferSolo();

    await DS.adoptLiveSession(makeSlice(), SHARED, 40);
    // The Onyx callback for the new buffer has not landed yet: the sync runs
    // on the module copy the switch replaced.
    await DS.syncLocalLiveSessionData(
      {[SOLO]: makeOngoing(SOLO), [SHARED]: makeSlice()},
      41,
    );

    expect(bufferIds()).toEqual([SHARED, SHARED]);
    // The solo session's stamps are dropped: they name the other session.
    expect(mockedOnyx.set).toHaveBeenCalledWith(
      ONYXKEYS.ONGOING_SESSION_SYNC,
      null,
    );
  });

  it('keeps the shared session when the solo session left the snapshot (move)', async () => {
    bufferSolo();

    await DS.adoptLiveSession(makeSlice(), SHARED, 40);
    await DS.syncLocalLiveSessionData({[SHARED]: makeSlice()}, 41);

    expect(bufferIds()).toEqual([SHARED, SHARED]);
    expect(bufferIds()).not.toContain(null);
  });

  it('stamps the join as acknowledged, so a snapshot from before the join cannot clear it', async () => {
    bufferSolo();

    await DS.adoptLiveSession(makeSlice(), SHARED, 40);
    expect(mockedOnyx.merge).toHaveBeenCalledWith(ACKS, {[SHARED]: 40});

    // An `app/open` taken before the join: it lists the solo session only.
    await DS.syncLocalLiveSessionData({[SOLO]: makeOngoing(SOLO)}, 35);
    // A snapshot of unknown age counts as older too.
    await DS.syncLocalLiveSessionData({[SOLO]: makeOngoing(SOLO)}, undefined);

    expect(bufferIds()).toEqual([SHARED]);
  });

  it.each([
    ['clears the buffer', {}, null],
    [
      'goes back to the solo session kept separate',
      {[SOLO]: makeOngoing(SOLO)},
      SOLO,
    ],
  ])(
    '%s once a snapshot past the join says the session ended',
    async (_what, others, next) => {
      bufferSolo();

      await DS.adoptLiveSession(makeSlice(), SHARED, 40);
      await DS.syncLocalLiveSessionData(
        {...others, [SHARED]: {...makeSlice(), ongoing: false}},
        50,
      );

      expect(bufferIds()).toEqual([SHARED, next]);
    },
  );

  it('sends the solo session a save still waiting on its debounce before switching', async () => {
    const solo = makeOngoing(SOLO);
    driveOnyx(ONYXKEYS.ONGOING_SESSION_DATA, solo);
    mockedDSUtils.getDrinkingSessionData.mockReturnValue(solo);
    mockedDSUtils.getDrinkingSessionOnyxKey.mockReturnValue(
      ONYXKEYS.ONGOING_SESSION_DATA,
    );
    mockedDSUtils.modifySessionDrinks.mockReturnValue({1_000: {beer: 1}});
    DS.updateDrinks(SOLO, CONST.DRINKS.KEYS.BEER, 1, CONST.DRINKS.ACTIONS.ADD, {
      beer: 1,
    } as never);
    mockedWrite.mockClear();

    await DS.adoptLiveSession(makeSlice(), SHARED, 40);

    const saves = mockedWrite.mock.calls.filter(
      call => call[0] === WRITE_COMMANDS.UPDATE_SESSION,
    );
    expect(saves).toHaveLength(1);
    expect((saves[0][1] as {sessionId: string}).sessionId).toBe(SOLO);
    // Nothing is left armed to send the shared session whole later.
    jest.advanceTimersByTime(1_000);
    expect(
      mockedWrite.mock.calls.filter(
        call => call[0] === WRITE_COMMANDS.UPDATE_SESSION,
      ),
    ).toHaveLength(1);
  });
});

describe('sendPendingLiveSessionSave', () => {
  const opFor = (sessionId: string) => ({
    command: WRITE_COMMANDS.SESSION_OP,
    data: {sessionId},
  });

  it('says nothing is on its way when nothing for the session is queued', () => {
    driveOnyx(ONYXKEYS.PERSISTED_REQUESTS, [opFor('other')]);

    expect(DS.sendPendingLiveSessionSave(SOLO)).toBe(false);
  });

  it('says a queued write to the session is still on its way', () => {
    driveOnyx(ONYXKEYS.PERSISTED_REQUESTS, [opFor(SOLO)]);

    expect(DS.sendPendingLiveSessionSave(SOLO)).toBe(true);
  });

  it('sends a save still waiting on its debounce right away', () => {
    const solo = makeOngoing(SOLO);
    driveOnyx(ONYXKEYS.ONGOING_SESSION_DATA, solo);
    mockedDSUtils.getDrinkingSessionData.mockReturnValue(solo);
    mockedDSUtils.getDrinkingSessionOnyxKey.mockReturnValue(
      ONYXKEYS.ONGOING_SESSION_DATA,
    );
    mockedDSUtils.modifySessionDrinks.mockReturnValue({1_000: {beer: 1}});
    DS.updateDrinks(SOLO, CONST.DRINKS.KEYS.BEER, 1, CONST.DRINKS.ACTIONS.ADD, {
      beer: 1,
    } as never);
    expect(mockedWrite).not.toHaveBeenCalled();

    DS.sendPendingLiveSessionSave(SOLO);

    expect(
      mockedWrite.mock.calls.filter(
        call => call[0] === WRITE_COMMANDS.UPDATE_SESSION,
      ),
    ).toHaveLength(1);
  });
});
