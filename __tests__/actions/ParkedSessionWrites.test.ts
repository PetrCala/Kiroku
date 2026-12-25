/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model the device */

/**
 * The refused session saves a phone keeps to send again
 * (`UNSYNCED_SESSION_WRITES`), across a restart: the real write pipeline and
 * real Onyx, on storage that keeps what iOS and Android would
 * (`storeLikeNative`), with only the HTTP layer stubbed.
 *
 * A restart is `jest.resetModules`: every module, Onyx included, starts again
 * with empty memory, and only what is in storage comes back.
 */
import type * as TestingLibrary from '@testing-library/react-native';
import type * as OnyxModule from 'react-native-onyx';
import StorageMock from 'react-native-onyx/dist/storage/__mocks__';
import {WRITE_COMMANDS} from '@libs/API/types';
import type * as HttpsErrorModule from '@libs/Errors/HttpsError';
import type * as DrinkingSessionActions from '@userActions/DrinkingSession';
import type useUnsentChangesHook from '@hooks/useUnsentChanges';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession} from '@src/types/onyx';
import {storeLikeNative} from '../utils/nativeStorage';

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

// The hook is rendered without the provider that says whether we're offline.
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: false}),
}));

jest.setTimeout(30000);

const ME = 'user-1';
const DELETED = 'session-deleted';
const REFUSED = 'session-refused';

type App = {
  Onyx: typeof OnyxModule.default;
  DS: typeof DrinkingSessionActions;
  HttpsError: typeof HttpsErrorModule.default;

  /** What the sign-out prompt would warn about */
  getWarning: () => ReturnType<typeof useUnsentChangesHook>;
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
  const Onyx = require<typeof OnyxModule>('react-native-onyx').default;
  const {act, renderHook} = require<
    typeof TestingLibrary
  >('@testing-library/react-native/pure');
  const useUnsentChanges = require<{
    default: typeof useUnsentChangesHook;
  }>('@hooks/useUnsentChanges').default;
  const DS = require<
    typeof DrinkingSessionActions
  >('@userActions/DrinkingSession');
  const HttpsError = require<
    typeof HttpsErrorModule
  >('@libs/Errors/HttpsError').default;
  Onyx.init({keys: ONYXKEYS});
  const {result} = renderHook(() => useUnsentChanges());
  app = {Onyx, DS, HttpsError, getWarning: () => result.current};
  await act(settle);
}

/** The server's answer to a write it takes. */
const accept = () => Promise.resolve({jsonCode: 200, onyxData: []});

const storedList = () =>
  StorageMock.getMockStore()[ONYXKEYS.UNSYNCED_SESSION_WRITES];

/** The sessions sent with `command` since the last `mockClear`. */
function sentWith(command: string): unknown[] {
  return (mockXhr.mock.calls as Array<[string, Record<string, unknown>]>)
    .filter(([sent]) => sent === command)
    .map(([, data]) => data.sessionId);
}

function makeSession(id: string): DrinkingSession {
  return {
    id,
    start_time: 1000,
    end_time: 2000,
    blackout: false,
    note: '',
    timezone: 'Europe/Prague',
    type: CONST.SESSION.TYPES.LIVE,
    ongoing: false,
    drinks: {1000: {beer: 2}},
  };
}

/** The server refuses the save of a finished session, and the app keeps it. */
async function haveSaveRefused(): Promise<void> {
  mockXhr.mockImplementation(() =>
    Promise.reject(new app.HttpsError({message: 'Refused', status: '422'})),
  );
  await app.DS.saveDrinkingSessionData(
    ME,
    makeSession(REFUSED),
    REFUSED,
    ONYXKEYS.EDIT_SESSION_DATA,
  );
  await settle();
  mockXhr.mockClear();
  mockXhr.mockImplementation(accept);
}

beforeAll(storeLikeNative);

beforeEach(async () => {
  mockXhr.mockReset();
  mockXhr.mockImplementation(accept);
  await StorageMock.clear();
  await launch();
  await app.Onyx.multiSet({
    [ONYXKEYS.SESSION]: {authToken: 'tok'},
    [ONYXKEYS.CREDENTIALS]: {},
    [ONYXKEYS.NETWORK]: {isOffline: false},
    [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {
      [ME]: {[DELETED]: makeSession(DELETED)},
    },
  });
  await settle();
});

describe('after a delete that went through', () => {
  it.each([
    ['a finished session', () => app.DS.sendSessionDelete(ME, DELETED)],
    [
      'a live one that was discarded',
      () =>
        app.DS.removeDrinkingSessionData(
          ME,
          DELETED,
          ONYXKEYS.ONGOING_SESSION_DATA,
          true,
        ),
    ],
  ])('warns about nothing, nor after a restart: %s', async (_, remove) => {
    await remove();
    await settle();

    expect(sentWith(WRITE_COMMANDS.DELETE_SESSION)).toEqual([DELETED]);
    expect(app.getWarning()).toBeUndefined();
    // What makes the restart worth a test: the phone has kept the `null`.
    expect(storedList()).toEqual({[DELETED]: null});

    await launch();

    expect(app.getWarning()).toBeUndefined();
  });

  it('sends a save refused later again at the next launch, and only once', async () => {
    await app.DS.sendSessionDelete(ME, DELETED);
    await settle();
    await haveSaveRefused();

    expect(app.getWarning()).toBe('sessions');
    expect(storedList()).toMatchObject({
      [DELETED]: null,
      [REFUSED]: {sessionId: REFUSED},
    });

    await launch();

    expect(sentWith(WRITE_COMMANDS.UPDATE_SESSION)).toEqual([REFUSED]);
    expect(storedList()).not.toHaveProperty(REFUSED);
    expect(app.getWarning()).toBeUndefined();

    mockXhr.mockClear();
    await launch();

    expect(sentWith(WRITE_COMMANDS.UPDATE_SESSION)).toEqual([]);
    expect(app.getWarning()).toBeUndefined();
  });

  it('keeps warning after a restart while the refused save is still waiting', async () => {
    await app.DS.sendSessionDelete(ME, DELETED);
    await settle();
    await haveSaveRefused();
    await app.Onyx.merge(ONYXKEYS.NETWORK, {isOffline: true});
    await settle();

    await launch();

    expect(sentWith(WRITE_COMMANDS.UPDATE_SESSION)).toEqual([]);
    expect(app.getWarning()).toBe('sessions');
  });
});
