/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/no-api-in-views, rulesdir/prefer-actions-set-data -- this test mocks the API and Onyx modules the actions under test call */

/**
 * When squares go out and what happens to the answers, with the API, the
 * position and Onyx mocked and the clock in the test's hands.
 */
import {createHash} from 'crypto';
import Onyx from 'react-native-onyx';
import * as API from '@libs/API';
import {SIDE_EFFECT_REQUEST_COMMANDS, WRITE_COMMANDS} from '@libs/API/types';
import HttpsError from '@libs/Errors/HttpsError';
import HttpUtils from '@libs/HttpUtils';
import {loadDeviceHash} from '@libs/Nearby/deviceHash';
import type * as DeviceHash from '@libs/Nearby/deviceHash';
import getNearbyCell from '@libs/Nearby/getNearbyCell';
import isNearbyFriendsEnabled from '@libs/Nearby/isNearbyFriendsEnabled';
import * as MatchesStore from '@libs/Nearby/matchesStore';
import {getLocationProblem} from '@libs/Nearby/locationProblem';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import {
  noteLocationError,
  noteLocationRead,
} from '@libs/Permissions/browserLocationGrant';
import getLocationAccess from '@libs/Permissions/getLocationAccess';
import * as DrinkingSession from '@userActions/DrinkingSession';
import * as Nearby from '@userActions/Nearby';
import * as PersistedRequests from '@userActions/PersistedRequests';
import ONYXKEYS from '@src/ONYXKEYS';
import type {NearbyMatch} from '@src/types/onyx';
import type Request from '@src/types/onyx/Request';
import type Response from '@src/types/onyx/Response';

jest.mock('react-native-onyx', () => ({
  __esModule: true,
  default: {
    connect: jest.fn(),
    connectWithoutView: jest.fn(),
    update: jest.fn(() => Promise.resolve()),
    merge: jest.fn(() => Promise.resolve()),
    METHOD: {MERGE: 'merge', SET: 'set'},
  },
  useOnyx: jest.fn(),
}));

jest.mock('@libs/API', () => ({
  makeRequestWithSideEffects: jest.fn(),
  write: jest.fn(),
}));
jest.mock('@libs/HttpUtils', () => ({
  __esModule: true,
  default: {cancelRequests: jest.fn()},
}));
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: 'petr'}}),
}));
jest.mock('@libs/Nearby/isNearbyFriendsEnabled', () => ({
  __esModule: true,
  default: jest.fn(() => true),
}));
jest.mock('@libs/Nearby/deviceHash', () => {
  const actual = jest.requireActual<typeof DeviceHash>(
    '@libs/Nearby/deviceHash',
  );
  return {...actual, loadDeviceHash: jest.fn(actual.loadDeviceHash)};
});
jest.mock('@libs/Nearby/getNearbyCell', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@libs/Permissions/getLocationAccess', () => ({
  __esModule: true,
  default: jest.fn(),
}));
let mockIsVisible = true;
jest.mock('@libs/Visibility', () => ({
  __esModule: true,
  default: {isVisible: () => mockIsVisible},
}));
jest.mock('@libs/Network/SequentialQueue', () => ({
  flush: jest.fn(),
  waitForIdle: jest.fn(() => Promise.resolve()),
}));
jest.mock('@userActions/Device', () => ({
  getDeviceID: jest.fn(() => Promise.resolve('phone')),
}));
jest.mock('@userActions/DrinkingSession', () => ({
  hasPendingSessionWrite: jest.fn(() => false),
}));
jest.mock('@userActions/PersistedRequests', () => ({
  getAll: jest.fn(() => []),
  getOngoingRequest: jest.fn(() => null),
}));

const mockedRequest = jest.mocked(API.makeRequestWithSideEffects);
const mockedWrite = jest.mocked(API.write);
const mockedCell = jest.mocked(getNearbyCell);
const mockedIsEnabled = jest.mocked(isNearbyFriendsEnabled);
const mockedAccess = jest.mocked(getLocationAccess);
const mockedPendingWrite = jest.mocked(DrinkingSession.hasPendingSessionWrite);
const mockedQueue = jest.mocked(PersistedRequests.getAll);

const {
  SEND_NEARBY_PING,
  GET_NEARBY_MATCHES,
  CLEAR_NEARBY,
  DISMISS_NEARBY_MATCH,
  ASK_NEARBY_FRIEND,
} = SIDE_EFFECT_REQUEST_COMMANDS;

type OnyxConnection = {key: string; callback: (value: unknown) => void};

const NOW = 1_790_000_000_000;
const MINUTE = 60 * 1000;
/** The devices as the preferences name them. Requests carry the ids. */
const PHONE = createHash('sha256').update('phone').digest('hex');
const TABLET = createHash('sha256').update('tablet').digest('hex');
const CELL = {z: 15, x: 17696, y: 11100};
const MATCH: NearbyMatch = {
  at: NOW,
  expires_at: NOW + 60 * MINUTE,
  action: 'invite',
};

/** Let every promise that can settle do so, without moving the clock. */
async function flush(): Promise<void> {
  for (let i = 0; i < 40; i++) {
    // eslint-disable-next-line no-await-in-loop
    await Promise.resolve();
  }
}

async function advance(ms: number): Promise<void> {
  jest.advanceTimersByTime(ms);
  await flush();
}

