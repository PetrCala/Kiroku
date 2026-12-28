/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds/asserts Onyx directly to model the client's sync state */

/**
 * "Has the app heard from the server since it came to the front?"
 * (`ForegroundSync`), on the real write pipeline: Reconnect and App through the
 * request queue, the middleware and Onyx, with only the HTTP layer stubbed.
 */
import {act, renderHook} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import type {OnyxKey, OnyxUpdate} from 'react-native-onyx';
import useHasSyncedSinceCameToFront from '@hooks/useHasSyncedSinceCameToFront';
import {SIDE_EFFECT_REQUEST_COMMANDS, WRITE_COMMANDS} from '@libs/API/types';
import HttpsError from '@libs/Errors/HttpsError';
import * as ForegroundSync from '@libs/ForegroundSync';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import * as App from '@userActions/App';
import * as OnyxUpdates from '@userActions/OnyxUpdates';
import registerOnyxUpdateManager from '@userActions/OnyxUpdateManager';
import * as PersistedRequests from '@userActions/PersistedRequests';
import * as Reconnect from '@userActions/Reconnect';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';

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

let mockComeToFront: (() => void) | undefined;
jest.mock('@libs/addCameToFrontListener', () => ({
  __esModule: true,
  default: (callback: () => void) => {
    mockComeToFront = callback;
    return () => {
      mockComeToFront = undefined;
    };
  },
}));

jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: 'user-1'}}),
}));

jest.mock('@libs/ActiveClientManager', () => ({
  isClientTheLeader: () => true,
  isReady: () => true,
}));

jest.mock('@libs/Pusher/pusher', () => ({getPusherSocketID: () => ''}));

jest.mock('@react-native-community/netinfo', () =>
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return
  require('@react-native-community/netinfo/jest/netinfo-mock'),
);

jest.mock('@libs/generatePushID', () => ({
  __esModule: true,
  default: () => 'generated-id',
}));

jest.mock('@libs/Navigation/Navigation', () => ({
  navigate: jest.fn(),
  goBack: jest.fn(),
}));

jest.mock('@libs/Localize', () => ({translateLocal: (key: string) => key}));

jest.setTimeout(30000);

const ME = 'user-1';

const nameUpdate = (name: string) =>
  ({
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.USER_DATA_LIST,
    value: {[ME]: {profile: {display_name: name}}},
  }) as OnyxUpdate;

async function settle(): Promise<void> {
  for (let i = 0; i < 12; i++) {
    // eslint-disable-next-line no-await-in-loop -- sequential tick flush
    await new Promise<void>(resolve => {
      setTimeout(resolve, 1);
    });
  }
}

function readOnyx<T>(key: OnyxKey): Promise<T | undefined> {
  return new Promise<T | undefined>(resolve => {
    // eslint-disable-next-line rulesdir/no-onyx-connect, rulesdir/prefer-onyx-connect-in-libs -- test-only Onyx read, outside React
    const connection = Onyx.connect({
      key,
      callback: (value: unknown) => {
        Onyx.disconnect(connection);
        resolve(value as T | undefined);
      },
    });
  });
}

async function setOffline(isOffline: boolean): Promise<void> {
  await Onyx.merge(ONYXKEYS.NETWORK, {isOffline});
  await settle();
}

async function comeToFront(): Promise<void> {
  // The clock has to move for a request from before to be told apart.
  await settle();
  mockComeToFront?.();
}

/** The answers the test holds back, in the order they were asked for. */
let held: Array<{
  command: string;
  data: Record<string, unknown>;
  answer: (response?: Record<string, unknown>) => Promise<void>;
}> = [];

/** From now on every request waits for the test to answer it. */
function holdAnswers() {
  mockXhr.mockImplementation(
    (command: string, data: Record<string, unknown>) =>
      new Promise(resolve => {
        held.push({
          command,
          data,
          answer: async (response = {}) => {
            resolve({jsonCode: 200, onyxData: [], ...response});
            await settle();
          },
        });
      }),
  );
}

const has = () => ForegroundSync.hasSyncedSinceCameToFront();

let unsubscribe: () => void = () => {};

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
  registerOnyxUpdateManager();
});

beforeEach(async () => {
  held = [];
  mockXhr.mockReset();
  mockXhr.mockResolvedValue({jsonCode: 200, onyxData: []});
  SequentialQueue.resetQueue();
  await Onyx.clear();
  await PersistedRequests.clear();
  await Onyx.multiSet({
    [ONYXKEYS.SESSION]: {authToken: 'tok', userID: ME},
    [ONYXKEYS.CREDENTIALS]: {},
    [ONYXKEYS.IS_LOADING_APP]: false,
    [ONYXKEYS.ONYX_UPDATES_LAST_UPDATE_ID_APPLIED_TO_CLIENT]: 5,
  });
  await settle();
  ForegroundSync.markCameToFront();
  unsubscribe = Reconnect.subscribeToReconnect();
});

afterEach(() => {
  unsubscribe();
});

describe('at launch', () => {
  it('is false until app/open has answered', async () => {
    holdAnswers();
    App.openApp();
    await settle();
    expect(has()).toBe(false);

    await held.at(0)?.answer();

    expect(held.at(0)?.command).toBe(WRITE_COMMANDS.OPEN_APP);
    expect(has()).toBe(true);
  });

  it('forgets the sync of the last run', async () => {
    App.openApp();
    await settle();
    expect(await readOnyx(ONYXKEYS.SYNCED_AS_OF)).toEqual(expect.any(Number));

    App.resetBootstrapStateForColdLaunch();
    await settle();

    expect(await readOnyx(ONYXKEYS.SYNCED_AS_OF)).toBeUndefined();
    expect(has()).toBe(false);
  });
});

