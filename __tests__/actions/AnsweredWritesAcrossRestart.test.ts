/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/no-api-in-views -- this integration test drives the real API.write/SequentialQueue pipeline; it is not a view */
/* eslint-disable rulesdir/no-multiple-api-calls -- each API.write models an independent user action */

/**
 * Writes the server has answered while the queue behind them is still busy.
 * Such a write has left the persisted queue, and its updates wait for the queue
 * to drain, so the app can be closed in between. Real write pipeline and real
 * Onyx, with only the HTTP layer stubbed.
 *
 * A restart is `jest.resetModules`: every module, Onyx included, starts again
 * with empty memory, and only what is in storage comes back.
 */
import type * as Onyx from 'react-native-onyx';
import type * as ApiModule from '@libs/API';
import type * as ApiTypes from '@libs/API/types';
import type * as SequentialQueueModule from '@libs/Network/SequentialQueue';
import type * as PersistedRequestsModule from '@userActions/PersistedRequests';
import type * as QueuedOnyxUpdatesModule from '@userActions/QueuedOnyxUpdates';
import type * as SessionLocationsModule from '@userActions/SessionLocations';
import type ONYXKEYS_TYPE from '@src/ONYXKEYS';

// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

const mockXhr = jest.fn();
jest.mock('@libs/HttpUtils', () => ({
  __esModule: true,
  default: {
    xhr: (command: string, data: Record<string, unknown>): Promise<unknown> =>
      mockXhr(command, data) as Promise<unknown>,
    cancelPendingRequests: jest.fn(),
  },
}));

jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: 'user-1'}}),
}));

// The sequential queue only flushes from the leader client.
jest.mock('@libs/ActiveClientManager', () => ({
  isClientTheLeader: () => true,
  isReady: () => true,
}));

jest.mock('@libs/Pusher/pusher', () => ({getPusherSocketID: () => ''}));

jest.mock('@react-native-community/netinfo', () =>
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return
  require('@react-native-community/netinfo/jest/netinfo-mock'),
);

jest.mock('@libs/Navigation/Navigation', () => ({
  navigate: jest.fn(),
  goBack: jest.fn(),
}));

jest.mock('@libs/Localize', () => ({translateLocal: (key: string) => key}));

// `SessionLocations` can also capture a location, which reaches native modules
// that do not load twice in one test run.
jest.mock('@libs/getCurrentLocation', () => jest.fn());
jest.mock('@libs/Permissions/checkPermission', () => jest.fn());

jest.setTimeout(30000);

type App = {
  Onyx: typeof Onyx.default;
  API: typeof ApiModule;
  WRITE_COMMANDS: typeof ApiTypes.WRITE_COMMANDS;
  SequentialQueue: typeof SequentialQueueModule;
  PersistedRequests: typeof PersistedRequestsModule;
  QueuedOnyxUpdates: typeof QueuedOnyxUpdatesModule;
  SessionLocations: typeof SessionLocationsModule;
  ONYXKEYS: typeof ONYXKEYS_TYPE;
};

let app: App;

async function settle(): Promise<void> {
  for (let i = 0; i < 8; i++) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise<void>(resolve => {
      setTimeout(resolve, 0);
    });
  }
}

/** What a launch loads, with empty memory, on top of what storage holds. */
async function launch(whileStorageIsRead?: () => void): Promise<void> {
  jest.resetModules();
  app = {
    Onyx: require<typeof Onyx>('react-native-onyx').default,
    API: require<typeof ApiModule>('@libs/API'),
    WRITE_COMMANDS: require<typeof ApiTypes>('@libs/API/types').WRITE_COMMANDS,
    SequentialQueue: require<
      typeof SequentialQueueModule
    >('@libs/Network/SequentialQueue'),
    PersistedRequests: require<
      typeof PersistedRequestsModule
    >('@userActions/PersistedRequests'),
    QueuedOnyxUpdates: require<
      typeof QueuedOnyxUpdatesModule
    >('@userActions/QueuedOnyxUpdates'),
    SessionLocations: require<
      typeof SessionLocationsModule
    >('@userActions/SessionLocations'),
    ONYXKEYS: require<{default: typeof ONYXKEYS_TYPE}>('@src/ONYXKEYS').default,
  };
  app.Onyx.init({keys: app.ONYXKEYS});
  whileStorageIsRead?.();
  await settle();
}

function read(key: Onyx.OnyxKey): Promise<unknown> {
  return new Promise(resolve => {
    const connection = app.Onyx.connectWithoutView({
      key,
      callback: (value: unknown) => {
        app.Onyx.disconnect(connection);
        resolve(value);
      },
    });
  });
}

async function setNetwork(isOffline: boolean): Promise<void> {
  await app.Onyx.merge(app.ONYXKEYS.NETWORK, {isOffline});
  await settle();
}

function answer(onyxData: Onyx.OnyxUpdate[] = []): Promise<unknown> {
  return Promise.resolve({
    jsonCode: 200,
    onyxData,
    lastUpdateID: 0,
    previousUpdateID: 0,
  });
}

