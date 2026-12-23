import Onyx from 'react-native-onyx';
import type {OnyxUpdate} from 'react-native-onyx';
import * as ActiveClientManager from '@libs/ActiveClientManager';
import type {HttpsErrorData} from '@libs/Errors/HttpsError';
import Log from '@libs/Log';
import * as Request from '@libs/Request';
import RequestThrottle from '@libs/RequestThrottle';
import * as Trail from '@libs/Trail';
import * as PersistedRequests from '@userActions/PersistedRequests';
import * as QueuedOnyxUpdates from '@userActions/QueuedOnyxUpdates';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type OnyxRequest from '@src/types/onyx/Request';
import type {ConflictData} from '@src/types/onyx/Request';
import * as NetworkStore from './NetworkStore';

type RequestError = Error & {
  name?: string;
  message?: string;
  status?: string;
  data?: HttpsErrorData;
};

// Set only while `isReadyPromise` is unresolved.
let resolveIsReadyPromise: (() => void) | undefined;

// Resolved from the start, so that the queue starts working as soon as the page loads
let isReadyPromise: Promise<unknown> = Promise.resolve();

let isSequentialQueueRunning = false;
let currentRequestPromise: Promise<void> | null = null;
let isQueuePaused = false;
const sequentialQueueRequestThrottle = new RequestThrottle('SequentialQueue');

/**
 * 4xx statuses that say "try again later" rather than "this payload is wrong":
 * the request timed out (408), the server won't take it yet (425), or it is
 * throttling (429, which kiroku-api also answers while an idempotent original
 * is still running).
 */
const RETRYABLE_CLIENT_ERROR_STATUSES: ReadonlySet<number> = new Set([
  CONST.HTTP_STATUS.REQUEST_TIMEOUT,
  CONST.HTTP_STATUS.TOO_EARLY,
  CONST.HTTP_STATUS.TOO_MANY_REQUESTS,
]);

/**
 * Whether a failed request is dropped from the persisted queue at once instead
 * of being retried. Only a deterministic client error qualifies: an actual
 * server response with a non-retryable 4xx status, meaning the server
 * actively rejected this exact payload and replaying it can never succeed.
 * Retrying it would only resend a known rejection while every write queued
 * behind it waits (kiroku-api answers a session op it can't apply with a 422
 * for exactly this reason).
 *
 * Everything else is transient by nature: network-layer failures carry no
 * response at all (fetch failure, timeout, a reauth attempt while offline),
 * and 5xx / 408 / 425 / 429 mean the server is unhealthy, slow or throttling.
 * Dropping a persisted write on those destroys user data that would have
 * delivered once conditions recovered (an offline-logged drinking session,
 * for example), so such requests are retried and, once the budget runs out,
 * stay queued for the next flush trigger.
 */
function isDroppableFailure(error: RequestError): boolean {
  const status = Number(error.status);
  if (!Number.isFinite(status) || status <= 0) {
    // No (parseable) server response: a network-layer failure.
    return false;
  }
  return (
    status >= 400 &&
    status < 500 &&
    !RETRYABLE_CLIENT_ERROR_STATUSES.has(status)
  );
}

/**
 * Whether the server took the user's token for an expired one, and then the
 * fresh one too (see `Reauthentication`). That says nothing about the write, so
 * it is kept. It is also not worth the usual retries: each of them refreshes
 * the token again, and seconds later the answer is the same.
 */
function isTokenRefusal(error: RequestError): boolean {
  return Number(error.status) === CONST.JSON_CODE.NOT_AUTHENTICATED;
}

/**
 * Starts storing whatever has to be stored before `failureData` is applied,
 * and returns a promise that settles once it is. `undefined` when nothing has
 * to be.
 */
type BeforeRollback = (
  failureData: OnyxUpdate[],
) => Promise<unknown> | undefined;

let beforeRollback: BeforeRollback = () => undefined;