const sentCommands = () => mockedRequest.mock.calls.map(([command]) => command);
const countOf = (command: string) =>
  sentCommands().filter(sent => sent === command).length;

// The module under test connects once, as it loads; clearing the mocks between
// tests would forget what it connected with.
const connections = jest
  .mocked(Onyx.connectWithoutView)
  .mock.calls.map(([options]) => options as unknown as OnyxConnection);
/** Tell the module that a key has a new value. */
const deliver = (key: string, value: unknown) =>
  connections
    .filter(connection => connection.key === key)
    .forEach(connection => connection.callback(value));

const setPreferences = (value: unknown) => deliver(ONYXKEYS.PREFERENCES, value);
const setOwed = (value: unknown) =>
  deliver(ONYXKEYS.NEARBY_OWED_TURN_OFFS, value);
const setSession = (id: string | undefined) =>
  deliver(
    ONYXKEYS.ONGOING_SESSION_DATA,
    id ? {id, ongoing: true, start_time: NOW} : null,
  );

const setRefusedSession = (id: string | undefined) =>
  deliver(ONYXKEYS.REFUSED_LIVE_SESSION, id);

const refusal = (status: number, code?: string) =>
  new HttpsError({
    message: 'refused',
    status: String(status),
    data: code ? {code} : undefined,
  });

let stop: (() => void) | undefined;

beforeEach(() => {
  jest.useFakeTimers({now: NOW});
  jest.clearAllMocks();
  mockIsVisible = true;
  mockedRequest.mockResolvedValue({jsonCode: 200, nearbyMatches: {}});
  mockedCell.mockResolvedValue({status: 'ok', cell: CELL});
  mockedAccess.mockResolvedValue('precise');
  mockedIsEnabled.mockReturnValue(true);
  mockedPendingWrite.mockReturnValue(false);
  mockedQueue.mockReturnValue([]);
  setPreferences({nearby_enabled: true, nearby_device: PHONE});
  setOwed(undefined);
  setSession('session-1');
  setRefusedSession(undefined);
});

afterEach(() => {
  stop?.();
  stop = undefined;
  Nearby.forgetNearby();
  jest.useRealTimers();
});

