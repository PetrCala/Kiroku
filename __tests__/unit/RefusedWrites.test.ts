/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/no-api-in-views, rulesdir/no-multiple-api-calls -- the test sends writes through the real API layer, it is not a view */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds and reads Onyx directly */

/**
 * What a write the server refuses leaves behind for the user to be told
 * (`libs/RefusedWrites`): real write pipeline and real Onyx, with only the HTTP
 * layer stubbed. Showing it is `RefusedWriteAlert.test.tsx`.
 *
 * A restart is `jest.resetModules`: every module, Onyx included, starts again
 * with empty memory, and only what is in storage comes back.
 */
import type * as Onyx from 'react-native-onyx';
import type * as ApiModule from '@libs/API';
import type * as ApiTypes from '@libs/API/types';
import type * as HttpsErrorModule from '@libs/Errors/HttpsError';
import type * as SequentialQueueModule from '@libs/Network/SequentialQueue';
import type * as AppActions from '@userActions/App';
import ERRORS from '@src/ERRORS';
import type {ErrorKey} from '@src/ERRORS';
import type ONYXKEYS_TYPE from '@src/ONYXKEYS';
import type {RefusedWriteList, Request} from '@src/types/onyx';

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

type App = {
  Onyx: typeof Onyx.default;
  API: typeof ApiModule;
  WRITE_COMMANDS: typeof ApiTypes.WRITE_COMMANDS;
  HttpsError: typeof HttpsErrorModule.default;
  SequentialQueue: typeof SequentialQueueModule;
  KEYS_TO_PRESERVE: typeof AppActions.KEYS_TO_PRESERVE;
  ONYXKEYS: typeof ONYXKEYS_TYPE;
};

let app: App;

async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) {
    // eslint-disable-next-line no-await-in-loop -- sequential tick flush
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
    HttpsError: require<typeof HttpsErrorModule>('@libs/Errors/HttpsError')
      .default,
    SequentialQueue: require<
      typeof SequentialQueueModule
    >('@libs/Network/SequentialQueue'),
    KEYS_TO_PRESERVE:
      require<typeof AppActions>('@userActions/App').KEYS_TO_PRESERVE,
    ONYXKEYS: require<{default: typeof ONYXKEYS_TYPE}>('@src/ONYXKEYS').default,
  };
  app.Onyx.init({keys: app.ONYXKEYS});
  await settle();
}

function read<T>(key: Onyx.OnyxKey): Promise<T | undefined> {
  return new Promise(resolve => {
    const connection = app.Onyx.connectWithoutView({
      key,
      callback: (value: unknown) => {
        app.Onyx.disconnect(connection);
        resolve(value as T | undefined);
      },
    });
  });
}

async function setNetwork(isOffline: boolean): Promise<void> {
  await app.Onyx.merge(app.ONYXKEYS.NETWORK, {isOffline});
  await settle();
}

const theme = () => read<string>(app.ONYXKEYS.PREFERRED_THEME);
const refusedWrites = async () =>
  Object.values(
    (await read<RefusedWriteList>(app.ONYXKEYS.REFUSED_WRITES)) ?? {},
  );
const storedQueue = async () =>
  (await read<Request[]>(app.ONYXKEYS.PERSISTED_REQUESTS)) ?? [];

/** The server answers every request with this status from now on. */
function answerWith(status: string): void {
  mockXhr.mockImplementation(() =>
    Promise.reject(new app.HttpsError({message: 'Refused', status})),
  );
}

/** A write that turns the theme dark, and light again if it's refused. */
function sendWrite(refusalError?: ErrorKey): void {
  const setTheme = (value: string) =>
    [
      {onyxMethod: 'merge', key: app.ONYXKEYS.PREFERRED_THEME, value},
    ] as Onyx.OnyxUpdate[];
  app.API.write(
    app.WRITE_COMMANDS.DELETE_SESSION,
    {sessionId: 'session'},
    {
      optimisticData: setTheme('dark'),
      failureData: setTheme('light'),
      ...(refusalError && {refusalError}),
    },
  );
}

const {DELETE_FAILED, CHANGE_FAILED} = ERRORS.SESSION;

