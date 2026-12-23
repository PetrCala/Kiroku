/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model the device */

/**
 * What was turned off without a connection stays off after signing out and in
 * again, although sign-out empties the request queue. On the real pipeline
 * (actions, API, queue, Onyx, sign-out's clear), with a small server behind the
 * stubbed HTTP layer.
 */
import {act, render, renderHook} from '@testing-library/react-native';
import type {RenderHookResult} from '@testing-library/react-native';
import {createHash} from 'crypto';
import React from 'react';
import Onyx from 'react-native-onyx';
import NearbyManager from '@components/Nearby/NearbyManager';
import useNearbyFriends from '@hooks/useNearbyFriends';
import {SIDE_EFFECT_REQUEST_COMMANDS, WRITE_COMMANDS} from '@libs/API/types';
import HttpsError from '@libs/Errors/HttpsError';
import * as Nearby from '@userActions/Nearby';
import * as PersistedRequests from '@userActions/PersistedRequests';
import * as Session from '@userActions/Session';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {NearbyOwedTurnOffs} from '@src/types/onyx';

// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

// `cleanupSession` reaches App.ts, which listens to AppState at module load.
jest.mock('react-native', () => {
  const ReactNative =
    jest.requireActual<Record<PropertyKey, unknown>>('react-native');
  return new Proxy(ReactNative, {
    get: (target, prop) =>
      prop === 'AppState'
        ? {addEventListener: jest.fn(() => ({remove: jest.fn()}))}
        : target[prop],
  });
});

const mockXhr = jest.fn();
jest.mock('@libs/HttpUtils', () => ({
  __esModule: true,
  default: {
    xhr: (command: string, data: Record<string, unknown>): Promise<unknown> =>
      mockXhr(command, data) as Promise<unknown>,
    cancelPendingRequests: jest.fn(),
    cancelRequests: jest.fn(),
  },
}));

let mockUserID: string | undefined;
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({
    currentUser: mockUserID ? {uid: mockUserID} : null,
  }),
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({
    auth: {currentUser: mockUserID ? {uid: mockUserID} : null},
  }),
}));
jest.mock('@libs/ActiveClientManager', () => ({
  isClientTheLeader: () => true,
  isReady: () => true,
}));
jest.mock('@libs/Pusher/pusher', () => ({
  getPusherSocketID: () => '',
  disconnect: jest.fn(),
}));
jest.mock('@react-native-community/netinfo', () =>
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return
  require('@react-native-community/netinfo/jest/netinfo-mock'),
);
jest.mock('@libs/Navigation/Navigation', () => ({
  navigate: jest.fn(),
  setParams: jest.fn(),
  isNavigationReady: () => Promise.resolve(),
}));
jest.mock('@libs/Navigation/navigationRef', () => ({current: null}));
// Reaches the purchases SDK, which needs its native module.
jest.mock('@userActions/Subscriptions', () => ({forget: jest.fn()}));
jest.mock('@userActions/Session/clearCache', () => ({
  __esModule: true,
  default: () => Promise.resolve(),
}));
jest.mock('@userActions/Timing', () => ({
  __esModule: true,
  default: {clearData: jest.fn()},
}));
jest.mock('@libs/generatePushID', () => ({
  __esModule: true,
  default: () => 'generated-id',
}));

const mockUserData = {friends: {kuba: true, eva: true}};
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => mockUserData,
}));