describe('on a return to the front', () => {
  beforeEach(async () => {
    App.openApp();
    await settle();
    expect(has()).toBe(true);
    mockXhr.mockClear();
    holdAnswers();
  });

  it('starts over, and is true again with the data of the catch-up', async () => {
    await comeToFront();
    expect(has()).toBe(false);
    await settle();
    expect(has()).toBe(false);

    await held.at(0)?.answer({
      onyxData: [nameUpdate('Renamed elsewhere')],
      lastUpdateID: 6,
    });

    expect(held.at(0)?.command).toBe(WRITE_COMMANDS.RECONNECT_APP);
    expect(has()).toBe(true);
    expect(await readOnyx(ONYXKEYS.USER_DATA_LIST)).toEqual({
      [ME]: {profile: {display_name: 'Renamed elsewhere'}},
    });
  });

  it('does not count the answer to a request from before the return', async () => {
    App.reconnectApp(5);
    await settle();
    await comeToFront();
    await settle();

    // Asked before, answered after.
    await held.at(0)?.answer();
    expect(has()).toBe(false);

    await held.at(1)?.answer();
    expect(has()).toBe(true);
  });

  it('stays false without a connection, until the connection is back', async () => {
    await setOffline(true);
    await comeToFront();
    await settle();
    expect(held).toHaveLength(0);
    expect(has()).toBe(false);

    await setOffline(false);
    await held.at(0)?.answer();

    expect(has()).toBe(true);
  });

  it('stays false when the catch-up is refused', async () => {
    mockXhr.mockRejectedValue(
      new HttpsError({message: 'Bad Request', status: '400'}),
    );

    await comeToFront();
    await settle();

    expect(PersistedRequests.getAll()).toHaveLength(0);
    expect(has()).toBe(false);
  });

  it('stays false when the answer is an error', async () => {
    await comeToFront();
    await settle();
    await held.at(0)?.answer({jsonCode: 500});

    expect(has()).toBe(false);
  });

  it('does not take the time from before for a new one when the clock was set back', async () => {
    const now = Date.now();
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now - 3600 * 1000);
    try {
      mockComeToFront?.();
      expect(has()).toBe(false);
    } finally {
      clock.mockRestore();
    }
  });

  it('waits when the answer comes in while a gap in the updates is being filled', async () => {
    await comeToFront();
    await settle();
    const [catchUp] = held;

    // A push shows that the client is missing updates 6 to 8: the queue stops
    // until they are here.
    OnyxUpdates.saveUpdateInformation({
      type: CONST.ONYX_UPDATE_TYPES.PUSHER,
      lastUpdateID: 9,
      previousUpdateID: 8,
      updates: [{eventType: 'onyxApiUpdate', data: [nameUpdate('Newest')]}],
    });
    await settle();
    const missing = held.find(
      ({command}) =>
        command === SIDE_EFFECT_REQUEST_COMMANDS.GET_MISSING_ONYX_MESSAGES,
    );
    expect(missing).toBeDefined();

    await catchUp.answer();
    expect(has()).toBe(false);

    await missing?.answer({onyxData: [nameUpdate('Missed')], lastUpdateID: 8});
    expect(has()).toBe(true);
  });

  it('does not count the missing updates themselves: they are a range, not all there is', async () => {
    const before = await readOnyx(ONYXKEYS.SYNCED_AS_OF);
    await settle();

    App.getMissingOnyxUpdates(5, 8);
    await settle();
    await held.at(0)?.answer({lastUpdateID: 8});

    expect(held.at(0)?.command).toBe(
      SIDE_EFFECT_REQUEST_COMMANDS.GET_MISSING_ONYX_MESSAGES,
    );
    expect(await readOnyx(ONYXKEYS.SYNCED_AS_OF)).toBe(before);
  });

  it('tells its followers, the hook among them', async () => {
    const {result} = renderHook(() => useHasSyncedSinceCameToFront());
    expect(result.current).toBe(true);

    await act(comeToFront);
    expect(result.current).toBe(false);

    await act(async () => {
      await settle();
      await held.at(0)?.answer();
    });
    expect(result.current).toBe(true);
  });
});

it('counts the returns, also a second one without an answer in between', async () => {
  const before = ForegroundSync.getReturnCount();
  const heard: Array<[number, boolean]> = [];
  await comeToFront();
  const stop = ForegroundSync.subscribe(() => {
    heard.push([
      ForegroundSync.getReturnCount(),
      ForegroundSync.hasSyncedSinceCameToFront(),
    ]);
  });
  await comeToFront();
  stop();

  // Already counted by the time the listeners hear of it.
  expect(heard).toContainEqual([before + 2, false]);
  expect(ForegroundSync.getReturnCount()).toBe(before + 2);
});

describe('on a return while OpenApp is loading', () => {
  beforeEach(async () => {
    holdAnswers();
    App.openApp();
    await settle();
    await comeToFront();
    await settle();
  });

  it('catches up once OpenApp is done, from where OpenApp got to', async () => {
    expect(held.map(({command}) => command)).toEqual([WRITE_COMMANDS.OPEN_APP]);

    await held.at(0)?.answer({lastUpdateID: 8});
    // OpenApp was asked before the return.
    expect(has()).toBe(false);
    expect(held.map(({command}) => command)).toEqual([
      WRITE_COMMANDS.OPEN_APP,
      WRITE_COMMANDS.RECONNECT_APP,
    ]);
    expect(held.at(1)?.data.updateIDFrom).toBe(8);

    await held.at(1)?.answer();
    expect(has()).toBe(true);
    // Once is enough.
    expect(held).toHaveLength(2);
  });

  it('does not after a sign-out', async () => {
    unsubscribe();
    await held.at(0)?.answer({lastUpdateID: 8});

    expect(held).toHaveLength(1);
  });
});