describe('sending squares', () => {
  it('sends the session, the device and the square, and nothing else', async () => {
    stop = Nearby.startSendingPings('session-1');
    await advance(0);
    expect(mockedRequest).toHaveBeenCalledTimes(1);
    expect(mockedRequest).toHaveBeenCalledWith(SEND_NEARBY_PING, {
      deviceId: 'phone',
      sessionId: 'session-1',
      cell: CELL,
    });
    expect(mockedWrite).not.toHaveBeenCalled();
  });

  it('sends one every five minutes, each from its own reading', async () => {
    stop = Nearby.startSendingPings('session-1');
    await advance(0);
    await advance(5 * MINUTE - 1);
    expect(countOf(SEND_NEARBY_PING)).toBe(1);
    await advance(1);
    expect(countOf(SEND_NEARBY_PING)).toBe(2);
    expect(mockedCell).toHaveBeenCalledTimes(2);
    // The next reading may stay on the square sent last.
    expect(mockedCell.mock.calls[1][0]).toEqual(CELL);
  });

  it('sends nothing extra when the app is left and opened again', async () => {
    stop = Nearby.startSendingPings('session-1');
    await advance(0);
    stop();
    await advance(2 * MINUTE);
    stop = Nearby.startSendingPings('session-1');
    await advance(3 * MINUTE - 1);
    expect(countOf(SEND_NEARBY_PING)).toBe(1);
    await advance(1);
    expect(countOf(SEND_NEARBY_PING)).toBe(2);
  });

  it('waits five minutes at most after the clock was moved back', async () => {
    stop = Nearby.startSendingPings('session-1');
    await advance(0);
    stop();
    jest.setSystemTime(NOW - 6 * 60 * MINUTE);
    stop = Nearby.startSendingPings('session-1');
    await advance(5 * MINUTE);
    expect(countOf(SEND_NEARBY_PING)).toBe(2);
    await advance(5 * MINUTE);
    expect(countOf(SEND_NEARBY_PING)).toBe(3);
  });

  it('sends nothing more once everything is forgotten', async () => {
    stop = Nearby.startSendingPings('session-1');
    await advance(0);
    // Sign-out does this while the timer is still set.
    Nearby.forgetNearby();
    await advance(10 * MINUTE);
    expect(countOf(SEND_NEARBY_PING)).toBe(1);
  });

  it('sends one when mounted twice at once', async () => {
    const first = Nearby.startSendingPings('session-1');
    first();
    stop = Nearby.startSendingPings('session-1');
    await advance(0);
    expect(countOf(SEND_NEARBY_PING)).toBe(1);
  });

  it('sends at once for another session', async () => {
    stop = Nearby.startSendingPings('session-1');
    await advance(0);
    stop();
    setSession('session-2');
    stop = Nearby.startSendingPings('session-2');
    await advance(0);
    expect(countOf(SEND_NEARBY_PING)).toBe(2);
    expect(mockedRequest.mock.calls[1][1]).toMatchObject({
      sessionId: 'session-2',
    });
  });

  it.each([
    ['the session ended', () => setSession(undefined)],
    ['another session took over', () => setSession('session-2')],
    [
      'the app left the screen',
      () => {
        mockIsVisible = false;
      },
    ],
    ['it was turned off or the user changed', () => Nearby.forgetNearby()],
    ['sending was stopped', () => stop?.()],
  ])('drops a position that arrives after %s', async (_name, happen) => {
    let resolveCell: (value: {
      status: 'ok';
      cell: typeof CELL;
    }) => void = () => {};
    mockedCell.mockReturnValue(
      new Promise(resolve => {
        resolveCell = resolve;
      }),
    );
    stop = Nearby.startSendingPings('session-1');
    await advance(0);
    expect(mockedCell).toHaveBeenCalled();
    happen();
    resolveCell({status: 'ok', cell: CELL});
    await flush();
    expect(mockedRequest).not.toHaveBeenCalled();
  });

  it.each([
    ['another device took over', {nearby_enabled: true, nearby_device: TABLET}],
    ['it was turned off somewhere', {nearby_device: PHONE}],
  ])('drops a position read while %s', async (_name, preferences) => {
    mockedCell.mockImplementationOnce(() => {
      setPreferences(preferences);
      return Promise.resolve({status: 'ok', cell: CELL});
    });
    stop = Nearby.startSendingPings('session-1');
    await advance(0);
    expect(mockedCell).toHaveBeenCalledTimes(1);
    expect(mockedRequest).not.toHaveBeenCalled();
  });

  it('sends nothing for a session the server refused to start', async () => {
    setRefusedSession('session-1');
    stop = Nearby.startSendingPings('session-1');
    await advance(10 * MINUTE);
    expect(mockedCell).not.toHaveBeenCalled();
    expect(mockedRequest).not.toHaveBeenCalled();
  });

  it('sends nothing when the start it waited for is refused', async () => {
    mockedPendingWrite.mockReturnValueOnce(true);
    jest.mocked(SequentialQueue.waitForIdle).mockImplementationOnce(() => {
      setRefusedSession('session-1');
      return Promise.resolve();
    });
    stop = Nearby.startSendingPings('session-1');
    await advance(10 * MINUTE);
    expect(SequentialQueue.waitForIdle).toHaveBeenCalledTimes(1);
    expect(mockedCell).not.toHaveBeenCalled();
    expect(mockedRequest).not.toHaveBeenCalled();
  });

  it('sends for the session after one that was refused', async () => {
    setRefusedSession('session-0');
    stop = Nearby.startSendingPings('session-1');
    await advance(0);
    expect(countOf(SEND_NEARBY_PING)).toBe(1);
  });

  it('sends nothing without a square, and remembers why', async () => {
    mockedCell.mockResolvedValue({status: 'rough'});
    stop = Nearby.startSendingPings('session-1');
    await advance(0);
    expect(mockedRequest).not.toHaveBeenCalled();
    expect(getLocationProblem()).toBe('rough');
  });

  it('remembers that there is no position, until there is one again', async () => {
    mockedCell.mockResolvedValue({status: 'none'});
    stop = Nearby.startSendingPings('session-1');
    await advance(0);
    expect(mockedRequest).not.toHaveBeenCalled();
    expect(getLocationProblem()).toBe('none');

    mockedCell.mockResolvedValue({status: 'ok', cell: CELL});
    await advance(5 * MINUTE);
    expect(countOf(SEND_NEARBY_PING)).toBe(1);
    expect(getLocationProblem()).toBeUndefined();
  });

  it.each([
    ['lost', 'none'],
    ['vague', 'rough'],
  ] as const)(
    'says nothing about a %s position while the last square can still match',
    async (_name, status) => {
      stop = Nearby.startSendingPings('session-1');
      await advance(0);
      mockedCell.mockResolvedValue({status});
      // Friends may still be told about the user, and Home has to say so.
      for (let minutes = 5; minutes < 30; minutes += 5) {
        // eslint-disable-next-line no-await-in-loop
        await advance(5 * MINUTE);
        expect(getLocationProblem()).toBeUndefined();
      }
      await advance(5 * MINUTE);
      expect(countOf(SEND_NEARBY_PING)).toBe(1);
      expect(getLocationProblem()).toBe(status);
    },
  );

  it('counts a square whose answer was lost', async () => {
    mockedRequest.mockRejectedValueOnce(new Error('timeout'));
    stop = Nearby.startSendingPings('session-1');
    await advance(0);
    mockedCell.mockResolvedValue({status: 'none'});
    await advance(5 * MINUTE);
    expect(mockedCell.mock.calls.length).toBeGreaterThan(1);
    expect(getLocationProblem()).toBeUndefined();
  });

  it.each<[string, () => void, string | undefined]>([
    ['goes with a joined session', () => {}, undefined],
    [
      'goes with one after a moment without any',
      () => setSession(undefined),
      undefined,
    ],
    ['is gone after turning off', () => Nearby.forgetNearby(), 'none'],
  ])('a square %s', async (_name, happen, problem) => {
    stop = Nearby.startSendingPings('session-1');
    await advance(0);
    stop();
    happen();
    Nearby.forgetNearbySession();
    mockedCell.mockResolvedValue({status: 'none'});
    setSession('session-2');
    stop = Nearby.startSendingPings('session-2');
    await advance(0);
    expect(mockedCell).toHaveBeenCalledTimes(2);
    expect(getLocationProblem()).toBe(problem);
  });

  it('is not misled by a clock that was moved back', async () => {
    stop = Nearby.startSendingPings('session-1');
    await advance(0);
    jest.setSystemTime(NOW - 6 * 60 * MINUTE);
    mockedCell.mockResolvedValue({status: 'none'});
    await advance(10 * MINUTE);
    expect(getLocationProblem()).toBe('none');
  });

  it('sends nothing with only the approximate location', async () => {
    mockedAccess.mockResolvedValue('approximate');
    stop = Nearby.startSendingPings('session-1');
    await advance(10 * MINUTE);
    expect(mockedCell).not.toHaveBeenCalled();
    expect(mockedRequest).not.toHaveBeenCalled();
  });

  it('clears once when the permission is gone, and again if it goes again', async () => {
    MatchesStore.setMatches({kuba: MATCH});
    mockedAccess.mockResolvedValue('none');
    stop = Nearby.startSendingPings('session-1');
    await advance(0);
    await advance(5 * MINUTE);
    expect(countOf(CLEAR_NEARBY)).toBe(1);
    expect(MatchesStore.getMatches()).toEqual({});
    expect(mockedCell).not.toHaveBeenCalled();

    mockedAccess.mockResolvedValue('precise');
    await advance(5 * MINUTE);
    mockedAccess.mockResolvedValue('none');
    await advance(5 * MINUTE);
    expect(countOf(CLEAR_NEARBY)).toBe(2);
  });

  it('neither sends nor deletes while the browser will not say', async () => {
    MatchesStore.setMatches({kuba: MATCH});
    mockedAccess.mockResolvedValue('unknown');
    stop = Nearby.startSendingPings('session-1');
    await advance(10 * MINUTE);
    expect(mockedRequest).not.toHaveBeenCalled();
    expect(Object.keys(MatchesStore.getMatches())).toEqual(['kuba']);
    // Reading it would put up a prompt that nobody asked for.
    expect(mockedCell).not.toHaveBeenCalled();
  });

  it('does not take that for a permission that came back', async () => {
    stop = Nearby.startSendingPings('session-1');
    await advance(0);
    mockedAccess.mockResolvedValue('none');
    await advance(5 * MINUTE);
    expect(countOf(CLEAR_NEARBY)).toBe(1);
    mockedAccess.mockResolvedValue('unknown');
    await advance(5 * MINUTE);
    mockedAccess.mockResolvedValue('none');
    await advance(5 * MINUTE);
    expect(countOf(CLEAR_NEARBY)).toBe(1);
  });

  it('starts as soon as the browser gives the position to anything', async () => {
    mockedAccess.mockResolvedValue('unknown');
    // As in a browser, where each square reads the position too.
    mockedCell.mockImplementation(() => {
      noteLocationRead();
      return Promise.resolve({status: 'ok', cell: CELL});
    });
    stop = Nearby.startSendingPings('session-1');
    await advance(MINUTE);
    expect(countOf(SEND_NEARBY_PING)).toBe(0);
    mockedAccess.mockResolvedValue('precise');
    noteLocationRead();
    await advance(0);
    expect(countOf(SEND_NEARBY_PING)).toBe(1);
    // Later answers change nothing about when the next one goes out.
    noteLocationRead();
    await advance(5 * MINUTE - 1);
    expect(countOf(SEND_NEARBY_PING)).toBe(1);
    await advance(1);
    expect(countOf(SEND_NEARBY_PING)).toBe(2);
  });

  it('clears once the browser says no after all', async () => {
    stop = Nearby.startSendingPings('session-1');
    await advance(0);
    mockedAccess.mockResolvedValue('unknown');
    await advance(5 * MINUTE);
    expect(countOf(CLEAR_NEARBY)).toBe(0);
    mockedAccess.mockResolvedValue('none');
    noteLocationError({code: 1});
    await advance(0);
    expect(countOf(CLEAR_NEARBY)).toBe(1);
    expect(mockedCell).toHaveBeenCalledTimes(1);
  });

  it('stops waiting for the browser when the session ends', async () => {
    mockedAccess.mockResolvedValue('unknown');
    const end = Nearby.startSendingPings('session-1');
    await advance(0);
    end();
    mockedAccess.mockResolvedValue('precise');
    noteLocationRead();
    await advance(10 * MINUTE);
    expect(mockedRequest).not.toHaveBeenCalled();
  });

  it('waits for the session itself to reach the server', async () => {
    mockedPendingWrite.mockReturnValueOnce(true).mockReturnValueOnce(false);
    stop = Nearby.startSendingPings('session-1');
    await advance(0);
    expect(SequentialQueue.flush).toHaveBeenCalled();
    expect(countOf(SEND_NEARBY_PING)).toBe(1);
  });

  it('tries again after a minute, three times, then keeps to five', async () => {
    mockedRequest.mockRejectedValue(refusal(500));
    stop = Nearby.startSendingPings('session-1');
    await advance(0);
    await advance(MINUTE);
    await advance(MINUTE);
    await advance(MINUTE);
    expect(countOf(SEND_NEARBY_PING)).toBe(4);
    await advance(4 * MINUTE);
    expect(countOf(SEND_NEARBY_PING)).toBe(4);
    await advance(MINUTE);
    expect(countOf(SEND_NEARBY_PING)).toBe(5);
  });

  it.each([
    ['this device', refusal(403, 'nearby_off')],
    ['the session', refusal(409, 'session_not_live')],
  ])(
    'takes a refusal of %s as nobody nearby, and does not hurry back',
    async (_name, error) => {
      MatchesStore.setMatches({kuba: MATCH});
      mockedRequest.mockRejectedValue(error);
      stop = Nearby.startSendingPings('session-1');
      await advance(0);
      expect(MatchesStore.getMatches()).toEqual({});
      await advance(4 * MINUTE);
      expect(countOf(SEND_NEARBY_PING)).toBe(1);
    },
  );
});

