import isEqual from 'lodash/isEqual';
import Onyx from 'react-native-onyx';
import Log from '@libs/Log';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Request} from '@src/types/onyx';

/**
 * `request` marked as one the server may have seen: it is never merged into,
 * only queued behind (see `RequestConflictUtils`).
 */
function markAsAttempted(request: Request): Request {
  return {...request, isRollbacked: true};
}

let persistedRequests: Request[] = [];
let ongoingRequest: Request | null = null;

/** Told when a request is added to the queue or leaves it. */
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach(listener => listener());
}

/**
 * Whether the queue an earlier run left in storage has been read. Until then
 * `persistedRequests` is empty, and saving it would replace that queue.
 */
let isLoaded = false;
let loadListeners: Array<() => void> = [];

Onyx.connect({
  key: ONYXKEYS.PERSISTED_REQUESTS,
  callback: val => {
    Log.info('[PersistedRequests] hit Onyx connect callback', false, {
      isValNullish: val == null,
    });
    persistedRequests = val ?? [];

    if (ongoingRequest && persistedRequests.length > 0) {
      const nextRequestToProcess = persistedRequests.at(0);

      // Storage holds the request being sent at the front (see `toStoredQueue`),
      // marked or not. Take it off here so it isn't processed twice.
      if (
        nextRequestToProcess &&
        isEqual(
          markAsAttempted(nextRequestToProcess),
          markAsAttempted(ongoingRequest),
        )
      ) {
        persistedRequests = persistedRequests.slice(1);
      }
    }
    notify();

    isLoaded = true;
    const waiting = loadListeners;
    loadListeners = [];
    waiting.forEach(listener => listener());
  },
});
Onyx.connect({
  key: ONYXKEYS.PERSISTED_ONGOING_REQUESTS,
  callback: val => {
    ongoingRequest = val ?? null;
  },
});

/**
 * This promise is only used by tests. DO NOT USE THIS PROMISE IN THE APPLICATION CODE
 */
function clear() {
  ongoingRequest = null;
  Onyx.set(ONYXKEYS.PERSISTED_ONGOING_REQUESTS, null);
  return Onyx.set(ONYXKEYS.PERSISTED_REQUESTS, []);
}

function hasLoaded(): boolean {
  return isLoaded;
}

/**
 * Calls `listener` from the Onyx callback that delivers the stored queue, so
 * whatever it saves lands behind that queue and ahead of any later write. Only
 * for while `hasLoaded` is false.
 */
function onLoad(listener: () => void) {
  loadListeners.push(listener);
}

function getLength(): number {
  // Making it backwards compatible with the old implementation
  return persistedRequests.length + (ongoingRequest ? 1 : 0);
}

/**
 * What storage has to hold: `requests` behind the one being sent, if any. The
 * queue in memory leaves that one out, so it isn't sent twice or merged into,
 * but storage is all a restart has, so a request stays there until the server
 * answers it. A restart can't tell whether the server got it, hence the mark.
 */
function toStoredQueue(requests: Request[]): Request[] {
  return ongoingRequest
    ? [markAsAttempted(ongoingRequest), ...requests]
    : requests;
}

function save(requestToPersist: Request) {
  // If the command is not in the keepLastInstance array, add the new request as usual
  const requests = [...persistedRequests, requestToPersist];
  persistedRequests = requests;
  Onyx.set(ONYXKEYS.PERSISTED_REQUESTS, toStoredQueue(requests)).then(() => {
    Log.info(
      `[SequentialQueue] '${requestToPersist.command}' command queued. Queue length is ${getLength()}`,
    );
  });
}

