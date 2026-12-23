/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) and RTDB-shaped fields are dictated elsewhere */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds and reads Onyx directly */

/**
 * What the privacy and safety actions leave in Onyx for the screens to render,
 * through the real write pipeline (API.write -> SequentialQueue ->
 * PersistedRequests -> middleware) against real Onyx, with only HTTP stubbed.
 * `API.write` never reports a refusal to its caller, so this is the only place
 * the outcome can be seen.
 */
import Onyx from 'react-native-onyx';
import type {OnyxKey} from 'react-native-onyx';
import * as Block from '@userActions/Block';
import * as OnyxUpdates from '@userActions/OnyxUpdates';
import * as PersistedRequests from '@userActions/PersistedRequests';
import * as Privacy from '@userActions/Privacy';
import * as Report from '@userActions/Report';
import * as SessionLocations from '@userActions/SessionLocations';
import HttpsError from '@libs/Errors/HttpsError';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import {SIDE_EFFECT_REQUEST_COMMANDS, WRITE_COMMANDS} from '@libs/API/types';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DataVisibility,
  FriendsMetadata,
  Preferences,
  PrivacyMetadata,
} from '@src/types/onyx';
import type {Errors} from '@src/types/onyx/OnyxCommon';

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

// A failed request triggers a connectivity recheck.
jest.mock('@react-native-community/netinfo', () =>
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return
  require('@react-native-community/netinfo/jest/netinfo-mock'),
);

// Location capture is not under test, and its native modules don't load here.
jest.mock('@libs/Permissions/checkPermission', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@libs/getCurrentLocation', () => ({
  __esModule: true,
  default: jest.fn(),
}));

const ME = 'user-1';
const OTHER = 'friend-2';
const {ADD, UPDATE, DELETE} = CONST.RED_BRICK_ROAD_PENDING_ACTION;

function accept() {
  mockXhr.mockImplementation(() =>
    Promise.resolve({jsonCode: 200, onyxData: []}),
  );
}

function refuse() {
  mockXhr.mockImplementation(() =>
    Promise.reject(new HttpsError({message: 'Forbidden', status: '403'})),
  );
}

// Flush microtasks and a few macrotask ticks so real Onyx writes and the
// SequentialQueue settle (jsdom lacks setImmediate, so avoid it).
async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise<void>(resolve => {
      setTimeout(resolve, 0);
    });
  }
}

async function goOffline() {
  await Onyx.merge(ONYXKEYS.NETWORK, {isOffline: true});
  await settle();
}

async function goOnline() {
  await Onyx.merge(ONYXKEYS.NETWORK, {isOffline: false});
  await settle();
}

function readOnyx<T>(key: OnyxKey): Promise<T | undefined> {
  return new Promise<T | undefined>(resolve => {
    // eslint-disable-next-line rulesdir/no-onyx-connect, rulesdir/prefer-onyx-connect-in-libs -- test-only Onyx read; useOnyx() requires a React render this test doesn't have
    const connection = Onyx.connect({
      key,
      callback: (value: unknown) => {
        Onyx.disconnect(connection);
        resolve(value as T | undefined);
      },
    });
  });
}

const visibility = () => readOnyx<DataVisibility>(ONYXKEYS.DATA_VISIBILITY);
const preferences = () => readOnyx<Preferences>(ONYXKEYS.PREFERENCES);
const metadata = () => readOnyx<PrivacyMetadata>(ONYXKEYS.PRIVACY_METADATA);
const errorCount = (errors: Errors | null | undefined) =>
  Object.keys(errors ?? {}).length;
/** As the screens do: with what the metadata says about the setting. */
async function hideFromAll(hidden: boolean) {
  Privacy.setHideFromAllFriends(hidden, (await metadata())?.hideFromAll);
  await settle();
}
async function hideFromFriend(hidden: boolean) {
  Privacy.setFriendDataHidden(
    OTHER,
    hidden,
    (await metadata())?.hiddenFrom?.[OTHER],
  );
  await settle();
}

async function shareUsage(isEnabled: boolean) {
  Privacy.setUsageDataEnabled(isEnabled, (await metadata())?.usageData);
  await settle();
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  mockXhr.mockReset();
  accept();
  SequentialQueue.resetQueue();
  await Onyx.clear();
  await Onyx.multiSet({
    [ONYXKEYS.SESSION]: {authToken: 'tok'},
    [ONYXKEYS.CREDENTIALS]: {},
  });
  await goOnline();
});