/**
 * A rollback puts back what the device held when the write was made, which
 * may no longer be what the server holds. This lets whoever keeps a record
 * that depends on the data have it stored before the data is rolled back
 * (`OnyxUpdates` does, for the session history). The queue itself knows
 * nothing about the data.
 */
function setBeforeRollback(callback: BeforeRollback) {
  beforeRollback = callback;
}

/**
 * What rolls a refused write back, given what the server said. The write's own
 * failure data unless whoever makes the write knows better.
 */
type RollbackData = (request: OnyxRequest, error: RequestError) => OnyxUpdate[];

let getRollbackData: RollbackData = request => request.failureData ?? [];

/**
 * Failure data is written before the write is sent, so it can say neither why
 * the server refused nor what has changed on the device since. This lets
 * whoever makes the writes work the rollback out when it happens
 * (`SessionOpRejections`, for session ops). The queue itself knows nothing
 * about the data.
 */
function setRollbackData(callback: RollbackData) {
  getRollbackData = callback;
}

/**
 * Rolls a refused write back: at once, unless something has to be stored
 * first, and then once that is stored. In that case it returns a promise that
 * settles when the rollback has started, for the caller to keep the request
 * queued until then.
 */
function rollBack(
  request: OnyxRequest,
  error: RequestError,
): Promise<void> | undefined {
  const stored = beforeRollback(request.failureData ?? []);
  if (!stored) {
    Onyx.update(getRollbackData(request, error));
    return undefined;
  }
  return (
    stored
      // Stored or not, there is nothing more to wait for.
      .catch(() => undefined)
      .then(() => {
        Onyx.update(getRollbackData(request, error));
      })
  );
}

/**
 * Leaves a request that failed for now at the front of the queue, with the rest
 * behind it, until the next flush trigger (reconnection, app foreground, a new
 * write, a changed password or email) sends it again with a fresh budget.
 * Dropping on transient failures silently destroyed offline-queued session
 * writes during flaky-network windows.
 */
function stall(request: OnyxRequest, error: RequestError) {
  Trail.add('queue_stalled', {command: request.command, status: error.status});
  Log.info(
    '[SequentialQueue] Request keeps failing; keeping it queued for the next flush trigger.',
    false,
    {error, request},
  );
  sequentialQueueRequestThrottle.clear();
  // Unblock `waitForIdle()` waiters the same way the offline early-return
  // does: the queue is intentionally stalled, and holding reads hostage to an
  // unreachable server helps nobody.
  resolveIsReadyPromise?.();
}

/**
 * Puts the queue into a paused state so that no requests will be processed
 */
function pause() {
  if (isQueuePaused) {
    Log.info('[SequentialQueue] Queue already paused');
    return;
  }

  Log.info('[SequentialQueue] Pausing the queue');
  isQueuePaused = true;
}

/**
 * Gets the current Onyx queued updates, apply them and clear the queue if the queue is not paused.
 */
function flushOnyxUpdatesQueue() {
  // The only situation where the queue is paused is if we found a gap between the app current data state and our server's. If that happens,
  // we'll trigger async calls to make the client updated again. While we do that, we don't want to insert anything in Onyx.
  if (isQueuePaused) {
    Log.info('[SequentialQueue] Queue already paused');
    return;
  }
  QueuedOnyxUpdates.flushQueue();
}

/**
 * Process any persisted requests, when online, one at a time until the queue is empty.
 *
 * If a request fails due to some kind of network error, such as a request being throttled or when our backend is down, then we retry it with an exponential back off process until a response
 * is successfully returned. The first time a request fails we set a random, small, initial wait time. After waiting, we retry the request. If there are subsequent failures the request wait
 * time is doubled creating an exponential back off in the frequency of requests hitting the server. Since the initial wait time is random and it increases exponentially, the load of
 * requests to our backend is evenly distributed and it gradually decreases with time, which helps the servers catch up.
 */
