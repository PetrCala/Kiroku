/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by the real shapes */
/* eslint-disable rulesdir/no-api-in-views -- the test sends a write through the real API layer, it is not a view */
/* eslint-disable rulesdir/prefer-actions-set-data -- test-only setup of the state the sync code reads */

/**
 * What the sync code writes into the Crashlytics trail, through the real queue
 * with only the HTTP layer stubbed. The writes carry drinking data and typed
 * text on purpose: none of it may get into the trail or its non-fatals.
 *
 * That is all this proves, not that none of it reaches Crashlytics. A refused
 * request also trips the network-error alert in `Middleware/Logging`, which
 * sends the server's message there (the mocked one holds the same text). The
 * checks filter that alert out.
 */
import Onyx from 'react-native-onyx';
import * as API from '@libs/API';
import {WRITE_COMMANDS} from '@libs/API/types';
import HttpsError from '@libs/Errors/HttpsError';
import FirebaseCrashlytics from '@libs/Firebase/FirebaseCrashlytics';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import * as App from '@userActions/App';
import {reportABug} from '@userActions/Feedback';
import * as OnyxUpdates from '@userActions/OnyxUpdates';
import * as PersistedRequests from '@userActions/PersistedRequests';
import {subscribeToReconnect} from '@userActions/Reconnect';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';

// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

