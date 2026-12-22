/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) and per-user map keys are dictated by the real shapes */
/* eslint-disable rulesdir/no-onyx-connect, rulesdir/prefer-onyx-connect-in-libs -- test-only reads of the final Onyx state */
/* eslint-disable rulesdir/no-api-in-views -- the test sends a write through the real API layer, it is not a view */

/**
 * The request queue drops a write the server refuses with a 4xx and rolls it
 * back with the write's `failureData`, by itself: no response ever reaches
 * `OnyxUpdates`. `setBeforeRollback` lets whoever keeps a record that depends
 * on the data have something stored before the data is rolled back and before
 * the write is forgotten.
 *
 * Here the hook is the test's own, on the real queue with only the HTTP layer
 * stubbed.
 */
import Onyx from 'react-native-onyx';
import type {OnyxUpdate} from 'react-native-onyx';
import * as API from '@libs/API';
import {WRITE_COMMANDS} from '@libs/API/types';
import HttpsError from '@libs/Errors/HttpsError';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import * as PersistedRequests from '@userActions/PersistedRequests';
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

const ME = 'user-1';

function mergeNote(note: string): OnyxUpdate {
  return {
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
    value: {[ME]: {session: {note}}},
  };
}

const FAILURE_DATA = [mergeNote('as before')];

/** A write the server answers with a 400. */
function sendRefusedWrite(): void {
  API.write(
    WRITE_COMMANDS.UPDATE_SESSION,
    {sessionID: 'session', session: {note: 'refused'}} as never,
    {optimisticData: [mergeNote('refused')], failureData: FAILURE_DATA},
  );
}

async function settle(): Promise<void> {
  for (let i = 0; i < 20; i++) {
    // eslint-disable-next-line no-await-in-loop -- sequential tick flush
    await new Promise<void>(resolve => {
      setTimeout(resolve, 0);
    });
  }
}

/** The writes storage still holds as unsent: what a relaunch would send. */
function storedRequests(): Promise<unknown[]> {
  return new Promise(resolve => {
    const connection = Onyx.connect({
      key: ONYXKEYS.PERSISTED_REQUESTS,
      callback: (value: unknown) => {
        Onyx.disconnect(connection);
        resolve((value as unknown[] | undefined) ?? []);
      },
    });
  });
}

function storedNote(): Promise<unknown> {
  return new Promise(resolve => {
    const connection = Onyx.connect({
      key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
      callback: (value: unknown) => {
        Onyx.disconnect(connection);
        const sessions = value as
          Record<string, Record<string, {note?: string}>> | undefined;
        resolve(sessions?.[ME]?.session?.note);
      },
    });
  });
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  mockXhr.mockReset();
  mockXhr.mockImplementation(() =>
    Promise.reject(new HttpsError({message: 'Bad Request', status: '400'})),
  );
  PersistedRequests.clear();
  await Onyx.clear();
  await settle();
});

describe('the rollback of a write the server refused', () => {
  it('hands the hook the write’s failure data, and goes ahead when there is nothing to store', async () => {
    const hook = jest.fn(() => undefined);
    SequentialQueue.setBeforeRollback(hook);

    sendRefusedWrite();
    await settle();

    expect(hook.mock.calls).toEqual([[FAILURE_DATA]]);
    expect(await storedRequests()).toEqual([]);
    expect(await storedNote()).toBe('as before');
  });

  it('waits until what the hook stores is stored, with the rollback and with forgetting the write', async () => {
    let finish: () => void = () => undefined;
    SequentialQueue.setBeforeRollback(
      () =>
        new Promise<void>(resolve => {
          finish = resolve;
        }),
    );

    sendRefusedWrite();
    await settle();

    // Nothing has changed yet. An app killed now still has the write to
    // send, and is refused again.
    expect(await storedRequests()).toHaveLength(1);
    expect(await storedNote()).toBe('refused');

    finish();
    await settle();
    expect(await storedRequests()).toEqual([]);
    expect(await storedNote()).toBe('as before');
  });

  it('goes ahead all the same when the hook cannot store', async () => {
    SequentialQueue.setBeforeRollback(() =>
      Promise.reject(new Error('storage')),
    );

    sendRefusedWrite();
    await settle();

    expect(await storedRequests()).toEqual([]);
    expect(await storedNote()).toBe('as before');
  });

  it('moves on to the next write once the refused one is dealt with', async () => {
    let finish: () => void = () => undefined;
    SequentialQueue.setBeforeRollback(
      () =>
        new Promise<void>(resolve => {
          finish = resolve;
        }),
    );
    mockXhr.mockImplementation((command: string, data: {note?: string}) =>
      data.note === 'next'
        ? Promise.resolve({jsonCode: 200})
        : Promise.reject(
            new HttpsError({message: 'Bad Request', status: '400'}),
          ),
    );

    sendRefusedWrite();
    API.write(WRITE_COMMANDS.UPDATE_SESSION, {note: 'next'} as never, {});
    await settle();
    // The write behind it waits its turn.
    expect(mockXhr).toHaveBeenCalledTimes(1);

    finish();
    await settle();
    expect(mockXhr).toHaveBeenCalledTimes(2);
    expect(await storedRequests()).toEqual([]);
  });

  it('writes what the rollback hook makes of the refusal, once the rollback is due', async () => {
    let finish: () => void = () => undefined;
    SequentialQueue.setBeforeRollback(
      () =>
        new Promise<void>(resolve => {
          finish = resolve;
        }),
    );
    const refusal = new HttpsError({
      message: 'Conflict',
      status: '409',
      data: {code: 'already_claimed'},
    });
    mockXhr.mockImplementation(() => Promise.reject(refusal));
    const rollbackData = jest.fn(() => [mergeNote('as the server says')]);
    SequentialQueue.setRollbackData(rollbackData);
    try {
      sendRefusedWrite();
      await settle();
      // Not yet: it is worked out from what the device holds by then.
      expect(rollbackData).not.toHaveBeenCalled();

      finish();
      await settle();
      expect(rollbackData.mock.calls).toMatchObject([
        [{command: WRITE_COMMANDS.UPDATE_SESSION}, {data: refusal.data}],
      ]);
      expect(await storedNote()).toBe('as the server says');
    } finally {
      SequentialQueue.setRollbackData(request => request.failureData ?? []);
    }
  });
});
