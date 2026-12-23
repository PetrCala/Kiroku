/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/no-api-in-views -- this integration test drives the real API.write/SequentialQueue pipeline; it is not a view */
/* eslint-disable rulesdir/no-multiple-api-calls -- each API.write models an independent user action */
/* eslint-disable rulesdir/no-api-side-effects-method -- one case covers a write sent directly */

/**
 * Writes whose answer shows that the device is missing updates. The answer is
 * set aside while the gap is filled, and the write leaves the persisted queue.
 * Real write pipeline, real update manager and real Onyx, with only the HTTP
 * layer stubbed.
 */
import type * as Onyx from 'react-native-onyx';
import type * as ApiModule from '@libs/API';
import type * as ApiTypes from '@libs/API/types';
import type * as SequentialQueueModule from '@libs/Network/SequentialQueue';
import type * as OnyxUpdateManagerModule from '@userActions/OnyxUpdateManager';
import type * as OnyxUpdatesModule from '@userActions/OnyxUpdates';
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

jest.setTimeout(30000);

/** The storage every launch shares (`jest/setup.ts`). */
type Storage = {
  getItem: (key: string) => Promise<unknown>;
  setItem: jest.Mock<Promise<unknown>, [string, unknown]>;
};

type App = {
  Onyx: typeof Onyx.default;
  API: typeof ApiModule;
  WRITE_COMMANDS: typeof ApiTypes.WRITE_COMMANDS;
  SIDE_EFFECTS: typeof ApiTypes.SIDE_EFFECT_REQUEST_COMMANDS;
  SequentialQueue: typeof SequentialQueueModule;
  ONYXKEYS: typeof ONYXKEYS_TYPE;
};

let app: App;

async function settle(): Promise<void> {
  for (let i = 0; i < 12; i++) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise<void>(resolve => {
      setTimeout(resolve, 0);
    });
  }
}

