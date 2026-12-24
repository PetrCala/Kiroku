/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/no-api-in-views, rulesdir/no-api-side-effects-method -- this test drives the API layer directly, it is not a view */

/**
 * What nearby friends sends and gets back leaves no trace on the phone: not in
 * the log, on success or on failure, and not in Onyx, which is written to disk
 * (docs/nearby-join.md, 4.4 and 4.5). On the real request pipeline (API ->
 * middleware -> OnyxUpdates), with only the HTTP layer stubbed.
 */
import Onyx from 'react-native-onyx';
import type {OnyxUpdate} from 'react-native-onyx';
import type {TupleToUnion} from 'type-fest';
import * as API from '@libs/API';
import {isPrivateCommand} from '@libs/API/privateCommands';
import {SIDE_EFFECT_REQUEST_COMMANDS, WRITE_COMMANDS} from '@libs/API/types';
import HttpsError from '@libs/Errors/HttpsError';
import Log from '@libs/Log';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import * as Trail from '@libs/Trail';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type Response from '@src/types/onyx/Response';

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
jest.mock('@libs/ActiveClientManager', () => ({
  isClientTheLeader: () => true,
  isReady: () => true,
}));
jest.mock('@libs/Pusher/pusher', () => ({
  getPusherSocketID: () => '1234.5678',
}));
jest.mock('@react-native-community/netinfo', () =>
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return
  require('@react-native-community/netinfo/jest/netinfo-mock'),
);
// generatePushID pulls expo-crypto (ESM), which this jest environment cannot
// transform.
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

const FRIEND = 'friend-kuba';
const COLUMN = 17696;
const ROW = 11100;
/** Any of these in a log line or in Onyx says who is near, or where. */
const SECRETS = [FRIEND, String(COLUMN), String(ROW), 'expires_at'];

const PARAMS = {
  deviceId: 'phone',
  sessionId: 'session-1',
  cell: {z: 15, x: COLUMN, y: ROW},
};
const MATCHES = {
  [FRIEND]: {at: 1, expires_at: 2, action: 'invite'},
};
const ANSWER = {
  jsonCode: 200,
  onyxData: [
    {
      onyxMethod: Onyx.METHOD.SET,
      key: CONST.NEARBY.MATCHES_KEY,
      value: MATCHES,
    } as unknown as OnyxUpdate,
  ],
};

const DIRECT_COMMANDS = [
  SIDE_EFFECT_REQUEST_COMMANDS.SEND_NEARBY_PING,
  SIDE_EFFECT_REQUEST_COMMANDS.GET_NEARBY_MATCHES,
  SIDE_EFFECT_REQUEST_COMMANDS.DISMISS_NEARBY_MATCH,
  SIDE_EFFECT_REQUEST_COMMANDS.ASK_NEARBY_FRIEND,
  SIDE_EFFECT_REQUEST_COMMANDS.CLEAR_NEARBY,
  WRITE_COMMANDS.UPDATE_NEARBY_SETTINGS,
] as const;
type DirectCommand = TupleToUnion<typeof DIRECT_COMMANDS>;

const logSpies = (['info', 'warn', 'alert', 'hmmm'] as const).map(level =>
  jest.spyOn(Log, level).mockImplementation(() => undefined),
);
const consoleSpies = (['log', 'debug', 'info', 'warn', 'error'] as const).map(
  level => jest.spyOn(console, level).mockImplementation(() => undefined),
);
const trailSpy = jest.spyOn(Trail, 'add');

const getLogged = () =>
  JSON.stringify(
    [...logSpies, ...consoleSpies, trailSpy].flatMap(spy => spy.mock.calls),
    // An error's own fields aren't listed by JSON.
    (_key, value: unknown) =>
      value instanceof Error
        ? {...value, message: value.message, stack: ''}
        : value,
  );

/** Everything a write sends, whatever the command makes of it. */
function send(command: DirectCommand): Promise<void | Response> {
  return API.makeRequestWithSideEffects(
    command as typeof SIDE_EFFECT_REQUEST_COMMANDS.SEND_NEARBY_PING,
    {...PARAMS, friendId: FRIEND, friends: {[FRIEND]: true}} as typeof PARAMS,
  );
}

async function settle(): Promise<void> {
  for (let i = 0; i < 8; i++) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise<void>(resolve => {
      setTimeout(resolve, 0);
    });
  }
}

/** Everything Onyx holds, which is everything it wrote to disk. */
async function readAllOfOnyx(): Promise<string> {
  const values = await Promise.all(
    Object.values(ONYXKEYS)
      .filter((key): key is typeof ONYXKEYS.SESSION => typeof key === 'string')
      .map(
        key =>
          new Promise<unknown>(resolve => {
            // eslint-disable-next-line rulesdir/no-onyx-connect, rulesdir/prefer-onyx-connect-in-libs -- test-only Onyx read; useOnyx() requires a React render this node test doesn't have
            const connection = Onyx.connect({
              key,
              callback: (value: unknown) => {
                Onyx.disconnect(connection);
                resolve(value);
              },
            });
          }),
      ),
  );
  return JSON.stringify(values);
}