let mockIsOffline = false;
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: mockIsOffline}),
}));
jest.mock('@hooks/useIsAppVisible', () => ({
  __esModule: true,
  default: () => true,
}));
jest.mock('@libs/Visibility', () => ({
  __esModule: true,
  default: {isVisible: () => true, onVisibilityChange: () => () => {}},
}));
jest.mock('@hooks/useNearbyFriendsEnabled', () => ({
  __esModule: true,
  default: () => true,
}));
jest.mock('@libs/Nearby/isNearbyFriendsEnabled', () => ({
  __esModule: true,
  default: () => true,
}));
jest.mock('@userActions/Device', () => ({
  getDeviceID: () => Promise.resolve('phone'),
}));
jest.mock('@libs/Permissions/getLocationAccess', () => ({
  __esModule: true,
  default: () => Promise.resolve('precise'),
}));
jest.mock('@libs/Nearby/getNearbyCell', () => ({
  __esModule: true,
  default: () =>
    Promise.resolve({status: 'ok', cell: {z: 15, x: 17696, y: 11100}}),
}));

jest.setTimeout(30000);

const hashOf = (deviceID: string) =>
  createHash('sha256').update(deviceID).digest('hex');

const {UPDATE_NEARBY_SETTINGS} = WRITE_COMMANDS;
const {SEND_NEARBY_PING} = SIDE_EFFECT_REQUEST_COMMANDS;

type ServerPreferences = {
  nearby_enabled?: boolean;
  nearby_device?: string;
  nearby_friends?: Record<string, true>;
};

/** What the server has for the first user. */
let server: ServerPreferences;
/** The nearby requests that reached the server, in order. */
let arrived: string[];
/** What the server had when each ping arrived. */
let pingedWith: ServerPreferences[];
/** Makes the server refuse to save the settings. */
let isRefusing: boolean;
/** Set by turning off, and ends with turning on: no square is taken meanwhile. */
let isCleared: boolean;
/** How many squares the server took. */
let takenPings: number;

type SentData = {
  deviceId?: string;
  enabled?: boolean;
  friends?: Record<string, boolean>;
};

function answerRequest(command: string, data: SentData): Promise<unknown> {
  if (mockIsOffline) {
    return Promise.reject(
      new HttpsError({message: CONST.ERROR.FAILED_TO_FETCH}),
    );
  }
  if (command === SEND_NEARBY_PING) {
    arrived.push(command);
    pingedWith.push(server);
    takenPings += isCleared ? 0 : 1;
  }
  if (command !== UPDATE_NEARBY_SETTINGS) {
    return Promise.resolve({jsonCode: 200, onyxData: []});
  }
  arrived.push(command);
  if (isRefusing) {
    return Promise.reject(new HttpsError({message: 'refused', status: '400'}));
  }
  const friends = Object.entries({...server.nearby_friends, ...data.friends});
  // "Off" from a device it isn't tied to changes nothing, and is told so.
  const isLateOff =
    data.enabled === false &&
    server.nearby_device !== hashOf(data.deviceId ?? '');
  const enabled = isLateOff ? undefined : data.enabled;
  isCleared = enabled === undefined ? isCleared : !enabled;
  server = {
    ...server,
    nearby_enabled: enabled ?? server.nearby_enabled,
    nearby_device: data.enabled
      ? hashOf(data.deviceId ?? '')
      : server.nearby_device,
    nearby_friends: Object.fromEntries(
      friends.filter(([, isOn]) => isOn).map(([id]) => [id, true as const]),
    ),
  };
  return Promise.resolve({
    jsonCode: 200,
    onyxData: [
      {
        onyxMethod: Onyx.METHOD.MERGE,
        key: ONYXKEYS.PREFERENCES,
        value: {
          nearby_enabled: server.nearby_enabled,
          nearby_device: server.nearby_device,
          nearby_friends: Object.fromEntries(
            friends.map(([id, isOn]) => [id, isOn || null]),
          ),
        },
      },
    ],
  });
}

async function settle(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 25; i++) {
      // eslint-disable-next-line no-await-in-loop
      await new Promise<void>(resolve => {
        setTimeout(resolve, 0);
      });
    }
  });
}

let owed: NearbyOwedTurnOffs | undefined;
Onyx.connectWithoutView({
  key: ONYXKEYS.NEARBY_OWED_TURN_OFFS,
  callback: value => {
    owed = value;
  },
});