describe('answers', () => {
  it('shows the matches a ping brings', async () => {
    mockedRequest.mockResolvedValue({
      jsonCode: 200,
      nearbyMatches: {kuba: MATCH},
    });
    stop = Nearby.startSendingPings('session-1');
    await advance(0);
    expect(MatchesStore.getMatches()).toEqual({kuba: MATCH});
  });

  it('drops one that comes after the session is over', async () => {
    let resolveRequest: (value: Response) => void = () => {};
    mockedRequest.mockReturnValue(
      new Promise(resolve => {
        resolveRequest = resolve;
      }),
    );
    const reading = Nearby.readNearbyMatches();
    await flush();
    Nearby.forgetNearby();
    resolveRequest({jsonCode: 200, nearbyMatches: {kuba: MATCH}});
    await reading;
    expect(MatchesStore.getMatches()).toEqual({});
  });

  it('drops one older than what is shown', async () => {
    const resolvers: Array<(value: Response) => void> = [];
    mockedRequest.mockImplementation(
      () =>
        new Promise(resolve => {
          resolvers.push(resolve);
        }),
    );
    const first = Nearby.readNearbyMatches();
    const second = Nearby.readNearbyMatches();
    await flush();
    resolvers[1]({jsonCode: 200, nearbyMatches: {}});
    await second;
    resolvers[0]({jsonCode: 200, nearbyMatches: {kuba: MATCH}});
    await first;
    expect(MatchesStore.getMatches()).toEqual({});
  });

  it.each([
    ['without a live session', () => setSession(undefined)],
    [
      'while it is on for another device',
      () => setPreferences({nearby_enabled: true, nearby_device: TABLET}),
    ],
    ['while it is off', () => setPreferences({nearby_device: PHONE})],
    [
      'with the feature off for everybody',
      () => mockedIsEnabled.mockReturnValue(false),
    ],
  ])('asks nothing %s', async (_name, arrange) => {
    arrange();
    await Nearby.readNearbyMatches();
    expect(mockedRequest).not.toHaveBeenCalled();
  });

  it('says nothing when the read fails', async () => {
    mockedRequest.mockRejectedValue(refusal(500));
    MatchesStore.setMatches({kuba: MATCH});
    await expect(Nearby.readNearbyMatches()).resolves.toBeUndefined();
    expect(sentCommands()).toEqual([GET_NEARBY_MATCHES]);
    expect(MatchesStore.getMatches()).toEqual({kuba: MATCH});
  });

  it('takes a refused read as nobody nearby', async () => {
    MatchesStore.setMatches({kuba: MATCH});
    mockedRequest.mockRejectedValue(refusal(403));
    await Nearby.readNearbyMatches();
    expect(MatchesStore.getMatches()).toEqual({});
  });

  it('does not let an old refusal clear what came after it', async () => {
    let refuse: (error: Error) => void = () => {};
    mockedRequest.mockReturnValueOnce(
      new Promise((_resolve, reject) => {
        refuse = reject;
      }),
    );
    const first = Nearby.readNearbyMatches();
    await flush();
    mockedRequest.mockResolvedValueOnce({
      jsonCode: 200,
      nearbyMatches: {kuba: MATCH},
    });
    await Nearby.readNearbyMatches();
    refuse(refusal(403));
    await first;
    expect(MatchesStore.getMatches()).toEqual({kuba: MATCH});
  });
});