describe('hide my data from all friends', () => {
  it('shows the new value as pending while offline, then as settled', async () => {
    await goOffline();
    await hideFromAll(true);

    expect((await visibility())?.hide_from_all).toBe(true);
    expect((await metadata())?.hideFromAll?.pendingAction).toBe(UPDATE);

    await goOnline();

    expect((await visibility())?.hide_from_all).toBe(true);
    expect((await metadata())?.hideFromAll?.pendingAction).toBeUndefined();
    expect(errorCount((await metadata())?.hideFromAll?.errors)).toBe(0);
  });

  it('keeps the pending value when a read lands without it', async () => {
    await goOffline();
    await hideFromAll(true);

    await OnyxUpdates.apply({
      type: CONST.ONYX_UPDATE_TYPES.HTTPS,
      lastUpdateID: 0,
      previousUpdateID: 0,
      request: {
        command: SIDE_EFFECT_REQUEST_COMMANDS.RECONNECT_APP,
        data: {
          apiRequestType: CONST.API_REQUEST_TYPE.MAKE_REQUEST_WITH_SIDE_EFFECTS,
        },
      },
      response: {
        jsonCode: 200,
        onyxData: [
          {
            onyxMethod: Onyx.METHOD.SET,
            key: ONYXKEYS.DATA_VISIBILITY,
            value: null,
          },
        ],
      },
    });
    await settle();

    expect((await visibility())?.hide_from_all).toBe(true);
  });

  it('puts the value back and says why when the server refuses', async () => {
    refuse();
    await hideFromAll(true);

    expect((await visibility())?.hide_from_all).toBeUndefined();
    expect((await metadata())?.hideFromAll?.pendingAction).toBeUndefined();
    expect(errorCount((await metadata())?.hideFromAll?.errors)).toBe(1);

    Privacy.clearHideFromAllError();
    await settle();

    expect(errorCount((await metadata())?.hideFromAll?.errors)).toBe(0);
  });

  it('goes back to the first value when two queued changes are refused', async () => {
    refuse();
    await goOffline();
    await hideFromAll(true);
    await hideFromAll(false);

    await goOnline();

    expect(PersistedRequests.getAll()).toHaveLength(0);
    expect((await visibility())?.hide_from_all).toBeUndefined();
  });
});

describe('hide my data from one friend', () => {
  it('changes that friend only', async () => {
    await Onyx.merge(ONYXKEYS.DATA_VISIBILITY, {
      hidden_from: {'friend-3': true},
    });
    await goOffline();
    await hideFromFriend(true);

    expect((await visibility())?.hidden_from).toEqual({
      'friend-3': true,
      [OTHER]: true,
    });
    expect((await metadata())?.hiddenFrom?.[OTHER]?.pendingAction).toBe(UPDATE);
  });

  it('keeps them hidden when a refused "show" comes back', async () => {
    await Onyx.merge(ONYXKEYS.DATA_VISIBILITY, {hidden_from: {[OTHER]: true}});
    await settle();
    refuse();
    await hideFromFriend(false);

    expect((await visibility())?.hidden_from?.[OTHER]).toBe(true);
    expect(errorCount((await metadata())?.hiddenFrom?.[OTHER]?.errors)).toBe(1);
  });
});

// The same way out as above, for a setting that lives in the preferences.
describe('share how you use Kiroku', () => {
  const isShared = async () => (await preferences())?.usage_data_enabled;

  it('sends its own setting only, and leaves the others alone', async () => {
    await Onyx.merge(ONYXKEYS.PREFERENCES, {crash_reporting_enabled: false});
    await shareUsage(true);

    const [command, data] = mockXhr.mock.calls[0] as [
      string,
      Record<string, unknown>,
    ];
    expect(command).toBe(WRITE_COMMANDS.UPDATE_PREFERENCES);
    expect(data).toMatchObject({usage_data_enabled: true});
    expect(data).not.toHaveProperty('crash_reporting_enabled');
    expect(await preferences()).toMatchObject({
      crash_reporting_enabled: false,
      usage_data_enabled: true,
    });
    expect((await metadata())?.usageData?.pendingAction).toBeUndefined();
  });

  it.each([
    ['yes', false, true],
    ['no', true, false],
  ])(
    'puts a refused %s back and says why',
    async (_, valueBefore, valueAsked) => {
      await Onyx.merge(ONYXKEYS.PREFERENCES, {usage_data_enabled: valueBefore});
      await goOffline();
      await shareUsage(valueAsked);
      expect(await isShared()).toBe(valueAsked);
      expect((await metadata())?.usageData?.pendingAction).toBe(UPDATE);

      refuse();
      await goOnline();
      expect(await isShared()).toBe(valueBefore);
      expect((await metadata())?.usageData?.pendingAction).toBeUndefined();
      expect(errorCount((await metadata())?.usageData?.errors)).toBe(1);

      Privacy.clearUsageDataError();
      await settle();
      expect(errorCount((await metadata())?.usageData?.errors)).toBe(0);
    },
  );

  it('goes back to the first value when two queued changes are refused', async () => {
    await Onyx.merge(ONYXKEYS.PREFERENCES, {usage_data_enabled: true});
    refuse();
    await goOffline();
    await shareUsage(false);
    await shareUsage(true);
    await goOnline();

    expect(PersistedRequests.getAll()).toHaveLength(0);
    expect(await isShared()).toBe(true);
  });

  it('keeps a queued no when a read lands with the old yes', async () => {
    await Onyx.merge(ONYXKEYS.PREFERENCES, {usage_data_enabled: true});
    await goOffline();
    await shareUsage(false);
    await OnyxUpdates.apply({
      type: CONST.ONYX_UPDATE_TYPES.HTTPS,
      lastUpdateID: 0,
      previousUpdateID: 0,
      request: {
        command: SIDE_EFFECT_REQUEST_COMMANDS.RECONNECT_APP,
        data: {
          apiRequestType: CONST.API_REQUEST_TYPE.MAKE_REQUEST_WITH_SIDE_EFFECTS,
        },
      },
      response: {
        jsonCode: 200,
        onyxData: [
          {
            onyxMethod: Onyx.METHOD.SET,
            key: ONYXKEYS.PREFERENCES,
            value: {usage_data_enabled: true},
          },
        ],
      },
    });
    await settle();

    expect(await isShared()).toBe(false);
  });
});