let app: ReturnType<typeof render> | undefined;
let hook: RenderHookResult<ReturnType<typeof useNearbyFriends>, void>;
/** Every standing the app went through since sign-in, in order. */
let seen: Array<ReturnType<typeof useNearbyFriends>> = [];
/** Where the user stands, as the app sees it. */
const getStanding = () => hook.result.current;

async function setOffline(isOffline: boolean): Promise<void> {
  mockIsOffline = isOffline;
  await act(() => Onyx.merge(ONYXKEYS.NETWORK, {isOffline}));
  await settle();
}

/** Sign in, get the user's data from the server, and have a session running. */
async function signIn(userID: string): Promise<void> {
  mockUserID = userID;
  seen = [];
  await act(() =>
    Onyx.multiSet({
      [ONYXKEYS.SESSION]: {authToken: 'tok', userID},
      [ONYXKEYS.CREDENTIALS]: {},
      [ONYXKEYS.DEVICE_ID]: 'phone',
      [ONYXKEYS.PREFERENCES]: server,
      [ONYXKEYS.ONGOING_SESSION_DATA]: {
        id: `session-of-${userID}`,
        ongoing: true,
        start_time: Date.now(),
      },
    }),
  );
  app = render(<NearbyManager />);
  hook = renderHook(() => {
    const standing = useNearbyFriends();
    seen.push(standing);
    return standing;
  });
  await settle();
}

/** The steps of sign-out that matter here, in their order. */
async function signOut(): Promise<void> {
  await act(() => Nearby.clearNearbyBeforeSignOut(true));
  mockUserID = undefined;
  app?.unmount();
  hook.unmount();
  await act(async () => Session.cleanupSession());
  await settle();
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  mockUserID = undefined;
  isRefusing = false;
  isCleared = false;
  takenPings = 0;
  server = {
    nearby_enabled: true,
    nearby_device: hashOf('phone'),
    nearby_friends: {kuba: true, eva: true},
  };
  mockXhr.mockImplementation(answerRequest);
  await act(async () => {
    await PersistedRequests.clear();
    await Onyx.clear();
  });
  await setOffline(false);
  arrived = [];
  pingedWith = [];
  await signIn('petr');
  expect(arrived).toEqual([SEND_NEARBY_PING]);
  arrived = [];
  pingedWith = [];
});

afterEach(() => {
  app?.unmount();
  hook.unmount();
});

it('stays off after signing out offline, and tells the server first', async () => {
  await setOffline(true);
  await act(() => Nearby.turnOffNearby());
  await signOut();
  expect(PersistedRequests.getAll()).toEqual([]);
  // The user, and nothing else.
  expect(owed).toEqual({petr: {everything: true}});

  await signIn('petr');
  expect(getStanding()).toMatchObject({isOn: false, takesPart: false});
  await setOffline(false);
  expect(arrived).toEqual([UPDATE_NEARBY_SETTINGS]);
  expect(server.nearby_enabled).toBe(false);
  expect(owed?.petr?.everything).toBeUndefined();
  expect(getStanding().isOn).toBe(false);
});

it('turns a friend off before the first square after signing in', async () => {
  await setOffline(true);
  await act(() => Nearby.turnOffNearbyFriend('kuba'));
  await signOut();
  expect(owed).toEqual({petr: {friends: {kuba: true}}});

  await setOffline(false);
  await signIn('petr');
  expect(arrived).toEqual([UPDATE_NEARBY_SETTINGS, SEND_NEARBY_PING]);
  expect(pingedWith[0].nearby_friends).toEqual({eva: true});
  expect(getStanding().pickedFriendIDs).toEqual(['eva']);
  expect(owed?.petr?.friends?.kuba).toBeUndefined();
});