/** A request the server never answers before the app is closed. */
function noAnswer(): Promise<never> {
  return new Promise(() => {});
}

async function waitForXhrCalls(count: number): Promise<void> {
  const start = Date.now();
  while (mockXhr.mock.calls.length < count) {
    if (Date.now() - start > 10000) {
      throw new Error(`waited for ${count} requests`);
    }
    // eslint-disable-next-line no-await-in-loop
    await settle();
  }
}

/**
 * Clears the location history and then deletes a session. The server answers the
 * first write, with a preference, and the second is still being sent when this
 * returns.
 */
async function answerOneWriteWithAnotherInFlight(): Promise<void> {
  const {ONYXKEYS, API, WRITE_COMMANDS, SessionLocations} = app;
  mockXhr.mockImplementationOnce(() =>
    answer([
      {onyxMethod: 'merge', key: ONYXKEYS.PREFERRED_THEME, value: 'dark'},
    ]),
  );
  mockXhr.mockImplementationOnce(noAnswer);

  await setNetwork(true);
  SessionLocations.purgeAll();
  API.write(WRITE_COMMANDS.DELETE_SESSION, {sessionId: 'later'}, {});
  await setNetwork(false);
  await waitForXhrCalls(2);
  await settle();
}

/** The storage every launch shares (`jest/setup.ts`). */
type Storage = {
  getAllKeys: () => Promise<string[]>;
  setItem: jest.Mock<Promise<unknown>, [string, unknown]>;
};

function getStorage(): Storage {
  return require<Storage>('react-native-onyx/dist/storage');
}

async function storedBatches(): Promise<string[]> {
  const keys = await getStorage().getAllKeys();
  return keys.filter(key =>
    key.startsWith(app.ONYXKEYS.COLLECTION.QUEUED_ONYX_UPDATES),
  );
}

async function queuedCommands(): Promise<string[]> {
  const requests = (await read(app.ONYXKEYS.PERSISTED_REQUESTS)) as Array<{
    command: string;
  }>;
  return requests.map(request => request.command);
}

function theme(value: 'light' | 'dark'): Onyx.OnyxUpdate {
  return {onyxMethod: 'merge', key: app.ONYXKEYS.PREFERRED_THEME, value};
}

const PENDING = {locationPurge: {pendingAction: 'update'}};
const CLEARED = {locationPurge: {isConfirmed: true}};

beforeEach(async () => {
  mockXhr.mockReset();
  mockXhr.mockImplementation(() => answer());
  await launch();
  await app.Onyx.clear();
  // Resolve NetworkStore readiness (it waits for SESSION + CREDENTIALS).
  await app.Onyx.multiSet({
    [app.ONYXKEYS.SESSION]: {authToken: 'tok'},
    [app.ONYXKEYS.CREDENTIALS]: {},
  });
  await settle();
});

