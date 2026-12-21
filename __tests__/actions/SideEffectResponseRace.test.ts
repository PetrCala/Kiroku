/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/no-api-in-views -- this test drives the API layer directly, it is not a view */

/**
 * A `makeRequestWithSideEffects` answer whose update this device already has,
 * on the real request pipeline (API -> middleware -> OnyxUpdates) with only
 * the HTTP layer stubbed.
 *
 * kiroku-api publishes a shared-session change to the caller's own channel
 * too. When that push lands before the HTTP answer, the answer's
 * `lastUpdateID` is already applied. Its onyxData must not be applied twice,
 * but the caller still needs the rest of the answer: resetting a join code
 * showed "Couldn't reset the code" although the server had reset it
 * (w6a device test, bug 1).
 */
import Onyx from 'react-native-onyx';
import type {OnyxKey, OnyxUpdate} from 'react-native-onyx';
import * as API from '@libs/API';
import {SIDE_EFFECT_REQUEST_COMMANDS} from '@libs/API/types';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import * as SharedSession from '@userActions/SharedSession';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';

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

const SOCKET_ID = '1234.5678';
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

const ME = 'user-1';
const FRIEND = 'user-2';
const SESSION_ID = 'session-1';
const OLD_CODE = 'OLD111';
const NEW_CODE = 'NEW222';
const SESSION_KEY =
  `${ONYXKEYS.COLLECTION.SHARED_SESSION}${SESSION_ID}` as const;

/** The update the push already applied: its push carried the old code. */
const APPLIED_UPDATE_ID = 42;

// Flush microtasks + a few macrotask ticks so real Onyx writes settle (jsdom
// lacks setImmediate, so avoid it).
async function settle(): Promise<void> {
  for (let i = 0; i < 8; i++) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise<void>(resolve => {
      setTimeout(resolve, 0);
    });
  }
}

function readOnyx<T>(key: OnyxKey): Promise<T | undefined> {
  return new Promise<T | undefined>(resolve => {
    // eslint-disable-next-line rulesdir/no-onyx-connect, rulesdir/prefer-onyx-connect-in-libs -- test-only Onyx read; useOnyx() requires a React render this node test doesn't have
    const connection = Onyx.connect({
      key,
      callback: (value: unknown) => {
        Onyx.disconnect(connection);
        resolve(value as T | undefined);
      },
    });
  });
}

/** An answer stamped with `lastUpdateID`, carrying `sidecar`. */
function answer(lastUpdateID: number, sidecar: Record<string, unknown>) {
  const onyxData: OnyxUpdate[] = [
    {
      onyxMethod: Onyx.METHOD.MERGE,
      key: SESSION_KEY,
      value: {join_code: NEW_CODE},
    },
  ];
  return {
    jsonCode: 200,
    onyxData,
    lastUpdateID,
    previousUpdateID: lastUpdateID - 1,
    ...sidecar,
  };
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
    [ONYXKEYS.SESSION]: {authToken: 'tok', userID: ME},
    [ONYXKEYS.CREDENTIALS]: {},
    [ONYXKEYS.IS_LOADING_APP]: false,
    [ONYXKEYS.ONYX_UPDATES_LAST_UPDATE_ID_APPLIED_TO_CLIENT]: APPLIED_UPDATE_ID,
    [SESSION_KEY]: {join_code: OLD_CODE},
  });
  await settle();
});

describe('a side-effect answer whose update is already applied', () => {
  it('still resolves the reset join code, without applying its onyxData again', async () => {
    mockXhr.mockResolvedValueOnce(
      answer(APPLIED_UPDATE_ID, {joinCode: NEW_CODE}),
    );

    await expect(SharedSession.resetSessionJoinCode(SESSION_ID)).resolves.toBe(
      NEW_CODE,
    );
    await settle();

    // The answer counts as already applied: its onyxData stays out.
    expect(await readOnyx(SESSION_KEY)).toEqual({join_code: OLD_CODE});
    expect(
      await readOnyx(ONYXKEYS.ONYX_UPDATES_LAST_UPDATE_ID_APPLIED_TO_CLIENT),
    ).toBe(APPLIED_UPDATE_ID);
  });

  it('still resolves the joined session id', async () => {
    mockXhr.mockResolvedValueOnce(
      answer(APPLIED_UPDATE_ID, {sessionId: SESSION_ID}),
    );

    await expect(SharedSession.joinSharedSession('K7QX2M')).resolves.toBe(
      SESSION_ID,
    );
  });

  it('applies the success data and resolves the same answer when the request has some', async () => {
    mockXhr.mockResolvedValueOnce(
      answer(APPLIED_UPDATE_ID, {joinCode: NEW_CODE}),
    );

    // eslint-disable-next-line rulesdir/no-api-side-effects-method -- the success-data path only a direct call reaches
    const response = await API.makeRequestWithSideEffects(
      SIDE_EFFECT_REQUEST_COMMANDS.RESET_SESSION_JOIN_CODE,
      {sessionId: SESSION_ID},
      {
        successData: [
          {
            onyxMethod: Onyx.METHOD.SET,
            key: ONYXKEYS.IS_SIDEBAR_LOADED,
            value: true,
          },
        ],
      },
    );
    await settle();

    expect(response).toEqual({
      jsonCode: 200,
      lastUpdateID: APPLIED_UPDATE_ID,
      previousUpdateID: APPLIED_UPDATE_ID - 1,
      joinCode: NEW_CODE,
    });
    expect(await readOnyx(ONYXKEYS.IS_SIDEBAR_LOADED)).toBe(true);
    expect(await readOnyx(SESSION_KEY)).toEqual({join_code: OLD_CODE});
  });

  it('still resolves the invite outcomes', async () => {
    const invites = {[FRIEND]: CONST.SHARED_SESSION.INVITE_OUTCOME.INVITED};
    mockXhr.mockResolvedValueOnce(answer(APPLIED_UPDATE_ID, {invites}));

    await expect(
      SharedSession.inviteFriendsToSession(SESSION_ID, [FRIEND]),
    ).resolves.toEqual(invites);
  });
});

describe('a side-effect answer with a new update', () => {
  it('applies its onyxData and resolves its sidecar, as before', async () => {
    mockXhr.mockResolvedValueOnce(
      answer(APPLIED_UPDATE_ID + 1, {joinCode: NEW_CODE}),
    );

    await expect(SharedSession.resetSessionJoinCode(SESSION_ID)).resolves.toBe(
      NEW_CODE,
    );
    await settle();

    expect(await readOnyx(SESSION_KEY)).toEqual({join_code: NEW_CODE});
    expect(
      await readOnyx(ONYXKEYS.ONYX_UPDATES_LAST_UPDATE_ID_APPLIED_TO_CLIENT),
    ).toBe(APPLIED_UPDATE_ID + 1);
  });
});

describe('the socket id', () => {
  it('goes with a side-effect request, so the server keeps its push off this device', async () => {
    mockXhr.mockResolvedValueOnce(
      answer(APPLIED_UPDATE_ID + 1, {joinCode: NEW_CODE}),
    );

    await SharedSession.resetSessionJoinCode(SESSION_ID);

    expect(mockXhr).toHaveBeenCalledWith(
      SIDE_EFFECT_REQUEST_COMMANDS.RESET_SESSION_JOIN_CODE,
      expect.objectContaining({
        sessionId: SESSION_ID,
        pusherSocketID: SOCKET_ID,
      }),
    );
  });
});