/** What a launch loads, with empty memory, on top of what storage holds. */
async function launch(): Promise<void> {
  jest.resetModules();
  app = {
    Onyx: require<typeof Onyx>('react-native-onyx').default,
    API: require<typeof ApiModule>('@libs/API'),
    WRITE_COMMANDS: require<typeof ApiTypes>('@libs/API/types').WRITE_COMMANDS,
    SIDE_EFFECTS:
      require<typeof ApiTypes>('@libs/API/types').SIDE_EFFECT_REQUEST_COMMANDS,
    SequentialQueue: require<
      typeof SequentialQueueModule
    >('@libs/Network/SequentialQueue'),
    ONYXKEYS: require<{default: typeof ONYXKEYS_TYPE}>('@src/ONYXKEYS').default,
  };
  app.Onyx.init({keys: app.ONYXKEYS});
  require<
    typeof OnyxUpdateManagerModule
  >('@userActions/OnyxUpdateManager').default();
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

/** The commands sent to the server, in order. */
function sent(): string[] {
  return mockXhr.mock.calls.map(([command]) => command as string);
}

const APPLIED = 5;

/** The device is missing updates 6 to 9: the write is published as update 10. */
const WRITE_UPDATE_ID = 10;

const CLEARED = {locationPurge: {isConfirmed: true}};

type Answers = {
  /** The write under test. It is published as update `WRITE_UPDATE_ID`. */
  write?: Onyx.OnyxUpdate[];

  /** `GET /v1/updates` */
  missing?: () => Promise<unknown>;

  /** The reconnect of a device with no update id */
  reconnect?: () => Promise<unknown>;
};

/** A request the server never answers. */
function noAnswer(): Promise<never> {
  return new Promise(() => {});
}

function purgeState(value: Record<string, unknown>): Onyx.OnyxUpdate {
  return {
    onyxMethod: 'merge',
    key: app.ONYXKEYS.PRIVACY_METADATA,
    value: {locationPurge: value},
  };
}

function theme(value: 'light' | 'dark'): Onyx.OnyxUpdate {
  return {onyxMethod: 'merge', key: app.ONYXKEYS.PREFERRED_THEME, value};
}

/**
 * Answers the write under test with a gap. Every other write gets an answer
 * with no update id.
 */
function serve({write = [], missing, reconnect}: Answers = {}): void {
  mockXhr.mockImplementation((command: string) => {
    if (command === app.WRITE_COMMANDS.PURGE_SESSION_LOCATIONS) {
      return Promise.resolve({
        jsonCode: 200,
        onyxData: write,
        lastUpdateID: WRITE_UPDATE_ID,
        previousUpdateID: WRITE_UPDATE_ID - 1,
      });
    }
    if (command === app.SIDE_EFFECTS.GET_MISSING_ONYX_MESSAGES) {
      return (missing ?? noAnswer)();
    }
    if (command === app.SIDE_EFFECTS.RECONNECT_APP) {
      return (reconnect ?? noAnswer)();
    }
    return Promise.resolve({jsonCode: 200, onyxData: []});
  });
}

/** The missing updates, as `GET /v1/updates` replays them. */
function replay(onyxData: Onyx.OnyxUpdate[] = []): () => Promise<unknown> {
  return () =>
    Promise.resolve({
      jsonCode: 200,
      onyxData,
      lastUpdateID: WRITE_UPDATE_ID - 1,
    });
}

/** What the write under test sends. */
function flags(): {
  optimisticData: Onyx.OnyxUpdate[];
  successData: Onyx.OnyxUpdate[];
} {
  return {
    optimisticData: [purgeState({pendingAction: 'update'})],
    successData: [purgeState({pendingAction: null, isConfirmed: true})],
  };
}

/** A new run of the app, which sends what is left in the queue. */
async function relaunch(): Promise<void> {
  await launch();
  // In the app, the first write of a launch does this.
  app.SequentialQueue.flush();
  await settle();
}

/** Queues the write under test, which marks itself pending, and another. */
async function sendWrites(): Promise<void> {
  app.API.write(app.WRITE_COMMANDS.PURGE_SESSION_LOCATIONS, {}, flags());
  app.API.write(app.WRITE_COMMANDS.DELETE_SESSION, {sessionId: 'behind'}, {});
  await settle();
}

beforeEach(async () => {
  mockXhr.mockReset();
  await launch();
  await app.Onyx.clear();
  // Resolve NetworkStore readiness (it waits for SESSION + CREDENTIALS).
  await app.Onyx.multiSet({
    [app.ONYXKEYS.SESSION]: {authToken: 'tok'},
    [app.ONYXKEYS.CREDENTIALS]: {},
    [app.ONYXKEYS.ONYX_UPDATES_LAST_UPDATE_ID_APPLIED_TO_CLIENT]: APPLIED,
  });
  await setNetwork(false);
});

describe('A write whose answer shows missing updates', () => {
  it('has its success data applied over its own data, after the missing updates', async () => {
    serve({
      // The answer's own copy still says pending: success data goes on top.
      write: [theme('dark'), purgeState({pendingAction: 'update'})],
      missing: replay([theme('light')]),
    });

    await sendWrites();

    expect(await read(app.ONYXKEYS.PREFERRED_THEME)).toBe('dark');
    expect(await read(app.ONYXKEYS.PRIVACY_METADATA)).toEqual(CLEARED);
  });

  it('has its success data applied while app open has not answered', async () => {
    serve();
    // Queued writes go ahead of this launch's app open, which has already said
    // it is loading.
    await app.Onyx.merge(app.ONYXKEYS.IS_LOADING_APP, true);

    await sendWrites();

    expect(sent()).toEqual([
      app.WRITE_COMMANDS.PURGE_SESSION_LOCATIONS,
      app.WRITE_COMMANDS.DELETE_SESSION,
    ]);
    expect(await read(app.ONYXKEYS.PRIVACY_METADATA)).toEqual(CLEARED);
  });

  it('has its success data applied when the device has no update id', async () => {
    serve({
      reconnect: () =>
        Promise.resolve({
          jsonCode: 200,
          onyxData: [],
          lastUpdateID: WRITE_UPDATE_ID,
        }),
    });
    await app.Onyx.set(
      app.ONYXKEYS.ONYX_UPDATES_LAST_UPDATE_ID_APPLIED_TO_CLIENT,
      null,
    );

    await sendWrites();

    expect(sent()).toContain(app.SIDE_EFFECTS.RECONNECT_APP);
    expect(await read(app.ONYXKEYS.PRIVACY_METADATA)).toEqual(CLEARED);
  });

  it('has its success data applied when the missing updates cannot be fetched', async () => {
    serve({missing: () => Promise.reject(new Error('Failed to fetch'))});

    await sendWrites();

    expect(sent()).toContain(app.SIDE_EFFECTS.GET_MISSING_ONYX_MESSAGES);
    expect(await read(app.ONYXKEYS.PRIVACY_METADATA)).toEqual(CLEARED);
  });

  it('keeps its success data when the app is closed while the gap is filled', async () => {
    serve();
    await sendWrites();
    // A push that finds the same gap takes the answer's place in storage.
    require<
      typeof OnyxUpdatesModule
    >('@userActions/OnyxUpdates').saveUpdateInformation({
      type: 'pusher',
      lastUpdateID: WRITE_UPDATE_ID + 1,
      previousUpdateID: WRITE_UPDATE_ID,
      updates: [],
    });
    await settle();

    await relaunch();

    expect(await read(app.ONYXKEYS.PRIVACY_METADATA)).toEqual(CLEARED);
  });

  it('keeps its success data when the app is closed before the answer is stored', async () => {
    serve();
    const storage = require<Storage>('react-native-onyx/dist/storage');
    const setItem = storage.setItem.getMockImplementation();
    if (!setItem) {
      throw new Error('the storage mock has no setItem');
    }
    storage.setItem.mockImplementation((key, value) =>
      key === app.ONYXKEYS.ONYX_UPDATES_FROM_SERVER
        ? noAnswer()
        : setItem(key, value),
    );

    try {
      await sendWrites();
      // The write has left the stored queue, so nothing sends it again.
      const queued = (await storage.getItem(
        app.ONYXKEYS.PERSISTED_REQUESTS,
      )) as Array<{command: string}>;
      expect(queued.map(request => request.command)).toEqual([
        app.WRITE_COMMANDS.DELETE_SESSION,
      ]);

      await relaunch();

      expect(await read(app.ONYXKEYS.PRIVACY_METADATA)).toEqual(CLEARED);
    } finally {
      storage.setItem.mockImplementation(setItem);
    }
  });

  it('stays queued until its success data is stored', async () => {
    serve();
    const storage = require<Storage>('react-native-onyx/dist/storage');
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
    const queuedCommands = async () => {
      const queued = (await storage.getItem(
        app.ONYXKEYS.PERSISTED_REQUESTS,
      )) as Array<{command: string}>;
      return queued.map(request => request.command);
    };

    try {
      await sendWrites();
      expect(await queuedCommands()).toEqual([
        app.WRITE_COMMANDS.PURGE_SESSION_LOCATIONS,
        app.WRITE_COMMANDS.DELETE_SESSION,
      ]);

      store();
      await settle();

      expect(await queuedCommands()).toEqual([
        app.WRITE_COMMANDS.DELETE_SESSION,
      ]);
    } finally {
      storage.setItem.mockImplementation(setItem);
    }
  });

  it('has its success data applied when it was sent directly', async () => {
    serve({missing: () => Promise.reject(new Error('Failed to fetch'))});

    await app.API.makeRequestWithSideEffects(
      app.WRITE_COMMANDS.PURGE_SESSION_LOCATIONS,
      {},
      flags(),
    );
    await settle();

    expect(await read(app.ONYXKEYS.PRIVACY_METADATA)).toEqual(CLEARED);
  });
});