jest.mock('@libs/Firebase/FirebaseCrashlytics', () => ({
  __esModule: true,
  default: {logBreadcrumb: jest.fn(), recordNonFatal: jest.fn()},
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

jest.mock('@libs/generatePushID', () => ({
  __esModule: true,
  default: () => 'generated-id',
}));

jest.mock('@libs/Navigation/Navigation', () => ({
  navigate: jest.fn(),
  goBack: jest.fn(),
}));

jest.mock('@libs/Localize', () => ({translateLocal: (key: string) => key}));

jest.mock('@libs/getSubmissionContext', () => ({
  __esModule: true,
  default: () => ({appVersion: '1.0.0'}),
}));

jest.mock('@userActions/App', () => ({reconnectApp: jest.fn()}));

const mockReconnect: Record<string, () => void> = {};
jest.mock('@libs/NetworkConnection', () => ({
  __esModule: true,
  default: {
    recheckNetworkConnection: () => {},
    onReconnect: (callback: () => void) => {
      mockReconnect.realtime = callback;
      return () => {};
    },
  },
}));
jest.mock('@libs/AppStateMonitor', () => ({
  __esModule: true,
  default: {
    addBecameActiveListener: (callback: () => void) => {
      mockReconnect.foreground = callback;
      return () => {};
    },
  },
}));

const logBreadcrumb = FirebaseCrashlytics.logBreadcrumb as jest.Mock;
const recordNonFatal = FirebaseCrashlytics.recordNonFatal as jest.Mock;

const SECRET = 'seven beers at home';

const trail = (): unknown[] => logBreadcrumb.mock.calls.flat();

// Alerts from elsewhere in the request chain also record non-fatals, with their
// own contents. They are not part of the trail.
const trailNonFatals = (): unknown[][] =>
  (recordNonFatal.mock.calls as unknown[][]).filter(([name]) =>
    String(name).startsWith('[Trail]'),
  );

function sendWrite(): void {
  API.write(WRITE_COMMANDS.UPDATE_SESSION, {
    sessionID: 'session-id',
    session: {note: SECRET},
  } as never);
}

const refuse = (status: string) => () =>
  Promise.reject(new HttpsError({message: SECRET, status}));

async function settle(): Promise<void> {
  for (let i = 0; i < 20; i++) {
    // eslint-disable-next-line no-await-in-loop -- sequential tick flush
    await new Promise<void>(resolve => {
      setTimeout(resolve, 0);
    });
  }
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  mockXhr.mockReset();
  mockXhr.mockImplementation(() => Promise.resolve({jsonCode: 200}));
  SequentialQueue.resetQueue();
  PersistedRequests.clear();
  await Onyx.clear();
  await settle();
  logBreadcrumb.mockClear();
  recordNonFatal.mockClear();
});

afterEach(() => {
  // Nothing a test sent or received may show up in the trail or its non-fatals.
  // Other non-fatals are not checked (see the top of the file).
  const reported = JSON.stringify([logBreadcrumb.mock.calls, trailNonFatals()]);
  expect(reported).not.toContain(SECRET);
  expect(reported).not.toContain('session-id');
  jest.restoreAllMocks();
});

describe('the request queue', () => {
  it('notes a write going out and its answer', async () => {
    sendWrite();
    await settle();

    expect(trail()).toEqual([
      '[Trail] request_sent command=UpdateSession',
      '[Trail] request_answered command=UpdateSession status=200',
    ]);
    expect(trailNonFatals()).toEqual([]);
  });

  it('records a write the server rejected', async () => {
    mockXhr.mockImplementation(refuse('400'));

    sendWrite();
    await settle();

    expect(trail()).toEqual([
      '[Trail] request_sent command=UpdateSession',
      '[Trail] request_rejected command=UpdateSession status=400',
    ]);
    expect(trailNonFatals()).toEqual([
      [
        '[Trail] Write rejected by the server',
        {command: 'UpdateSession', status: '400'},
      ],
    ]);
  });

  it('notes a write that used up its retries and stays queued', async () => {
    mockXhr.mockImplementation(refuse('503'));
    jest
      .spyOn(SequentialQueue.sequentialQueueRequestThrottle, 'sleep')
      .mockRejectedValue(undefined);

    sendWrite();
    await settle();

    expect(trail()).toEqual([
      '[Trail] request_sent command=UpdateSession',
      '[Trail] queue_stalled command=UpdateSession status=503',
    ]);
    expect(PersistedRequests.getAll()).toHaveLength(1);
    expect(trailNonFatals()).toEqual([]);
  });
});

describe('a filed bug report', () => {
  it('sends a non-fatal with none of the report in it', async () => {
    mockXhr.mockImplementation(refuse('503'));
    jest
      .spyOn(SequentialQueue.sequentialQueueRequestThrottle, 'sleep')
      .mockRejectedValue(undefined);

    reportABug(SECRET);
    await settle();

    expect(mockXhr).toHaveBeenCalledWith(
      'ReportBug',
      expect.objectContaining({text: SECRET}),
    );
    expect(trail()).toContain('[Trail] bug_report');
    expect(trailNonFatals()).toEqual([['[Trail] Bug report filed']]);
  });
});

describe('the update flow', () => {
  it('notes an answer skipped as already applied', async () => {
    await Onyx.set(ONYXKEYS.ONYX_UPDATES_LAST_UPDATE_ID_APPLIED_TO_CLIENT, 10);
    await settle();

    await OnyxUpdates.apply({
      type: CONST.ONYX_UPDATE_TYPES.HTTPS,
      lastUpdateID: 9,
      previousUpdateID: 8,
      request: {command: WRITE_COMMANDS.UPDATE_SESSION, data: {note: SECRET}},
      response: {jsonCode: 200, onyxData: []},
    });

    expect(trail()).toEqual(['[Trail] update_skipped command=UpdateSession']);
  });

  it('notes a gap, with the command when an answer found it', () => {
    OnyxUpdates.saveUpdateInformation({
      type: CONST.ONYX_UPDATE_TYPES.HTTPS,
      lastUpdateID: 20,
      previousUpdateID: 19,
      request: {command: WRITE_COMMANDS.UPDATE_SESSION, data: {note: SECRET}},
      response: {jsonCode: 200},
    });
    OnyxUpdates.saveUpdateInformation({
      type: CONST.ONYX_UPDATE_TYPES.PUSHER,
      lastUpdateID: 21,
      previousUpdateID: 20,
      updates: [],
    });

    expect(trail()).toEqual([
      '[Trail] update_gap command=UpdateSession',
      '[Trail] update_gap',
    ]);
  });
});

describe('a reconnect catch-up', () => {
  it('notes what set it off', async () => {
    const unsubscribe = subscribeToReconnect();

    await Onyx.merge(ONYXKEYS.NETWORK, {isOffline: true});
    await Onyx.merge(ONYXKEYS.NETWORK, {isOffline: false});
    await settle();
    mockReconnect.realtime();
    mockReconnect.foreground();

    expect(trail()).toEqual([
      '[Trail] reconnect_catch_up reason=connectivity_resumed',
      '[Trail] reconnect_catch_up reason=realtime_or_auth_reconnected',
      '[Trail] reconnect_catch_up reason=foreground',
    ]);
    expect(App.reconnectApp).toHaveBeenCalledTimes(3);
    unsubscribe();
  });
});
