import {createStore, update} from 'idb-keyval';
import type {UseStore} from 'idb-keyval';
import Log from '@libs/Log';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Request} from '@src/types/onyx';
import type {QueueChange, StoredRequestQueue} from './types';

/**
 * Tabs share one stored queue, and each holds a copy of it that can be behind.
 * A tab that wrote its copy over the stored queue would take out what the
 * others have added since, and a drink taken out is never sent. So a tab only
 * ever changes the queue that is stored, in one transaction, which the browser
 * lets no other tab get in between.
 *
 * Onyx has no such change to offer (on web its `merge` writes whole values as
 * well), so this goes to the database Onyx keeps everything in, and then tells
 * Onyx what it tells itself when another tab stored something.
 * `StoredRequestQueue.test.ts` checks that the names below are still Onyx's.
 */
const ONYX_DATABASE = 'OnyxDB';
const ONYX_STORE = 'keyvaluepairs';
const ONYX_SYNC_KEY = 'SYNC_ONYX';

let store: UseStore | undefined;

/** Not stored yet, oldest first */
let pendingChanges: QueueChange[] = [];

function getStore(): UseStore {
  store ??= createStore(ONYX_DATABASE, ONYX_STORE);
  return store;
}

/** Have Onyx read the queue again, in the other tabs and in this one. */
function announceChange() {
  localStorage.setItem(ONYX_SYNC_KEY, ONYXKEYS.PERSISTED_REQUESTS);
  localStorage.removeItem(ONYX_SYNC_KEY);
  // The browser tells the other tabs only.
  window.dispatchEvent(
    new StorageEvent('storage', {
      key: ONYX_SYNC_KEY,
      newValue: ONYXKEYS.PERSISTED_REQUESTS,
    }),
  );
}

async function storeChange(
  change: QueueChange,
  storeWhole: () => Promise<void>,
): Promise<void> {
  pendingChanges = [...pendingChanges, change];
  try {
    await update<Request[]>(
      ONYXKEYS.PERSISTED_REQUESTS,
      stored => change(stored ?? []),
      getStore(),
    );
  } catch (error) {
    Log.hmmm('[StoredRequestQueue] Storing the whole queue instead', {error});
    await storeWhole();
    return;
  } finally {
    pendingChanges = pendingChanges.filter(pending => pending !== change);
  }
  announceChange();
}

function withPendingChanges(stored: Request[]): Request[] {
  return pendingChanges.reduce((queue, change) => change(queue), stored);
}

const storedRequestQueue: StoredRequestQueue = {
  storeChange,
  withPendingChanges,
};

export default storedRequestQueue;