it('stays off here for as long as the server will not take it', async () => {
  await setOffline(true);
  await act(() => Nearby.turnOffNearby());
  await signOut();

  isRefusing = true;
  await setOffline(false);
  await signIn('petr');
  expect(arrived).toEqual([UPDATE_NEARBY_SETTINGS]);
  expect(server.nearby_enabled).toBe(true);
  expect(owed).toEqual({petr: {everything: true}});
  expect(getStanding()).toMatchObject({isOn: false, takesPart: false});
});

it("leaves another user of the phone alone, and keeps the first one's", async () => {
  await setOffline(true);
  await act(() => Nearby.turnOffNearby());
  await signOut();

  await setOffline(false);
  await signIn('eva');
  expect(getStanding().isOn).toBe(true);
  expect(arrived).toEqual([SEND_NEARBY_PING]);
  expect(owed).toEqual({petr: {everything: true}});
});

it('does not turn off what was turned on for another device since', async () => {
  await setOffline(true);
  await act(() => Nearby.turnOffNearby());
  await signOut();

  server = {...server, nearby_device: hashOf('tablet')};
  await setOffline(false);
  await signIn('petr');
  expect(arrived).toEqual([]);
  expect(server.nearby_enabled).toBe(true);
  expect(owed?.petr?.everything).toBeUndefined();
  expect(getStanding()).toMatchObject({isOn: false, isOnElsewhere: true});
});

it('leaves nothing on the phone once the server has confirmed', async () => {
  await act(() => Nearby.turnOffNearby());
  await settle();
  expect(server.nearby_enabled).toBe(false);
  await signOut();
  expect(owed?.petr).toBeUndefined();
});

it('goes on with the answer, without a moment of not knowing', async () => {
  await act(() => Nearby.turnOffNearby());
  await settle();
  expect(getStanding().isOn).toBe(false);
  seen = [];
  await act(() => Nearby.turnOnNearby());
  await settle();
  expect(server.nearby_device).toBe(hashOf('phone'));
  expect(getStanding().isOn).toBe(true);
  expect(seen.every(({isReady}) => isReady)).toBe(true);
  // Off, then on, and nothing in between.
  const changes = seen.filter(
    ({isOn}, index) => index === 0 || isOn !== seen[index - 1].isOn,
  );
  expect(changes.length).toBeLessThanOrEqual(2);
});

it('takes the answer for what it is when another device has taken over', async () => {
  await setOffline(true);
  await act(() => Nearby.turnOffNearby());
  // Turned on with the tablet meanwhile, which this phone hasn't heard.
  server = {...server, nearby_device: hashOf('tablet')};
  await setOffline(false);
  await settle();
  expect(arrived).toEqual([UPDATE_NEARBY_SETTINGS]);
  expect(server).toMatchObject({
    nearby_enabled: true,
    nearby_device: hashOf('tablet'),
  });
  // Nothing left to ask for, and settings can say where it's on.
  expect(owed?.petr?.everything).toBeUndefined();
  expect(PersistedRequests.getAll()).toEqual([]);
  expect(getStanding()).toMatchObject({
    isOn: false,
    isOnElsewhere: true,
    isTurnOffOwed: false,
  });
  expect(getStanding().pickedFriendIDs).toEqual(['kuba', 'eva']);
});

it.each([
  ['with a connection', false],
  ['with the "off" sent later than it was tapped', true],
])(
  'has its square taken after off and on again, %s',
  async (_name, wasOffline) => {
    const takenBefore = takenPings;
    await setOffline(wasOffline);
    await act(() => Nearby.turnOffNearby());
    if (wasOffline) {
      await setOffline(false);
    }
    await act(() => Nearby.turnOnNearby());
    await settle();
    expect(arrived).toEqual([
      UPDATE_NEARBY_SETTINGS,
      UPDATE_NEARBY_SETTINGS,
      SEND_NEARBY_PING,
    ]);
    expect(takenPings).toBe(takenBefore + 1);
    expect(getStanding().isOn).toBe(true);
  },
);
