/**
 * The request being sent, against real Onyx: it is left out of the queue in
 * memory, and it stays in the stored queue until the server answers, because
 * storage is all an app killed mid-send has to start again from.
 */
import Onyx from 'react-native-onyx';
import * as PersistedRequests from '@userActions/PersistedRequests';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Request} from '@src/types/onyx';

function request(command: string, requestID: number): Request {
  return {command, requestID, data: {idempotencyKey: `key-${requestID}`}};
}

const DRINK = request('UpdateSession', 1);
const LOCATION = request('CaptureSessionLocation', 2);
const NOTE = request('UpdateSessionNote', 3);

/** The stored copy of the request being sent. */
const SENT_DRINK = {...DRINK, isRollbacked: true};

// Onyx tells its subscribers, `PersistedRequests` among them, a tick later.
function settle(): Promise<void> {
  return new Promise(resolve => {
    setTimeout(resolve, 0);
  });
}

function readDisk(): Promise<Request[]> {
  return new Promise(resolve => {
    // eslint-disable-next-line rulesdir/no-onyx-connect, rulesdir/prefer-onyx-connect-in-libs -- test-only Onyx read; useOnyx() requires a React render this node test doesn't have
    const connection = Onyx.connect({
      key: ONYXKEYS.PERSISTED_REQUESTS,
      callback: value => {
        Onyx.disconnect(connection);
        resolve(value ?? []);
      },
    });
  });
}

/** Queue `requests` and take the first one off to be sent. */
async function startSending(...requests: Request[]): Promise<void> {
  requests.forEach(PersistedRequests.save);
  await settle();
  PersistedRequests.processNextRequest();
  await settle();
}

beforeAll(async () => {
  Onyx.init({keys: ONYXKEYS});
  await settle();
});

describe('PersistedRequests while a request is being sent', () => {
  // Has to run first: Onyx tells of the removal of a key it never held only
  // once per process, which is the first request an app run finishes.
  it('keeps track of the next request once the one before it is removed', async () => {
    await startSending(DRINK, LOCATION);

    // What the sequential queue does when an answer arrives.
    PersistedRequests.endRequestAndRemoveFromQueue(DRINK);
    PersistedRequests.processNextRequest();
    await settle();

    expect(PersistedRequests.getOngoingRequest()).toEqual(LOCATION);
    expect(PersistedRequests.getAll()).toEqual([]);
  });

  describe('storage', () => {
    beforeEach(async () => {
      await PersistedRequests.clear();
      await settle();
    });

    it('keeps it in front of the writes queued behind it', async () => {
      await startSending(DRINK);

      PersistedRequests.save(LOCATION);
      await settle();

      expect(await readDisk()).toEqual([SENT_DRINK, LOCATION]);
      expect(PersistedRequests.getAll()).toEqual([LOCATION]);
    });

    it('keeps it when a queued write is replaced', async () => {
      await startSending(DRINK, LOCATION);

      PersistedRequests.update(0, NOTE);
      await settle();

      expect(await readDisk()).toEqual([SENT_DRINK, NOTE]);
      expect(PersistedRequests.getAll()).toEqual([NOTE]);
    });

    it('keeps it when a queued write is deleted', async () => {
      await startSending(DRINK, LOCATION, NOTE);

      PersistedRequests.deleteRequestsByIndices([0]);
      await settle();

      expect(await readDisk()).toEqual([SENT_DRINK, NOTE]);
      expect(PersistedRequests.getAll()).toEqual([NOTE]);
    });

    it('keeps it, ahead of newer writes, when it is put back to be retried', async () => {
      await startSending(DRINK);
      PersistedRequests.save(LOCATION);
      await settle();

      PersistedRequests.rollbackOngoingRequest();
      PersistedRequests.save(NOTE);
      await settle();

      expect(await readDisk()).toEqual([SENT_DRINK, LOCATION, NOTE]);
    });

    it('drops it once it is answered', async () => {
      await startSending(DRINK);
      PersistedRequests.save(LOCATION);
      await settle();

      PersistedRequests.endRequestAndRemoveFromQueue(DRINK);
      await settle();

      expect(await readDisk()).toEqual([LOCATION]);
    });

    it('does not bring it back after the queue is cleared', async () => {
      await startSending(DRINK);

      await PersistedRequests.clear();
      PersistedRequests.save(NOTE);
      await settle();

      expect(await readDisk()).toEqual([NOTE]);
    });
  });
});
