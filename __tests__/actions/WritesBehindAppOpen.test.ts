/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what the device holds */

/**
 * Changes made while app open's answer is still on its way. App open goes
 * through the write queue, so what is tapped meanwhile is sent behind it, and
 * both answers are applied together once the queue drains. The open's replaces
 * whole maps and the later one changes them.
 *
 * Runs on the real pipeline (action -> API -> SequentialQueue -> middleware ->
 * OnyxUpdates -> QueuedOnyxUpdates -> Onyx) with only the HTTP layer stubbed.
 */
import Onyx from 'react-native-onyx';
import type {OnyxKey, OnyxUpdate} from 'react-native-onyx';
import {WRITE_COMMANDS} from '@libs/API/types';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import * as App from '@userActions/App';
import * as DS from '@userActions/DrinkingSession';
import * as Friends from '@userActions/Friends';
import * as PersistedRequests from '@userActions/PersistedRequests';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession} from '@src/types/onyx';
import followNativeStorage from '../utils/nativeStorage';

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

const ME = 'uid-me';
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: 'uid-me'}}),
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

jest.mock('@libs/Navigation/Navigation', () => ({
  navigate: jest.fn(),
  goBack: jest.fn(),
}));

jest.mock('@libs/Localize', () => ({
  translateLocal: (key: string) => key,
  translate: (_locale: string, key: string) => key,
}));

const SESSION_ID = '-Nsession1';
const OTHER_ID = '-Nother';
const START = 1_700_000_000_000;

/** The user's own entry as the server holds it before any of the changes. */
const OWN_ENTRY = {
  profile: {display_name: 'Name'},
  friends: {friendA: true, friendB: true},
  friend_requests: {friendC: CONST.FRIEND_REQUEST_STATUS.RECEIVED},
};

/** The maps app open replaces in that entry. */
const OWN_MAPS = ['friends', 'friend_requests', 'session_invites', 'blocked'];

function session(overrides: Partial<DrinkingSession> = {}): DrinkingSession {
  return {
    id: SESSION_ID,
    start_time: START,
    end_time: START,
    blackout: false,
    note: '',
    timezone: 'Europe/Prague',
    type: CONST.SESSION.TYPES.LIVE,
    ongoing: true,
    drinks: {[START]: {beer: 3}},
    ...overrides,
  };
}

const SESSION = session();
const OTHER_SESSION = session({id: OTHER_ID, ongoing: false});
const ENDED = {ongoing: false, end_time: START + 1000};

function merge(key: OnyxKey, value: unknown): OnyxUpdate {
  return {
    onyxMethod: Onyx.METHOD.MERGE,
    key,
    value: {[ME]: value},
  } as OnyxUpdate;
}

function ok(onyxData: OnyxUpdate[] = []) {
  return {jsonCode: 200, onyxData};
}

/**
 * What app open answers, as of before the changes: the user's maps and sessions
 * replaced, each with a `null` and then the whole of it.
 */
function openAnswer() {
  const mapsTo = (value: unknown) =>
    Object.fromEntries(OWN_MAPS.map(map => [map, value]));
  return ok([
    merge(ONYXKEYS.USER_DATA_LIST, mapsTo(null)),
    merge(ONYXKEYS.USER_DATA_LIST, {...mapsTo({}), ...OWN_ENTRY}),
    merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, null),
    merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
      [SESSION_ID]: SESSION,
      [OTHER_ID]: OTHER_SESSION,
    }),
  ]);
}

async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise<void>(resolve => {
      setTimeout(resolve, 0);
    });
  }
}

type OwnData = Record<string, unknown> | undefined;

/**
 * Opens the app offline, makes the change, and goes online. The server answers
 * the open with what it held before the change, and the change with `answer`.
 *
 * Returns the user's part of `key` as every subscriber was given it from then
 * on, the last of which is what the app is left with, and as iOS and Android
 * have it in storage.
 */