describe('Writes answered before the app is closed', () => {
  it('holds their updates back while a write behind is still in flight', async () => {
    await answerOneWriteWithAnotherInFlight();

    expect(await read(app.ONYXKEYS.PRIVACY_METADATA)).toEqual(PENDING);
    expect(await read(app.ONYXKEYS.PREFERRED_THEME)).toBeFalsy();
    expect(await storedBatches()).toHaveLength(1);
  });

  it('applies them once the restarted app has drained the queue', async () => {
    await answerOneWriteWithAnotherInFlight();

    // Launched offline, so the write behind stays queued.
    await setNetwork(true);
    await launch();

    expect(await read(app.ONYXKEYS.PRIVACY_METADATA)).toEqual(PENDING);
    expect(app.QueuedOnyxUpdates.hasUnappliedUpdates()).toBe(true);
    expect(
      app.QueuedOnyxUpdates.hasQueuedUpdate(
        update => update.key === app.ONYXKEYS.PRIVACY_METADATA,
      ),
    ).toBe(true);

    await setNetwork(false);
    await settle();

    expect(mockXhr).toHaveBeenCalledTimes(3);
    expect(await read(app.ONYXKEYS.PRIVACY_METADATA)).toEqual(CLEARED);
    expect(await read(app.ONYXKEYS.PREFERRED_THEME)).toBe('dark');
    expect(app.QueuedOnyxUpdates.hasUnappliedUpdates()).toBe(false);
    expect(await storedBatches()).toEqual([]);
  });

  it('applies them ahead of what the next run is answered', async () => {
    await answerOneWriteWithAnotherInFlight();

    mockXhr.mockImplementation(() =>
      answer([
        {
          onyxMethod: 'merge',
          key: app.ONYXKEYS.PREFERRED_THEME,
          value: 'light',
        },
      ]),
    );
    await launch();
    // In the app, the first write of a launch does this.
    app.SequentialQueue.flush();
    await settle();

    expect(await read(app.ONYXKEYS.PREFERRED_THEME)).toBe('light');
    expect(await read(app.ONYXKEYS.PRIVACY_METADATA)).toEqual(CLEARED);
  });

  it('applies them at launch when nothing is left to send', async () => {
    // The queue drains and is closed before it applies what it was answered.
    mockXhr.mockImplementationOnce(() => {
      app.SequentialQueue.pause();
      return answer();
    });
    await setNetwork(true);
    app.SessionLocations.purgeAll();
    await setNetwork(false);
    await waitForXhrCalls(1);
    await settle();
    expect(await queuedCommands()).toEqual([]);
    expect(await read(app.ONYXKEYS.PRIVACY_METADATA)).toEqual(PENDING);

    await setNetwork(true);
    await launch();

    expect(await read(app.ONYXKEYS.PRIVACY_METADATA)).toEqual(CLEARED);
    expect(await storedBatches()).toEqual([]);
  });

  it('restores several in the order they were answered', async () => {
    // Stored the other way round, so the order can only come from the names.
    const prefix = app.ONYXKEYS.COLLECTION.QUEUED_ONYX_UPDATES;
    await app.Onyx.set(`${prefix}2`, [theme('dark')]);
    await app.Onyx.set(`${prefix}1`, [theme('light')]);

    await launch();

    expect(await read(app.ONYXKEYS.PREFERRED_THEME)).toBe('dark');
  });

  it('keeps them ahead of an answer that arrives before they are read back', async () => {
    await answerOneWriteWithAnotherInFlight();
    await setNetwork(true);

    await launch(() => {
      app.QueuedOnyxUpdates.queueOnyxUpdates([theme('light')]);
    });
    await app.QueuedOnyxUpdates.flushQueue();

    expect(await read(app.ONYXKEYS.PREFERRED_THEME)).toBe('light');
    expect(await read(app.ONYXKEYS.PRIVACY_METADATA)).toEqual(CLEARED);
  });

  it('does not tell the next launch that its app open has answered', async () => {
    mockXhr.mockImplementationOnce(() => answer());
    mockXhr.mockImplementationOnce(noAnswer);
    await setNetwork(true);
    app.API.write(
      app.WRITE_COMMANDS.OPEN_APP,
      {enablePriorityModeFilter: true, sessionsFrom: 0},
      {
        successData: [
          {
            onyxMethod: 'merge',
            key: app.ONYXKEYS.USER_DATA_HYDRATED,
            value: true,
          },
          {
            onyxMethod: 'merge',
            key: app.ONYXKEYS.SYNCED_AS_OF,
            value: 1000,
          },
          theme('dark'),
        ],
        finallyData: [
          {
            onyxMethod: 'merge',
            key: app.ONYXKEYS.IS_LOADING_APP,
            value: false,
          },
        ],
      },
    );
    app.API.write(app.WRITE_COMMANDS.DELETE_SESSION, {sessionId: 'later'}, {});
    await setNetwork(false);
    await waitForXhrCalls(2);
    await settle();

    await launch();
    app.SequentialQueue.flush();
    await settle();

    // The rest of its success data is applied.
    expect(await read(app.ONYXKEYS.PREFERRED_THEME)).toBe('dark');
    expect(await read(app.ONYXKEYS.USER_DATA_HYDRATED)).toBeFalsy();
    expect(await read(app.ONYXKEYS.SYNCED_AS_OF)).toBeUndefined();
    expect(await read(app.ONYXKEYS.IS_LOADING_APP)).toBeFalsy();
  });

  it('keeps a write queued until its updates are stored', async () => {
    const storage = getStorage();
    const setItem = storage.setItem.getMockImplementation();
    if (!setItem) {
      throw new Error('the storage mock has no setItem');
    }
    let store = () => {};
    storage.setItem.mockImplementation((key, value) =>
      key.startsWith(app.ONYXKEYS.COLLECTION.QUEUED_ONYX_UPDATES)
        ? new Promise(resolve => {
            store = () => resolve(setItem(key, value));
          })
        : setItem(key, value),
    );

    try {
      await setNetwork(true);
      app.SessionLocations.purgeAll();
      app.API.write(
        app.WRITE_COMMANDS.DELETE_SESSION,
        {sessionId: 'later'},
        {},
      );
      await setNetwork(false);
      await waitForXhrCalls(1);
      await settle();

      expect(mockXhr).toHaveBeenCalledTimes(1);
      expect(await queuedCommands()).toEqual([
        app.WRITE_COMMANDS.PURGE_SESSION_LOCATIONS,
        app.WRITE_COMMANDS.DELETE_SESSION,
      ]);

      store();
      await settle();

      expect(mockXhr).toHaveBeenCalledTimes(2);
      expect(await queuedCommands()).toEqual([]);
    } finally {
      storage.setItem.mockImplementation(setItem);
    }
  });

  it('forgets them at sign-out', async () => {
    await answerOneWriteWithAnotherInFlight();

    app.QueuedOnyxUpdates.clear();
    await settle();

    expect(app.QueuedOnyxUpdates.hasUnappliedUpdates()).toBe(false);
    expect(await storedBatches()).toEqual([]);
    await launch();
    await settle();
    expect(await read(app.ONYXKEYS.PRIVACY_METADATA)).toEqual(PENDING);
  });
});