function process(): Promise<void> {
  // When the queue is paused, return early. This prevents any new requests from happening. The queue will be flushed again when the queue is unpaused.
  if (isQueuePaused) {
    Log.info('[SequentialQueue] Unable to process. Queue is paused.');
    return Promise.resolve();
  }

  if (NetworkStore.isOffline()) {
    Log.info('[SequentialQueue] Unable to process. We are offline.');
    return Promise.resolve();
  }

  const persistedRequests = PersistedRequests.getAll();
  if (persistedRequests.length === 0) {
    Log.info('[SequentialQueue] Unable to process. No requests to process.');
    return Promise.resolve();
  }

  const requestToProcess = PersistedRequests.processNextRequest();
  if (!requestToProcess) {
    Log.info('[SequentialQueue] Unable to process. No next request to handle.');
    return Promise.resolve();
  }

  Trail.add('request_sent', {command: requestToProcess.command});

  // Set the current request to a promise awaiting its processing so that getCurrentRequest can be used to take some action after the current request has processed.
  currentRequestPromise = Request.processWithMiddleware(requestToProcess, true)
    .then(response => {
      Trail.add('request_answered', {
        command: requestToProcess.command,
        status: response?.jsonCode,
      });

      // A response might indicate that the queue should be paused. This happens when a gap in onyx updates is detected between the client and the server and
      // that gap needs resolved before the queue can continue.
      if (response?.shouldPauseQueue) {
        Log.info(
          "[SequentialQueue] Handled 'shouldPauseQueue' in response. Pausing the queue.",
        );
        pause();
      }

      Log.info(
        '[SequentialQueue] Removing persisted request because it was processed successfully.',
        false,
        {request: requestToProcess},
      );
      PersistedRequests.endRequestAndRemoveFromQueue(requestToProcess);
      sequentialQueueRequestThrottle.clear();
      return process();
    })
    .catch((error: RequestError) => {
      // On sign out we cancel any in flight requests from the user. Since that user is no longer signed in their requests should not be retried.
      // Duplicate records don't need to be retried as they just mean the record already exists on the server
      if (
        error.name === CONST.ERROR.REQUEST_CANCELLED ||
        error.message === CONST.ERROR.DUPLICATE_RECORD
      ) {
        Log.info(
          "[SequentialQueue] Removing persisted request because it failed and doesn't need to be retried.",
          false,
          {error, request: requestToProcess},
        );
        PersistedRequests.endRequestAndRemoveFromQueue(requestToProcess);
        sequentialQueueRequestThrottle.clear();
        return process();
      }

      if (isTokenRefusal(error)) {
        PersistedRequests.rollbackOngoingRequest();
        stall(requestToProcess, error);
        return undefined;
      }

      // The server deterministically rejected this exact payload (see
      // `isDroppableFailure`): drop it now and roll it back through its
      // failure data, rather than resending a known rejection through the
      // whole retry backoff while the writes queued behind it wait.
      if (isDroppableFailure(error)) {
        const rolledBack = rollBack(requestToProcess, error);
        // A permission refusal (460) is called out separately from every other
        // deterministic rejection: it means the caller may not make this
        // change, not that the payload was malformed, and it is the failure
        // the Sessions v2 write protocol relies on taking a different path
        // from a network error (RFC §5.3, upstream's `jsonCode` 460). The
        // handling is the same (drop it and roll it back), but a reader of
        // the logs should not have to guess which kind of 4xx it was.
        const isPermissionDenied =
          Number(error.status) === CONST.HTTP_STATUS.PERMISSION_DENIED;
        Log.info(
          isPermissionDenied
            ? '[SequentialQueue] Removing persisted request because the caller is not allowed to make this change.'
            : '[SequentialQueue] Removing persisted request because the server rejected it.',
          false,
          {error, request: requestToProcess},
        );
        Trail.writeRejected(requestToProcess.command, error.status);
        const drop = () => {
          PersistedRequests.endRequestAndRemoveFromQueue(requestToProcess);
          sequentialQueueRequestThrottle.clear();
          return process();
        };
        // The request stays queued until what the rollback waits for is
        // stored. Dropped any sooner, an app killed in between would hold the
        // write's optimistic data with nothing left to send and nothing on
        // record about it. Killed before, it sends the write again and is
        // refused again.
        return rolledBack ? rolledBack.then(drop) : drop();
      }

      PersistedRequests.rollbackOngoingRequest();
      return (
        sequentialQueueRequestThrottle
          .sleep(error, requestToProcess.command)
          .then(process)
          // The retry budget is exhausted on a transient failure (network-layer,
          // 5xx, 408, 425, 429).
          .catch(() => stall(requestToProcess, error))
      );
    });

  return currentRequestPromise;
}