describe('clear location history', () => {
  it('is pending while offline and confirmed only once the server answers', async () => {
    await goOffline();
    SessionLocations.purgeAll();
    await settle();

    expect((await metadata())?.locationPurge?.pendingAction).toBe(UPDATE);
    expect((await metadata())?.locationPurge?.isConfirmed).toBeUndefined();

    await goOnline();

    expect((await metadata())?.locationPurge?.pendingAction).toBeUndefined();
    expect((await metadata())?.locationPurge?.isConfirmed).toBe(true);

    SessionLocations.forgetPurgeConfirmation();
    await settle();

    expect((await metadata())?.locationPurge?.isConfirmed).toBeUndefined();
  });

  it('is never confirmed when the server refuses', async () => {
    refuse();
    SessionLocations.purgeAll();
    await settle();

    expect((await metadata())?.locationPurge?.isConfirmed).toBeUndefined();
    expect(errorCount((await metadata())?.locationPurge?.errors)).toBe(1);
  });
});

describe('report', () => {
  const report = async () => (await metadata())?.reports?.[OTHER];

  it('is confirmed only once the server answers', async () => {
    await goOffline();
    Report.reportUser(OTHER, CONST.REPORT.REASON.HARASSMENT);
    await settle();

    expect((await report())?.pendingAction).toBe(ADD);
    expect((await report())?.isConfirmed).toBeUndefined();

    await goOnline();

    expect((await report())?.isConfirmed).toBe(true);
  });

  it('keeps the refusal until it is dismissed or another report is made', async () => {
    refuse();
    Report.reportUser(OTHER, CONST.REPORT.REASON.HARASSMENT);
    await settle();

    expect((await report())?.isConfirmed).toBeUndefined();
    expect(errorCount((await report())?.errors)).toBe(1);

    Report.forgetReportOutcome(OTHER);
    await settle();

    expect(errorCount((await report())?.errors)).toBe(0);
  });
});

describe('unblock', () => {
  const blocked = async () =>
    (
      await readOnyx<Record<string, {blocked?: Record<string, boolean>}>>(
        ONYXKEYS.USER_DATA_LIST,
      )
    )?.[ME]?.blocked;
  const rowState = async () =>
    (await readOnyx<FriendsMetadata>(ONYXKEYS.FRIENDS_METADATA))?.[OTHER];

  beforeEach(async () => {
    await Onyx.merge(ONYXKEYS.USER_DATA_LIST, {
      [ME]: {blocked: {[OTHER]: true}},
    });
    await settle();
  });

  it('keeps the person listed as pending until the server confirms', async () => {
    await goOffline();
    Block.unblockUser(OTHER);
    await settle();

    expect((await blocked())?.[OTHER]).toBe(true);
    expect((await rowState())?.pendingAction).toBe(DELETE);

    await goOnline();

    expect(mockXhr).toHaveBeenCalledWith(
      WRITE_COMMANDS.UNBLOCK_USER,
      expect.objectContaining({otherUserId: OTHER}),
    );
    expect((await blocked())?.[OTHER]).toBeUndefined();
    expect(await rowState()).toBeUndefined();
  });

  it('keeps the person blocked and says why when the server refuses', async () => {
    refuse();
    Block.unblockUser(OTHER);
    await settle();

    expect((await blocked())?.[OTHER]).toBe(true);
    expect(errorCount((await rowState())?.errors)).toBe(1);
  });
});