function expectNoSecrets(text: string): void {
  SECRETS.forEach(secret => expect(text).not.toContain(secret));
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  mockXhr.mockReset();
  SequentialQueue.resetQueue();
  await Onyx.clear();
  await Onyx.multiSet({
    // Resolve NetworkStore readiness (it waits for SESSION + CREDENTIALS).
    [ONYXKEYS.SESSION]: {authToken: 'tok', userID: 'user-1'},
    [ONYXKEYS.CREDENTIALS]: {},
    [ONYXKEYS.NETWORK]: {isOffline: false},
    [ONYXKEYS.ONYX_UPDATES_LAST_UPDATE_ID_APPLIED_TO_CLIENT]: 10,
  });
  await settle();
  [...logSpies, ...consoleSpies, trailSpy].forEach(spy => spy.mockClear());
});

it.each(DIRECT_COMMANDS)('%s: an answer is not logged', async command => {
  mockXhr.mockResolvedValue(ANSWER);
  const response = await send(command);
  await settle();
  // The caller gets the matches; nobody else does.
  expect(response).toMatchObject({jsonCode: 200, nearbyMatches: MATCHES});
  expect(getLogged()).toContain(command);
  expectNoSecrets(getLogged());
  expectNoSecrets(await readAllOfOnyx());
});

it.each(DIRECT_COMMANDS)('%s: a refusal is not logged', async command => {
  mockXhr.mockRejectedValue(
    new HttpsError({message: 'refused', status: '403'}),
  );
  await expect(send(command)).rejects.toThrow('refused');
  await settle();
  expect(getLogged()).toContain(command);
  expectNoSecrets(getLogged());
});

it.each(DIRECT_COMMANDS)(
  '%s: no connection is not logged either',
  async command => {
    mockXhr.mockRejectedValue(
      new HttpsError({message: CONST.ERROR.FAILED_TO_FETCH}),
    );
    await expect(send(command)).rejects.toThrow();
    await settle();
    expectNoSecrets(getLogged());
  },
);

it('stores nothing of an answer that has to wait for missed updates', async () => {
  mockXhr.mockResolvedValue({
    ...ANSWER,
    lastUpdateID: 21,
    previousUpdateID: 20,
  });
  const response = await send(SIDE_EFFECT_REQUEST_COMMANDS.SEND_NEARBY_PING);
  await settle();
  expect(response).toMatchObject({nearbyMatches: MATCHES});
  expectNoSecrets(await readAllOfOnyx());
});

it('sends a ping with the device, the session and the square only', async () => {
  mockXhr.mockResolvedValue(ANSWER);
  await API.makeRequestWithSideEffects(
    SIDE_EFFECT_REQUEST_COMMANDS.SEND_NEARBY_PING,
    PARAMS,
  );
  const [, data] = mockXhr.mock.calls[0] as [string, Record<string, unknown>];
  // The socket id would tie the ping to a realtime connection for nothing.
  expect(data.pusherSocketID).toBeUndefined();
  expect(data).toMatchObject(PARAMS);
});

it('does not log a turn-off on its way through the queue', async () => {
  mockXhr.mockResolvedValue({jsonCode: 200, onyxData: []});
  API.write(WRITE_COMMANDS.UPDATE_NEARBY_SETTINGS, {
    deviceId: 'phone',
    friends: {[FRIEND]: false},
  });
  await settle();
  expect(mockXhr).toHaveBeenCalled();
  expectNoSecrets(getLogged());
});

it('does not log a turn-off that stays queued after the server refused the login', async () => {
  mockXhr.mockRejectedValue(
    new HttpsError({
      message: 'refused',
      status: String(CONST.JSON_CODE.NOT_AUTHENTICATED),
    }),
  );
  API.write(WRITE_COMMANDS.UPDATE_NEARBY_SETTINGS, {
    deviceId: 'phone',
    friends: {[FRIEND]: false},
  });
  await settle();
  // The queue says that it stalled, and on which command, but not for whom.
  expect(getLogged()).toContain('Request keeps failing');
  expect(getLogged()).toContain(WRITE_COMMANDS.UPDATE_NEARBY_SETTINGS);
  expectNoSecrets(getLogged());
});

it('keeps other commands in the log', () => {
  expect(isPrivateCommand('AuthenticatePusher')).toBe(true);
  expect(isPrivateCommand(WRITE_COMMANDS.OPEN_APP)).toBe(false);
});