describe('turning on and off', () => {
  it('turns off at once here, and through the queue on the server', async () => {
    MatchesStore.setMatches({kuba: MATCH});
    await Nearby.turnOffNearby();
    const off = {
      onyxMethod: 'merge',
      key: ONYXKEYS.PREFERENCES,
      value: {nearby_enabled: null},
    };
    const getOwedUpdate = (everything: true | null) => ({
      onyxMethod: 'merge',
      key: ONYXKEYS.NEARBY_OWED_TURN_OFFS,
      value: {petr: {everything}},
    });
    expect(MatchesStore.getMatches()).toEqual({});
    expect(Onyx.update).toHaveBeenCalledWith([getOwedUpdate(true), off]);
    expect(mockedWrite).toHaveBeenCalledWith(
      WRITE_COMMANDS.UPDATE_NEARBY_SETTINGS,
      {deviceId: 'phone', enabled: false},
      // No failure data: off means off, whatever the server says.
      {
        optimisticData: [off],
        rebaseData: [off],
        successData: [getOwedUpdate(null)],
      },
    );
    expect(mockedRequest).not.toHaveBeenCalled();
  });

  it('turns one friend off the same way, their card with them', async () => {
    MatchesStore.setMatches({kuba: MATCH, eva: MATCH});
    await Nearby.turnOffNearbyFriend('kuba');
    expect(Object.keys(MatchesStore.getMatches())).toEqual(['eva']);
    expect(mockedWrite.mock.calls[0][1]).toEqual({
      deviceId: 'phone',
      friends: {kuba: false},
    });
  });

  it('keeps the card of a friend turned off away, whatever is on its way', async () => {
    const readWith = async (at: number) => {
      mockedRequest.mockResolvedValueOnce({
        jsonCode: 200,
        nearbyMatches: {kuba: {...MATCH, at}, eva: MATCH},
      });
      await Nearby.readNearbyMatches();
      return Object.keys(MatchesStore.getMatches());
    };
    MatchesStore.setMatches({kuba: MATCH});
    await Nearby.turnOffNearbyFriend('kuba');
    setOwed({petr: {friends: {kuba: true}}});
    // The server hasn't heard: the match that was here, then a later one.
    expect(await readWith(NOW)).toEqual(['eva']);
    jest.setSystemTime(NOW + 2 * MINUTE);
    expect(await readWith(NOW + MINUTE)).toEqual(['eva']);
    // Now it has, and a list from before that is still on its way.
    setOwed({petr: {}});
    expect(await readWith(NOW + MINUTE)).toEqual(['eva']);

    // On again, here or on another device: a match from now on is wanted.
    jest.setSystemTime(NOW + 4 * MINUTE);
    expect(await readWith(NOW + 3 * MINUTE)).toEqual(['kuba', 'eva']);
  });

  it('lists no friend whose turn-off the server still has to hear', async () => {
    // Turned off without a connection, and the app was closed since.
    setOwed({petr: {friends: {kuba: true}}});
    mockedRequest.mockResolvedValueOnce({
      jsonCode: 200,
      nearbyMatches: {kuba: MATCH, eva: MATCH},
    });
    await Nearby.readNearbyMatches();
    expect(Object.keys(MatchesStore.getMatches())).toEqual(['eva']);
  });

  it('turns on only with the server, never through the queue', async () => {
    await Nearby.turnOnNearby();
    await Nearby.turnOnNearbyFriends(['kuba', 'eva']);
    expect(mockedWrite).not.toHaveBeenCalled();
    expect(Onyx.update).not.toHaveBeenCalled();
    expect(mockedRequest.mock.calls).toEqual([
      [
        WRITE_COMMANDS.UPDATE_NEARBY_SETTINGS,
        {deviceId: 'phone', enabled: true},
      ],
      [
        WRITE_COMMANDS.UPDATE_NEARBY_SETTINGS,
        {deviceId: 'phone', friends: {kuba: true, eva: true}},
      ],
    ]);
  });

  it('does not turn on what it could not tell is on here', async () => {
    jest.mocked(loadDeviceHash).mockResolvedValueOnce(null);
    await expect(Nearby.turnOnNearby()).rejects.toThrow();
    expect(mockedRequest).not.toHaveBeenCalled();
  });

  it('lets a waiting turn-off go first, or it would undo this one', async () => {
    const waiting = {command: WRITE_COMMANDS.UPDATE_NEARBY_SETTINGS} as Request;
    mockedQueue
      .mockReturnValueOnce([waiting])
      .mockReturnValueOnce([waiting])
      .mockReturnValue([]);
    await Nearby.turnOnNearby();
    expect(SequentialQueue.waitForIdle).toHaveBeenCalled();
    expect(mockedRequest).toHaveBeenCalledTimes(1);

    mockedQueue.mockReturnValue([waiting]);
    await expect(Nearby.turnOnNearby()).rejects.toThrow();
    expect(mockedRequest).toHaveBeenCalledTimes(1);
  });
});