function endRequestAndRemoveFromQueue(requestToRemove: Request) {
  ongoingRequest = null;
  /**
   * We only remove the first matching request because the order of requests matters.
   * If we were to remove all matching requests, we can end up with a final state that is different than what the user intended.
   */
  const requests = [...persistedRequests];
  const index = requests.findIndex(persistedRequest =>
    isEqual(persistedRequest, requestToRemove),
  );

  if (index !== -1) {
    requests.splice(index, 1);
  }

  persistedRequests = requests;
  // Here as well as on the stored queue's callback: if the stored queue had
  // already dropped the request, the value written below is the same one.
  notify();

  Onyx.multiSet({
    [ONYXKEYS.PERSISTED_REQUESTS]: persistedRequests,
    // Removed only if this request was stored there. Onyx reports a removal a
    // tick later, even of a key it never held, and by then the next request is
    // being sent and would be forgotten.
    ...(requestToRemove.persistWhenOngoing
      ? {[ONYXKEYS.PERSISTED_ONGOING_REQUESTS]: null}
      : {}),
  }).then(() => {
    Log.info(
      `[SequentialQueue] '${requestToRemove.command}' removed from the queue. Queue length is ${getLength()}`,
    );
  });
}

function deleteRequestsByIndices(indices: number[]) {
  // Create a Set from the indices array for efficient lookup
  const indicesSet = new Set(indices);

  // Create a new array excluding elements at the specified indices
  persistedRequests = persistedRequests.filter(
    (_, index) => !indicesSet.has(index),
  );

  // Update the persisted requests in storage or state as necessary
  Onyx.set(ONYXKEYS.PERSISTED_REQUESTS, toStoredQueue(persistedRequests)).then(
    () => {
      Log.info(
        `Multiple (${indices.length}) requests removed from the queue. Queue length is ${persistedRequests.length}`,
      );
    },
  );
}

function update(oldRequestIndex: number, newRequest: Request) {
  const requests = [...persistedRequests];
  const oldRequest = requests.at(oldRequestIndex);
  Log.info('[PersistedRequests] Updating a request', false, {
    oldRequest,
    newRequest,
    oldRequestIndex,
  });
  requests.splice(oldRequestIndex, 1, newRequest);
  persistedRequests = requests;
  Onyx.set(ONYXKEYS.PERSISTED_REQUESTS, toStoredQueue(requests));
}

function processNextRequest(): Request | null {
  if (ongoingRequest) {
    Log.info(
      `Ongoing Request already set returning same one ${ongoingRequest.commandName}`,
    );
    return ongoingRequest;
  }

  // You must handle the case where there are no requests to process
  if (persistedRequests.length === 0) {
    throw new Error('No requests to process');
  }

  // Take the request off a NEW array instead of shift()ing in place: the
  // current array is the value `save()` handed to Onyx.set, and Onyx writes
  // it to storage asynchronously. Mutating it here can empty it before the
  // write happens, so the request never reaches disk and a restart loses it.
  const [nextRequest, ...remainingRequests] = persistedRequests;
  ongoingRequest = nextRequest ?? null;
  persistedRequests = remainingRequests;

  if (ongoingRequest && ongoingRequest.persistWhenOngoing) {
    Onyx.set(ONYXKEYS.PERSISTED_ONGOING_REQUESTS, ongoingRequest);
  }

  return ongoingRequest;
}

function rollbackOngoingRequest() {
  if (!ongoingRequest) {
    return;
  }

  // Prepend ongoingRequest to persistedRequests
  persistedRequests = [markAsAttempted(ongoingRequest), ...persistedRequests];

  // Clear the ongoingRequest
  ongoingRequest = null;
}

/** Follow additions to the queue and removals from it, for `useSyncExternalStore`. */
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Every request the server hasn't answered. Read this, not the queue's Onyx
 * keys, to know what's unsent: the request being sent drops out of the stored
 * queue as soon as another one is added.
 */
function getUnanswered(): Request[] {
  return ongoingRequest
    ? [ongoingRequest, ...persistedRequests]
    : persistedRequests;
}

function getAll(): Request[] {
  return persistedRequests;
}

function getOngoingRequest(): Request | null {
  return ongoingRequest;
}

export {
  clear,
  hasLoaded,
  onLoad,
  save,
  getAll,
  endRequestAndRemoveFromQueue,
  update,
  getLength,
  getOngoingRequest,
  getUnanswered,
  subscribe,
  processNextRequest,
  rollbackOngoingRequest,
  deleteRequestsByIndices,
};
