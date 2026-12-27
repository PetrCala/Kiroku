/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test sets what the device holds directly */

/**
 * The app was killed with drinks still to send, and the session was ended on
 * another device. After the restart it has to wait for the drinks, whatever
 * order storage hands its keys over in.
 *
 * A restart is `jest.resetModules`: every module, Onyx included, starts again
 * with empty memory, on top of what storage holds.
 */
import type OnyxModule from 'react-native-onyx';
import type {OnyxKey} from 'react-native-onyx';
import StorageMock from 'react-native-onyx/dist/storage/__mocks__';
import {WRITE_COMMANDS} from '@libs/API/types';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession} from '@src/types/onyx';
import type {SessionEntry} from '@src/types/onyx/SessionEntries';
import {storeLikeNative} from '../utils/nativeStorage';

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

jest.mock('@libs/FeatureFlags', () => ({
  isEnabled: (flag: string) =>
    ['SESSION_OPS', 'SESSIONS_V2_SCHEMA'].includes(flag),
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

const UID = 'user-1';
const SESSION_ID = '-Nlive';

const drink = (ts: number): SessionEntry => ({
  ts,
  key: 'beer',
  count: 1,
  source: 'phone',
  author_uid: UID,
  target_uid: UID,
  created_at: ts,
});

const live: DrinkingSession = {
  id: SESSION_ID,
  start_time: 1000,
  end_time: 1000,
  type: CONST.SESSION.TYPES.LIVE,
  ongoing: true,
  schema_version: CONST.SESSION.SCHEMA_VERSION,
  blackout: false,
  note: '',
  timezone: 'Europe/Prague',
  entries: {'-Nsent': drink(2000), '-Nwaiting': drink(3000)},
};

const waitingOp = {
  command: WRITE_COMMANDS.SESSION_OP,
  data: {
    opId: 'op-1',
    sessionId: SESSION_ID,
    type: CONST.SESSION_OP.TYPE.ADD_ENTRY,
    payload: {entryId: '-Nwaiting', key: 'beer', count: 1, ts: 3000},
    idempotencyKey: 'op-1',
  },
};

async function settle(): Promise<void> {
  for (let i = 0; i < 12; i++) {
    // eslint-disable-next-line no-await-in-loop -- sequential tick flush
    await new Promise<void>(resolve => {
      setTimeout(resolve, 1);
    });
  }
}

let Onyx: typeof OnyxModule;

/** What a launch loads, with empty memory, on top of what storage holds. */
async function launch(stored: Partial<Record<OnyxKey, unknown>>) {
  StorageMock.setMockStore(stored);
  jest.resetModules();
  Onyx = require<{default: typeof OnyxModule}>('react-native-onyx').default;
  require('@userActions/DrinkingSession');
  Onyx.init({keys: ONYXKEYS});
  await settle();
}

function getStored<T>(key: OnyxKey): T | undefined {
  return StorageMock.getMockStore()[key] as T | undefined;
}

const getLive = () =>
  getStored<DrinkingSession | null>(ONYXKEYS.ONGOING_SESSION_DATA) ?? undefined;

/** Storage hands `key` over only when the returned function is called. */
function readLast(key: OnyxKey): () => void {
  let release: () => void = () => {};
  const gate = new Promise<void>(resolve => {
    release = resolve;
  });
  const read = jest.mocked(StorageMock.getItem).getMockImplementation();
  jest.mocked(StorageMock.getItem).mockImplementation(async asked => {
    if (asked === key) {
      await gate;
    }
    return read?.(asked);
  });
  return release;
}

const realGetItem = jest.mocked(StorageMock.getItem).getMockImplementation();

beforeAll(storeLikeNative);

beforeEach(() => {
  mockXhr.mockReset();
  mockXhr.mockResolvedValue({jsonCode: 200, onyxData: []});
  if (realGetItem) {
    jest.mocked(StorageMock.getItem).mockImplementation(realGetItem);
  }
});

it('waits for the queue an earlier run left before it takes the live session away', async () => {
  // The server has the drink already and said so in a push; only the answer to
  // the write never came. The write is still in the queue, to be sent again.
  const releaseQueue = readLast(ONYXKEYS.PERSISTED_REQUESTS);
  await launch({
    [ONYXKEYS.NETWORK]: {isOffline: true},
    [ONYXKEYS.ONGOING_SESSION_DATA]: live,
    [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {
      [UID]: {[SESSION_ID]: {...live, ongoing: false, end_time: 4000}},
    },
    [ONYXKEYS.PERSISTED_REQUESTS]: [waitingOp],
  });
  expect(getLive()?.ongoing).toBe(true);

  releaseQueue();
  await settle();
  expect(getLive()?.ongoing).toBe(true);
  expect(getStored(ONYXKEYS.PERSISTED_REQUESTS)).toHaveLength(1);

  await Onyx.merge(ONYXKEYS.NETWORK, {isOffline: false});
  await settle();
  const SequentialQueue = require<{
    flush: () => void;
  }>('@libs/Network/SequentialQueue');
  SequentialQueue.flush();
  await settle();

  expect(mockXhr).toHaveBeenCalledTimes(1);
  expect(getLive()).toBeUndefined();
});

it('keeps the live session when a drink in it never made it into the queue', async () => {
  await launch({
    [ONYXKEYS.NETWORK]: {isOffline: true},
    [ONYXKEYS.ONGOING_SESSION_DATA]: live,
    [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {
      [UID]: {
        [SESSION_ID]: {
          ...live,
          ongoing: false,
          end_time: 4000,
          entries: {'-Nsent': drink(2000)},
        },
      },
    },
  });

  expect(Object.keys(getLive()?.entries ?? {})).toEqual([
    '-Nsent',
    '-Nwaiting',
  ]);
});

it('takes an ended session away at launch, offline too, when nothing of it is waiting', async () => {
  await launch({
    [ONYXKEYS.NETWORK]: {isOffline: true},
    [ONYXKEYS.ONGOING_SESSION_DATA]: live,
    [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {
      [UID]: {[SESSION_ID]: {...live, ongoing: false, end_time: 4000}},
    },
  });

  expect(getLive()).toBeUndefined();
});