describe('answering a match', () => {
  it('finishes a match for good with an invite', async () => {
    MatchesStore.setMatches({kuba: MATCH, eva: MATCH});
    // An answer that was on its way still lists it.
    mockedRequest.mockResolvedValue({
      jsonCode: 200,
      nearbyMatches: {kuba: MATCH, eva: MATCH},
    });
    Nearby.finishNearbyMatch('kuba');
    await flush();
    expect(mockedRequest).toHaveBeenCalledWith(DISMISS_NEARBY_MATCH, {
      deviceId: 'phone',
      friendId: 'kuba',
    });
    await Nearby.readNearbyMatches();
    await flush();
    expect(Object.keys(MatchesStore.getMatches())).toEqual(['eva']);
    // Told once, though both answers still had it.
    expect(countOf(DISMISS_NEARBY_MATCH)).toBe(1);
  });

  it('keeps it away even when the server did not hear, and says it again', async () => {
    MatchesStore.setMatches({kuba: MATCH});
    mockedRequest.mockRejectedValueOnce(refusal(500));
    Nearby.finishNearbyMatch('kuba');
    await flush();
    mockedRequest.mockResolvedValue({
      jsonCode: 200,
      nearbyMatches: {kuba: MATCH},
    });
    await Nearby.readNearbyMatches();
    await flush();
    expect(MatchesStore.getMatches()).toEqual({});
    expect(sentCommands()).toEqual([
      DISMISS_NEARBY_MATCH,
      GET_NEARBY_MATCHES,
      DISMISS_NEARBY_MATCH,
    ]);
  });

  it('has nothing to tell the server without a match', async () => {
    Nearby.finishNearbyMatch('kuba');
    await Nearby.answerInviteFrom('kuba', () => Promise.resolve());
    await Nearby.answerInviteFrom(undefined, () => Promise.resolve());
    expect(mockedRequest).not.toHaveBeenCalled();
  });

  it("finishes the match with the answer to that friend's invite", async () => {
    MatchesStore.setMatches({kuba: MATCH, eva: MATCH});
    let answer: (value: string) => void = () => {};
    const answering = Nearby.answerInviteFrom(
      'kuba',
      () =>
        new Promise<string>(resolve => {
          answer = resolve;
        }),
    );
    // Gone before the answer takes the invite away, and nothing is final yet.
    expect(Object.keys(MatchesStore.getMatches())).toEqual(['eva']);
    await flush();
    expect(mockedRequest).not.toHaveBeenCalled();

    mockedRequest.mockResolvedValue({
      jsonCode: 200,
      nearbyMatches: {kuba: MATCH, eva: MATCH},
    });
    answer('joined');
    await expect(answering).resolves.toBe('joined');
    await flush();
    expect(mockedRequest.mock.calls).toEqual([
      [DISMISS_NEARBY_MATCH, {deviceId: 'phone', friendId: 'kuba'}],
    ]);
    expect(Object.keys(MatchesStore.getMatches())).toEqual(['eva']);
  });

  it('finishes a match that comes after the invite was declined', async () => {
    // From a cold start, say: the invite is answered before the list is here.
    await Nearby.answerInviteFrom('kuba', () => Promise.resolve());
    jest.setSystemTime(NOW + 2 * MINUTE);
    mockedRequest.mockResolvedValue({
      jsonCode: 200,
      nearbyMatches: {kuba: MATCH, eva: MATCH},
    });
    await Nearby.readNearbyMatches();
    await flush();
    expect(Object.keys(MatchesStore.getMatches())).toEqual(['eva']);
    // A restart forgets the answer, so the server has to know.
    expect(mockedRequest.mock.calls).toEqual([
      [GET_NEARBY_MATCHES, {deviceId: 'phone'}],
      [DISMISS_NEARBY_MATCH, {deviceId: 'phone', friendId: 'kuba'}],
    ]);

    // Found again after the no: they looked for the user, who must hear of it.
    mockedRequest.mockResolvedValue({
      jsonCode: 200,
      nearbyMatches: {kuba: {...MATCH, at: NOW + MINUTE}},
    });
    await Nearby.readNearbyMatches();
    await flush();
    expect(Object.keys(MatchesStore.getMatches())).toEqual(['kuba']);
    expect(countOf(DISMISS_NEARBY_MATCH)).toBe(1);
  });

  it.each([
    ['is taken', true],
    ['fails', false],
  ])(
    'waits with a match that comes during an answer that %s',
    async (_name, isTaken) => {
      let settle: () => void = () => {};
      const answering = Nearby.answerInviteFrom(
        'kuba',
        () =>
          new Promise<void>((resolve, reject) => {
            settle = () => (isTaken ? resolve() : reject(refusal(500)));
          }),
      ).catch(() => undefined);
      mockedRequest.mockResolvedValue({
        jsonCode: 200,
        nearbyMatches: {kuba: MATCH},
      });
      await Nearby.readNearbyMatches();
      await flush();
      expect(MatchesStore.getMatches()).toEqual({});
      expect(countOf(DISMISS_NEARBY_MATCH)).toBe(0);

      settle();
      await answering;
      await flush();
      expect(Object.keys(MatchesStore.getMatches())).toEqual(
        isTaken ? [] : ['kuba'],
      );
      expect(countOf(DISMISS_NEARBY_MATCH)).toBe(isTaken ? 1 : 0);
    },
  );

  it.each([
    [
      'a refusal',
      async () => {
        mockedRequest.mockRejectedValueOnce(refusal(403));
        await advance(0);
      },
    ],
    [
      'the permission going',
      async () => {
        mockedAccess.mockResolvedValueOnce('none');
        await advance(0);
      },
    ],
  ])('remembers what was answered through %s', async (_name, happen) => {
    await Nearby.answerInviteFrom('kuba', () => Promise.resolve());
    stop = Nearby.startSendingPings('session-1');
    await happen();
    mockedRequest.mockResolvedValue({
      jsonCode: 200,
      nearbyMatches: {kuba: MATCH},
    });
    await Nearby.readNearbyMatches();
    expect(MatchesStore.getMatches()).toEqual({});
  });

  it('forgets what was answered with the session', async () => {
    await Nearby.answerInviteFrom('kuba', () => Promise.resolve());
    Nearby.forgetNearby();
    mockedRequest.mockResolvedValue({
      jsonCode: 200,
      nearbyMatches: {kuba: MATCH},
    });
    await Nearby.readNearbyMatches();
    expect(Object.keys(MatchesStore.getMatches())).toEqual(['kuba']);
  });

  it('keeps the match behind an invite whose answer did not get through', async () => {
    MatchesStore.setMatches({kuba: MATCH});
    const failure = refusal(500);
    await expect(
      Nearby.answerInviteFrom('kuba', () => Promise.reject(failure)),
    ).rejects.toBe(failure);
    expect(MatchesStore.getMatches()).toEqual({kuba: MATCH});
    expect(mockedRequest).not.toHaveBeenCalled();

    // Unless the error means that there is nothing left to answer.
    await expect(
      Nearby.answerInviteFrom(
        'kuba',
        () => Promise.reject(failure),
        error => error === failure,
      ),
    ).rejects.toBe(failure);
    await flush();
    expect(MatchesStore.getMatches()).toEqual({});
    expect(countOf(DISMISS_NEARBY_MATCH)).toBe(1);
  });

  it('puts it away at once and keeps it away', async () => {
    MatchesStore.setMatches({kuba: MATCH});
    const dismissing = Nearby.dismissNearbyMatch('kuba');
    expect(MatchesStore.getMatches()).toEqual({});
    await dismissing;
    expect(mockedRequest).toHaveBeenCalledWith(DISMISS_NEARBY_MATCH, {
      deviceId: 'phone',
      friendId: 'kuba',
    });
  });

  it('brings it back when the server refuses', async () => {
    MatchesStore.setMatches({kuba: MATCH});
    mockedRequest.mockRejectedValue(refusal(500));
    await expect(Nearby.dismissNearbyMatch('kuba')).rejects.toThrow();
    expect(MatchesStore.getMatches()).toEqual({kuba: MATCH});
  });

  it('does not bring it back for a friend turned off meanwhile', async () => {
    MatchesStore.setMatches({kuba: MATCH});
    let refuse: (error: Error) => void = () => {};
    mockedRequest.mockReturnValueOnce(
      new Promise((_resolve, reject) => {
        refuse = reject;
      }),
    );
    const dismissing = Nearby.dismissNearbyMatch('kuba');
    await flush();
    await Nearby.turnOffNearbyFriend('kuba');
    refuse(refusal(500));
    await expect(dismissing).rejects.toThrow();
    expect(MatchesStore.getMatches()).toEqual({});
  });

  it('marks an ask as sent, and leaves the match alone when it fails', async () => {
    const asked = {...MATCH, action: 'ask' as const};
    MatchesStore.setMatches({kuba: asked});
    mockedRequest.mockRejectedValueOnce(refusal(500));
    await expect(Nearby.askToJoinNearbyFriend('kuba')).rejects.toThrow();
    expect(MatchesStore.getMatches()).toEqual({kuba: asked});

    mockedRequest.mockResolvedValue({
      jsonCode: 200,
      nearbyMatches: {kuba: asked},
    });
    await Nearby.askToJoinNearbyFriend('kuba');
    expect(mockedRequest).toHaveBeenLastCalledWith(ASK_NEARBY_FRIEND, {
      deviceId: 'phone',
      friendId: 'kuba',
    });
    expect(MatchesStore.getMatches().kuba.asked_by_me).toBe(true);
  });
});