beforeEach(async () => {
  mockXhr.mockReset();
  await launch();
  await app.Onyx.clear();
  // Resolve NetworkStore readiness (it waits for SESSION + CREDENTIALS).
  await app.Onyx.multiSet({
    [app.ONYXKEYS.SESSION]: {authToken: 'tok'},
    [app.ONYXKEYS.CREDENTIALS]: {},
  });
  await setNetwork(false);
});

afterEach(() => {
  // A retry left waiting would reach into the next test.
  app.SequentialQueue.sequentialQueueRequestThrottle.clear();
});

describe('a write the server refuses', () => {
  it.each(['400', '403', '404', '409', '422', '460'])(
    'leaves what to tell the user after a %s',
    async status => {
      answerWith(status);
      const before = Date.now();

      sendWrite(DELETE_FAILED);
      await settle();

      const records = await refusedWrites();
      expect(records).toEqual([
        {error: DELETE_FAILED, at: expect.any(Number) as number},
      ]);
      expect(records.at(0)?.at).toBeGreaterThanOrEqual(before);
      expect(await theme()).toBe('light');
      expect(await storedQueue()).toEqual([]);
    },
  );

  it('leaves it in one step with the rollback', async () => {
    answerWith('422');
    const update = jest.spyOn(app.Onyx, 'update');

    sendWrite(DELETE_FAILED);
    await settle();

    const keys = update.mock.calls.map(([updates]) =>
      updates.map(({key}) => key),
    );
    expect(keys).toContainEqual([
      app.ONYXKEYS.PREFERRED_THEME,
      app.ONYXKEYS.REFUSED_WRITES,
    ]);
  });

  it('keeps one record per write', async () => {
    answerWith('422');

    sendWrite(DELETE_FAILED);
    sendWrite(DELETE_FAILED);
    sendWrite(CHANGE_FAILED);
    await settle();

    expect((await refusedWrites()).map(({error}) => error)).toEqual([
      DELETE_FAILED,
      DELETE_FAILED,
      CHANGE_FAILED,
    ]);
  });

  it('leaves nothing when the write says nothing about it', async () => {
    answerWith('422');

    sendWrite();
    await settle();

    expect(await theme()).toBe('light');
    expect(await refusedWrites()).toEqual([]);
  });

  it('leaves nothing when the refusal signs the user out', async () => {
    answerWith('401');

    sendWrite(DELETE_FAILED);
    await settle();

    expect(await storedQueue()).toEqual([]);
    expect(await refusedWrites()).toEqual([]);
  });

  it('is still to be told after a restart, and is gone after a sign-out', async () => {
    answerWith('422');
    sendWrite(DELETE_FAILED);
    await settle();

    await launch();
    expect(await refusedWrites()).toMatchObject([{error: DELETE_FAILED}]);

    await app.Onyx.clear(app.KEYS_TO_PRESERVE);
    await settle();
    expect(await refusedWrites()).toEqual([]);
  });
});

describe('a write that is kept', () => {
  it.each([
    ['a 500', () => new app.HttpsError({message: 'Down', status: '500'})],
    ['a 429', () => new app.HttpsError({message: 'Slow', status: '429'})],
    ['no answer', () => new TypeError('Failed to fetch')],
  ])('leaves nothing after %s', async (_, getError) => {
    mockXhr.mockImplementation(() => Promise.reject(getError()));

    sendWrite(DELETE_FAILED);
    await settle();

    expect(mockXhr).toHaveBeenCalled();
    expect(await theme()).toBe('dark');
    expect(await storedQueue()).toHaveLength(1);
    expect(await refusedWrites()).toEqual([]);
  });

  it('knows what to tell the user after a restart', async () => {
    await setNetwork(true);
    sendWrite(DELETE_FAILED);
    await settle();
    expect(mockXhr).not.toHaveBeenCalled();

    await launch();
    expect(await storedQueue()).toMatchObject([{refusalError: DELETE_FAILED}]);

    answerWith('422');
    await setNetwork(false);
    await settle();

    expect(await refusedWrites()).toMatchObject([{error: DELETE_FAILED}]);
    expect(await theme()).toBe('light');
  });
});