async function changeBehindOpen(
  key: OnyxKey,
  change: () => unknown,
  answer: OnyxUpdate[] = [],
) {
  mockXhr.mockImplementation((command: string) =>
    Promise.resolve(
      command === WRITE_COMMANDS.OPEN_APP ? openAnswer() : ok(answer),
    ),
  );
  await Onyx.merge(ONYXKEYS.NETWORK, {isOffline: true});
  App.openApp();
  await change();
  await settle();

  const getStored = followNativeStorage(key);
  const shown: OwnData[] = [];
  // eslint-disable-next-line rulesdir/no-onyx-connect, rulesdir/prefer-onyx-connect-in-libs -- test-only record of what subscribers get; no React render here
  const connection = Onyx.connect({
    key,
    callback: (value: unknown) => {
      shown.push((value as Record<string, OwnData> | undefined)?.[ME]);
    },
  });
  await settle();
  await Onyx.merge(ONYXKEYS.NETWORK, {isOffline: false});
  await settle();
  Onyx.disconnect(connection);

  expect(mockXhr.mock.calls.map(([command]) => command as string)).toEqual([
    WRITE_COMMANDS.OPEN_APP,
    expect.any(String),
  ]);
  return {
    shown,
    cached: shown.at(-1),
    stored: (getStored() as Record<string, OwnData>)[ME],
  };
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  mockXhr.mockReset();
  SequentialQueue.resetQueue();
  await PersistedRequests.clear();
  DSUtils.clearOngoingSessionCache();
  await Onyx.clear();
  await Onyx.multiSet({
    [ONYXKEYS.SESSION]: {authToken: 'tok'},
    [ONYXKEYS.CREDENTIALS]: {},
    [ONYXKEYS.USER_DATA_LIST]: {[ME]: OWN_ENTRY},
    [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {[ME]: {[SESSION_ID]: SESSION}},
  });
  await settle();
});

describe('a change made behind app open is in memory and in storage', () => {
  it.each([
    {
      name: 'removing a friend',
      change: () => Friends.unfriend('friendA'),
      expected: {friends: {friendB: true}},
    },
    {
      name: 'accepting a friend request',
      change: () => Friends.acceptFriendRequest('friendC'),
      expected: {
        friends: {friendA: true, friendB: true, friendC: true},
        friend_requests: {},
      },
    },
    {
      name: 'declining a friend request',
      change: () => Friends.deleteFriendRequest('friendC'),
      expected: {friend_requests: {}},
    },
  ])('$name', async ({change, expected}) => {
    const {cached, stored} = await changeBehindOpen(
      ONYXKEYS.USER_DATA_LIST,
      change,
    );

    expect(cached).toEqual({
      session_invites: {},
      blocked: {},
      ...OWN_ENTRY,
      ...expected,
    });
    expect(stored).toEqual(cached);
  });

  const endSession = () =>
    DS.saveDrinkingSessionData(
      ME,
      session(ENDED),
      SESSION_ID,
      ONYXKEYS.ONGOING_SESSION_DATA,
      true,
    );

  it('ending a session', async () => {
    const {cached, stored} = await changeBehindOpen(
      ONYXKEYS.CACHED_DRINKING_SESSIONS,
      endSession,
      // The server answers a save with the session, replaced.
      [
        merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {[SESSION_ID]: null}),
        merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
          [SESSION_ID]: session(ENDED),
        }),
      ],
    );

    // Nothing else either, such as Onyx's mark for a replaced object.
    expect(cached).toEqual({
      [SESSION_ID]: session(ENDED),
      [OTHER_ID]: OTHER_SESSION,
    });
    expect(stored).toEqual(cached);
  });

  it('deleting a session', async () => {
    const {cached, stored} = await changeBehindOpen(
      ONYXKEYS.CACHED_DRINKING_SESSIONS,
      () =>
        DS.removeDrinkingSessionData(
          ME,
          SESSION_ID,
          ONYXKEYS.EDIT_SESSION_DATA,
        ),
      [merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {[SESSION_ID]: null})],
    );

    expect(cached).toEqual({[OTHER_ID]: OTHER_SESSION});
    expect(stored).toEqual(cached);
  });

  it('changing a session in part, and nothing from before it is shown', async () => {
    const {shown, cached, stored} = await changeBehindOpen(
      ONYXKEYS.CACHED_DRINKING_SESSIONS,
      endSession,
      [
        merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
          [SESSION_ID]: session(ENDED),
        }),
      ],
    );

    expect(shown.length).toBeGreaterThan(1);
    shown.forEach(sessions =>
      expect(sessions?.[SESSION_ID]).toMatchObject(ENDED),
    );
    expect(cached).toEqual({
      [SESSION_ID]: session(ENDED),
      [OTHER_ID]: OTHER_SESSION,
    });
    expect(stored).toEqual(cached);
  });
});