describe('signing out', () => {
  it('clears the server first, and forgets everything here', async () => {
    MatchesStore.setMatches({kuba: MATCH});
    await Nearby.clearNearbyBeforeSignOut(true);
    expect(sentCommands()).toEqual([CLEAR_NEARBY]);
    expect(MatchesStore.getMatches()).toEqual({});
  });

  it('does not hold sign-out up for longer than half a second', async () => {
    mockedRequest.mockReturnValue(new Promise(() => {}));
    const done = jest.fn();
    Nearby.clearNearbyBeforeSignOut(true).then(done);
    await flush();
    await advance(499);
    expect(done).not.toHaveBeenCalled();
    await advance(1);
    expect(done).toHaveBeenCalled();
  });

  it('lets a ping on its way land first, then clears', async () => {
    let answerPing: (value: Response) => void = () => {};
    mockedRequest.mockReturnValueOnce(
      new Promise(resolve => {
        answerPing = resolve;
      }),
    );
    stop = Nearby.startSendingPings('session-1');
    await advance(0);
    const done = jest.fn();
    Nearby.clearNearbyBeforeSignOut(true).then(done);
    await advance(100);
    expect(sentCommands()).toEqual([SEND_NEARBY_PING]);
    answerPing({jsonCode: 200, nearbyMatches: {kuba: MATCH}});
    await flush();
    expect(sentCommands()).toEqual([SEND_NEARBY_PING, CLEAR_NEARBY]);
    expect(done).toHaveBeenCalled();
    expect(MatchesStore.getMatches()).toEqual({});
  });

  it('stops a slow ping, and still takes half a second at most', async () => {
    mockedRequest
      .mockReturnValueOnce(
        new Promise((_resolve, reject) => {
          jest
            .mocked(HttpUtils.cancelRequests)
            .mockImplementationOnce(() => reject(new Error('AbortError')));
        }),
      )
      .mockReturnValue(new Promise(() => {}));
    stop = Nearby.startSendingPings('session-1');
    await advance(0);
    const done = jest.fn();
    Nearby.clearNearbyBeforeSignOut(true).then(done);
    await flush();
    await advance(299);
    expect(HttpUtils.cancelRequests).not.toHaveBeenCalled();
    await advance(1);
    expect(HttpUtils.cancelRequests).toHaveBeenCalledWith(SEND_NEARBY_PING);
    expect(sentCommands()).toEqual([SEND_NEARBY_PING, CLEAR_NEARBY]);
    await advance(200);
    expect(done).toHaveBeenCalled();
  });

  it('clears after a turn-off the server has not heard about', async () => {
    setPreferences({nearby_device: PHONE});
    setOwed({petr: {everything: true}});
    await Nearby.clearNearbyBeforeSignOut(true);
    expect(sentCommands()).toEqual([CLEAR_NEARBY]);
  });

  it.each([
    ['with nobody signed in', false, () => {}],
    ['without a live session', true, () => setSession(undefined)],
    ['while it is off', true, () => setPreferences({})],
    [
      'on a device it is not on for',
      true,
      () => setPreferences({nearby_enabled: true, nearby_device: TABLET}),
    ],
  ])('asks nothing %s', async (_name, isSignedIn, arrange) => {
    arrange();
    await Nearby.clearNearbyBeforeSignOut(isSignedIn);
    expect(mockedRequest).not.toHaveBeenCalled();
  });
});