function flush() {
  // When the queue is paused, return early. This will keep an requests in the queue and they will get flushed again when the queue is unpaused
  if (isQueuePaused) {
    Log.info('[SequentialQueue] Unable to flush. Queue is paused.');
    return;
  }

  if (isSequentialQueueRunning) {
    Log.info('[SequentialQueue] Unable to flush. Queue is already running.');
    return;
  }

  if (PersistedRequests.getAll().length === 0 && QueuedOnyxUpdates.isEmpty()) {
    Log.info(
      '[SequentialQueue] Unable to flush. No requests or queued Onyx updates to process.',
    );
    // The writes a paused queue held may be gone (a sign-out clears them), and
    // then nothing else would let the reads behind them go.
    resolveIsReadyPromise?.();
    return;
  }

  // ONYXKEYS.PERSISTED_REQUESTS is shared across clients, thus every client/tab will have a copy
  // It is very important to only process the queue from leader client otherwise requests will be duplicated.
  if (!ActiveClientManager.isClientTheLeader()) {
    Log.info('[SequentialQueue] Unable to flush. Client is not the leader.');
    return;
  }

  isSequentialQueueRunning = true;

  // Reset the isReadyPromise so that the queue will be flushed as soon as the request is finished. One that is
  // still unresolved (the queue was paused with writes left) is kept: replaced, it would never release its reads.
  if (!resolveIsReadyPromise) {
    isReadyPromise = new Promise<void>(resolve => {
      resolveIsReadyPromise = () => {
        resolveIsReadyPromise = undefined;
        resolve();
      };
    });
  }

  // Ensure persistedRequests are read from storage before proceeding with the queue
  const connection = Onyx.connect({
    key: ONYXKEYS.PERSISTED_REQUESTS,
    // We exceptionally opt out of reusing the connection here to avoid extra callback calls due to
    // an existing connection already made in PersistedRequests.ts.
    reuseConnection: false,
    callback: () => {
      Onyx.disconnect(connection);
      process().finally(() => {
        Log.info('[SequentialQueue] Finished processing queue.');
        isSequentialQueueRunning = false;
        if (
          NetworkStore.isOffline() ||
          PersistedRequests.getAll().length === 0
        ) {
          resolveIsReadyPromise?.();
        }
        currentRequestPromise = null;

        // The queue can be paused when we sync the data with backend so we should only update the Onyx data when the queue is empty
        if (PersistedRequests.getAll().length === 0) {
          flushOnyxUpdatesQueue();
        }
      });
    },
  });
}

/**
 * Unpauses the queue and flushes all the requests that were in it or were added to it while paused
 */
function unpause() {
  if (!isQueuePaused) {
    Log.info(
      '[SequentialQueue] Unable to unpause queue. We are already processing.',
    );
    return;
  }

  const numberOfPersistedRequests = PersistedRequests.getAll().length || 0;
  Log.info(
    `[SequentialQueue] Unpausing the queue and flushing ${numberOfPersistedRequests} requests`,
  );
  isQueuePaused = false;
  flush();
}

function isRunning(): boolean {
  return isSequentialQueueRunning;
}

// Flush the queue when the connection resumes. Each online window also gets a
// fresh retry budget: the throttle counter only resets on success or drop, so
// without this, brief dead windows (VPN black-hole, airplane-mode toggles)
// would each burn a few of the lifetime retries and an offline-queued write
// could exhaust its budget cumulatively across flaps. `resetBudget` (never
// `clear`) so an armed retry timer keeps its resolve.
NetworkStore.onReconnection(() => {
  sequentialQueueRequestThrottle.resetBudget();
  flush();
});

function handleConflictActions(
  conflictAction: ConflictData,
  newRequest: OnyxRequest,
) {
  if (conflictAction.type === 'push') {
    PersistedRequests.save(newRequest);
  } else if (conflictAction.type === 'replace') {
    PersistedRequests.update(
      conflictAction.index,
      conflictAction.request ?? newRequest,
    );
  } else if (conflictAction.type === 'delete') {
    PersistedRequests.deleteRequestsByIndices(conflictAction.indices);
    if (conflictAction.pushNewRequest) {
      PersistedRequests.save(newRequest);
    }
    if (conflictAction.nextAction) {
      handleConflictActions(conflictAction.nextAction, newRequest);
    }
  } else {
    Log.info(
      `[SequentialQueue] No action performed to command ${newRequest.command} and it will be ignored.`,
    );
  }
}

function push(newRequest: OnyxRequest): Promise<void> {
  // A write made at launch can be ahead of the stored queue. Saved then, it
  // would replace whatever an earlier run left unsent, so it waits.
  if (!PersistedRequests.hasLoaded()) {
    return new Promise(resolve => {
      PersistedRequests.onLoad(() => resolve(push(newRequest)));
    });
  }

  const {checkAndFixConflictingRequest} = newRequest;

  if (checkAndFixConflictingRequest) {
    const requests = PersistedRequests.getAll();
    const {conflictAction} = checkAndFixConflictingRequest(
      requests,
      newRequest,
    );
    Log.info(
      `[SequentialQueue] Conflict action for command ${newRequest.command} - ${conflictAction.type}:`,
    );

    // don't try to serialize a function.
    // eslint-disable-next-line no-param-reassign
    delete newRequest.checkAndFixConflictingRequest;
    handleConflictActions(conflictAction, newRequest);
  } else {
    // Add request to Persisted Requests so that it can be retried if it fails
    PersistedRequests.save(newRequest);
  }

  // The request is persisted synchronously above, so the returned promise can resolve immediately.
  // If we are offline we don't need to trigger the queue to empty as it will happen when we come back online
  if (NetworkStore.isOffline()) {
    return Promise.resolve();
  }

  // If the queue is running this request will run once it has finished processing the current batch
  if (isSequentialQueueRunning) {
    isReadyPromise.then(flush);
    return Promise.resolve();
  }

  flush();
  return Promise.resolve();
}

// Updates an earlier run had answers for and did not apply are applied when the
// queue drains, as they would have been then. With nothing left to send nothing
// would drain it, so it is flushed here.
QueuedOnyxUpdates.restored.then(() => {
  const connection = Onyx.connectWithoutView({
    key: ONYXKEYS.PERSISTED_REQUESTS,
    callback: () => {
      Onyx.disconnect(connection);
      // Requests still to be sent are left to the usual triggers.
      if (PersistedRequests.getAll().length > 0) {
        return;
      }
      flush();
    },
  });
});

/**
 * Returns a promise that resolves when the sequential queue is done processing all persisted write requests.
 */
function waitForIdle(): Promise<unknown> {
  return isReadyPromise;
}

/**
 * Clear any pending requests during test runs
 * This is to prevent previous requests interfering with other tests
 */
function resetQueue(): void {
  isSequentialQueueRunning = false;
  currentRequestPromise = null;
  isQueuePaused = false;
  resolveIsReadyPromise?.();
  isReadyPromise = Promise.resolve();
}

export {
  flush,
  isRunning,
  push,
  waitForIdle,
  pause,
  unpause,
  process,
  resetQueue,
  sequentialQueueRequestThrottle,
  setBeforeRollback,
  setRollbackData,
};
export type {RequestError};
