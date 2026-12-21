import type {OnyxUpdate} from 'react-native-onyx';
import Onyx from 'react-native-onyx';
import * as SessionWindow from '@libs/SessionWindow';
import type {Merge} from 'type-fest';
import {SIDE_EFFECT_REQUEST_COMMANDS, WRITE_COMMANDS} from '@libs/API/types';
import Log from '@libs/Log';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import PusherUtils from '@libs/PusherUtils';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  OnyxUpdateEvent,
  OnyxUpdatesFromServer,
  Request,
} from '@src/types/onyx';
import type Response from '@src/types/onyx/Response';
import {isEmptyObject} from '@src/types/utils/EmptyObject';
import * as PersistedRequests from './PersistedRequests';
import * as QueuedOnyxUpdates from './QueuedOnyxUpdates';

// This key needs to be separate from ONYXKEYS.ONYX_UPDATES_FROM_SERVER so that it can be updated without triggering the callback when the server IDs are updated. If that
// callback were triggered it would lead to duplicate processing of server updates.
let lastUpdateIDAppliedToClient: number | undefined = 0;
Onyx.connect({
  key: ONYXKEYS.ONYX_UPDATES_LAST_UPDATE_ID_APPLIED_TO_CLIENT,
  callback: val => (lastUpdateIDAppliedToClient = val),
});

// A write the server answers with a 4xx never comes back as a response: the
// request queue drops it and rolls it back by itself. It is told here what
// has to be stored before that (`SessionWindow`, "Data that may not match the
// server"), the same as for a refusal that does come back as an answer.
SequentialQueue.setStoredBeforeRollback(failureData =>
  SessionWindow.getRollbackMarkUpdates(failureData),
);

// This promise is used to ensure pusher events are always processed in the order they are received,
// even when such events are received over multiple separate pusher updates.
let pusherEventsPromise = Promise.resolve();

let airshipEventsPromise = Promise.resolve();

/** The response's `lastUpdateID` as a number, or `undefined` when it has none. */
function getResponseUpdateID(response: Response): number | undefined {
  if (response.lastUpdateID === undefined || response.lastUpdateID === null) {
    return undefined;
  }
  const lastUpdateID = Number(response.lastUpdateID);
  return Number.isFinite(lastUpdateID) ? lastUpdateID : undefined;
}

/** An update id out of a response field or a request param, if it is one. */
function toUpdateID(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  const updateID = Number(value);
  return Number.isInteger(updateID) && updateID >= 0 ? updateID : undefined;
}

/**
 * The update a response's data starts after, for a response that carries
 * updates from the user's log:
 *
 * - a write's answer names it (`previousUpdateID`): the update the write
 *   published is the next one;
 * - a replay of the log (`GET /v1/updates`, an incremental reconnect) starts
 *   after the `updateIDFrom` it was asked for.
 *
 * `undefined` for a response that is neither. Together with `lastUpdateID`
 * this is the range of updates whose data the response holds, which is
 * recorded once that data is stored (`SessionWindow`).
 */
function getResponsePreviousUpdateID(
  request: Request,
  response: Response,
): number | undefined {
  const named = toUpdateID(response.previousUpdateID);
  if (named !== undefined) {
    return named;
  }
  const isLogReplay =
    request.command === SIDE_EFFECT_REQUEST_COMMANDS.RECONNECT_APP ||
    request.command === SIDE_EFFECT_REQUEST_COMMANDS.GET_MISSING_ONYX_MESSAGES;
  return isLogReplay ? toUpdateID(request.data?.updateIDFrom) : undefined;
}

/**
 * The same for a push. A push carries the one update it is stamped with, so
 * its data starts after the update before that one, unless the push names an
 * earlier one itself.
 */
function getPushPreviousUpdateID(
  previousUpdateID: unknown,
  lastUpdateID: unknown,
): number | undefined {
  const last = toUpdateID(lastUpdateID);
  if (last === undefined || last === 0) {
    return undefined;
  }
  const named = toUpdateID(previousUpdateID);
  return named !== undefined && named > 0 && named < last ? named : last - 1;
}

/**
 * Fill in the placeholders a request's success data may carry for values only
 * known once the response arrives (`CONST.ONYX_UPDATE_TEMPLATE`). Requests are
 * persisted as JSON, so a placeholder is a plain string; this walks the update
 * values and swaps it for the response's `lastUpdateID`. A response without a
 * usable id resolves the placeholder to `null`, which a merge treats as
 * "remove the field", so a stamp is never written from a made-up value.
 */
function resolveResponseTemplates(
  updates: OnyxUpdate[],
  response: Response,
): OnyxUpdate[] {
  const lastUpdateID = getResponseUpdateID(response);
  const resolved =
    lastUpdateID !== undefined && lastUpdateID > 0 ? lastUpdateID : null;
  const resolveValue = (value: unknown): unknown => {
    if (value === CONST.ONYX_UPDATE_TEMPLATE.LAST_UPDATE_ID) {
      return resolved;
    }
    if (Array.isArray(value)) {
      return value.map(resolveValue);
    }
    if (value && typeof value === 'object') {
      return Object.fromEntries(
        Object.entries(value as Record<string, unknown>).map(([key, entry]) => [
          key,
          resolveValue(entry),
        ]),
      );
    }
    return value;
  };
  return updates.map(
    update => ({...update, value: resolveValue(update.value)}) as OnyxUpdate,
  );
}

/** The update ids `apply` reads off before it applies a response. */
type UpdateIDsAtApply = {
  /** The last update the device had applied before this one */
  appliedUpdateID: number;

  /**
   * The update the response's data starts after. `undefined` when the data is
   * not applied as an update: it is skipped, or the response is not one.
   */
  previousUpdateID: number | undefined;
};

/**
 * The users whose whole sessions snapshot a response's onyxData replaces.
 * kiroku-api's `app/open` (and a full reconnect) clean-replace the caller's
 * entry in `cachedDrinkingSessions` with a merge of `null` followed by a merge
 * of the sessions, so the tell is one uid that is set to `null` by one update
 * and to an object by another. A friend's eviction sets a uid to `null` alone,
 * and a session echo nests its `null` one level deeper, so neither matches.
 */
function getReplacedSnapshotUserIDs(onyxData: OnyxUpdate[]): string[] {
  const cleared = new Set<string>();
  const filled = new Set<string>();
  onyxData.forEach(update => {
    if (
      update.key !== ONYXKEYS.CACHED_DRINKING_SESSIONS ||
      update.onyxMethod !== Onyx.METHOD.MERGE ||
      !update.value ||
      typeof update.value !== 'object'
    ) {
      return;
    }
    Object.entries(update.value as Record<string, unknown>).forEach(
      ([uid, entry]) => {
        if (entry === null) {
          cleared.add(uid);
        } else if (entry && typeof entry === 'object') {
          filled.add(uid);
        }
      },
    );
  });
  return [...cleared].filter(uid => filled.has(uid));
}

/**
 * What applying a response takes, in the order it has to reach storage
 * (`SessionWindow`, "The order things are stored in").
 */
type BookkeptResponse = {
  /** What stops being true: stored before the data is applied */
  before: OnyxUpdate[];

  /**
   * The response's onyxData with what goes in its batch, if there is any.
   * Called when the data is about to be applied, since part of it is judged
   * against what the device holds at that moment.
   */
  getOnyxData: () => OnyxUpdate[] | undefined;

  /** What the data proves, to be asked for and stored once the data is */
  after: () => OnyxUpdate[];
};

/**
 * The response's onyxData with what the app records about the sessions in it:
 *
 * - how far back the map now reaches, whether a full snapshot leaves the
 *   sessions older than its window in place, and which updates the data
 *   covers (`SessionWindow`). `appliedUpdateID` is the last update applied
 *   BEFORE this response, and `previousUpdateID` the update the response's
 *   data starts after, when its data is applied as an update.
 *   `isAheadOfQueue` says the data is applied right away while answers of
 *   writes still wait. The floor goes in the batch of the sessions. What
 *   vouches for them does not: it is withdrawn before (`before`) or recorded
 *   after (`after`);
 * - for a full snapshot, the server update it was taken at
 *   (`SESSIONS_SNAPSHOT_UPDATE_ID`). `DrinkingSession.syncLocalLiveSessionData`
 *   compares the stamp with the update that acknowledged its own writes, so a
 *   snapshot that predates them (one queued ahead of them while offline) cannot
 *   roll a live session back or clear it.
 */
function withSessionsBookkeeping(
  request: Request,
  response: Response,
  {appliedUpdateID, previousUpdateID}: UpdateIDsAtApply,
  isAheadOfQueue: boolean,
): BookkeptResponse {
  const replacedUserIDs = getReplacedSnapshotUserIDs(response.onyxData ?? []);
  const lastUpdateID = getResponseUpdateID(response);
  const {before, data, after} = SessionWindow.withSessionsBookkeeping(
    request,
    response,
    {
      replacedUserIDs,
      lastUpdateID,
      previousUpdateID,
      appliedUpdateID,
      isAheadOfQueue,
    },
  );
  return {
    before,
    getOnyxData: () => {
      const onyxData = data();
      if (replacedUserIDs.length > 0 && lastUpdateID !== undefined) {
        onyxData.push({
          onyxMethod: Onyx.METHOD.MERGE,
          key: ONYXKEYS.SESSIONS_SNAPSHOT_UPDATE_ID,
          value: lastUpdateID,
        });
      }
      // Nothing came back and nothing goes with it.
      return !response.onyxData && onyxData.length === 0 ? undefined : onyxData;
    },
    after,
  };
}

/**
 * The rebase data (`Request.rebaseData`) of every write that is still pending,
 * the one in flight first and then the queue in send order, limited to the
 * keys `onyxData` writes.
 *
 * A read's answer is applied the moment it arrives. `API.read` only waits for
 * the writes queued before it, `makeRequestWithSideEffects` waits for none,
 * and while the app thinks it is offline the queue holds writes that no read
 * waits for. So an answer can carry the server's copy from before a write this
 * device has already made, and merging it would undo the write's optimistic
 * data (Kiroku#1917, #1918). Re-applying the pending writes in the same batch
 * puts their effect back before anything renders. A write that already reached
 * the server is harmless to re-apply: it states the same intent again.
 *
 * Write responses don't need this. They wait in `QueuedOnyxUpdates` until the
 * queue is empty, so no write is pending when they are applied.
 */
function getPendingWriteRebaseUpdates(onyxData: OnyxUpdate[]): OnyxUpdate[] {
  if (onyxData.length === 0) {
    return [];
  }
  const inFlight = PersistedRequests.getOngoingRequest();
  const pending = inFlight
    ? [inFlight, ...PersistedRequests.getAll()]
    : PersistedRequests.getAll();
  if (!pending.some(request => request.rebaseData?.length)) {
    return [];
  }
  const touchedKeys = new Set<string>(onyxData.map(update => update.key));
  return pending.flatMap(request =>
    (request.rebaseData ?? []).filter(update => touchedKeys.has(update.key)),
  );
}

/** What a push withdraws before its data is applied and records after. */
type PushBookkeeping = Pick<
  SessionWindow.SessionsBookkeeping,
  'before' | 'after'
>;

/** Store `updates`, when there are any. */
function storeIfAny(updates: OnyxUpdate[]): Promise<unknown> {
  return updates.length > 0 ? Onyx.update(updates) : Promise.resolve();
}

/**
 * Start storing what a response or a push withdraws (`before`). `undefined`
 * when it withdraws nothing. The promise settles once that is stored, and it
 * never rejects: the data that waits for it is applied whether or not the
 * write went through.
 */
function storeWithdrawn(before: OnyxUpdate[]): Promise<void> | undefined {
  return before.length > 0
    ? Onyx.update(before).catch(() => undefined)
    : undefined;
}

function applyHTTPSOnyxUpdates(
  request: Request,
  response: Response,
  updateIDs: UpdateIDsAtApply,
) {
  console.debug('[OnyxUpdateManager] Applying https update');
  // For most requests we can immediately update Onyx. For write requests we queue the updates and apply them after the sequential queue has flushed to prevent a replay effect in
  // the UI. See https://github.com/Expensify/App/issues/12775 for more info.
  const isWrite =
    request?.data?.apiRequestType === CONST.API_REQUEST_TYPE.WRITE;
  const updateHandler: (updates: OnyxUpdate[]) => Promise<unknown> = isWrite
    ? QueuedOnyxUpdates.queueOnyxUpdates
    : Onyx.update;

  const {before, getOnyxData, after} = withSessionsBookkeeping(
    request,
    response,
    updateIDs,
    // A write's data takes its place in the queue. Anything else jumps it.
    !isWrite && QueuedOnyxUpdates.hasUnappliedUpdates(),
  );
  // The data as it goes to Onyx. Put together only when it is applied: a
  // read's answer takes the rebase data of the writes that are pending at
  // that moment, and the floor it sets is judged then too.
  const getOnyxDataToApply = (): OnyxUpdate[] | undefined => {
    const bookkeptOnyxData = getOnyxData();
    if (isWrite || !bookkeptOnyxData) {
      return bookkeptOnyxData;
    }
    const rebaseUpdates = getPendingWriteRebaseUpdates(bookkeptOnyxData);
    return rebaseUpdates.length > 0
      ? [...bookkeptOnyxData, ...rebaseUpdates]
      : bookkeptOnyxData;
  };
  const successData = request.successData
    ? resolveResponseTemplates(request.successData, response)
    : undefined;

  // What the response withdraws goes to storage first, and the data is not
  // applied until it is there. A write's data waits in the queue anyway, so
  // the queue is told what to wait for and what to record once it has stored
  // the data. Everything else is applied here, in that order.
  const withdrawn = storeWithdrawn(before);
  let onyxDataUpdatePromise: Promise<unknown>;
  if (isWrite) {
    const queued = QueuedOnyxUpdates.queueOnyxUpdates(
      getOnyxDataToApply() ?? [],
      {storedFirst: withdrawn, storedAfter: after},
    );
    // The answer is not done until that write is stored either. The request
    // queue cannot drain before then, so a read that waits for it is not sent
    // while the data it must land after is still held back.
    onyxDataUpdatePromise = withdrawn ? withdrawn.then(() => queued) : queued;
  } else if (withdrawn) {
    onyxDataUpdatePromise = withdrawn.then(() =>
      storeIfAny(getOnyxDataToApply() ?? []),
    );
  } else {
    // First apply any onyx data updates that are being sent back from the API. We wait for this to complete and then
    // apply successData or failureData. This ensures that we do not update any pending, loading, or other UI states contained
    // in successData/failureData until after the component has received and API data.
    const onyxData = getOnyxDataToApply();
    onyxDataUpdatePromise = onyxData
      ? Onyx.update(onyxData)
      : Promise.resolve();
  }
  return onyxDataUpdatePromise
    .then(() => {
      // Handle the request's success/failure data (client-side data)
      if (response.jsonCode === 200 && successData) {
        return updateHandler(successData);
      }
      if (response.jsonCode !== 200 && request.failureData) {
        return updateHandler(request.failureData);
      }
      return Promise.resolve();
    })
    .then(() => {
      if (request.finallyData) {
        return updateHandler(request.finallyData);
      }
      return Promise.resolve();
    })
    .then(() =>
      // The data is stored, so what it proves can be recorded. For a write
      // the queue does that when it has stored the data.
      isWrite ? undefined : storeIfAny(after()),
    )
    .then(() => {
      console.debug('[OnyxUpdateManager] Done applying HTTPS update');
      return Promise.resolve(response);
    });
}

function applyPusherOnyxUpdates(
  events: OnyxUpdateEvent[],
  {before, after}: PushBookkeeping,
) {
  pusherEventsPromise = events
    .reduce(
      (promise, update) =>
        promise.then(() =>
          PusherUtils.triggerMultiEventHandler(update.eventType, update.data),
        ),
      // What the push withdraws is stored before its data is applied.
      pusherEventsPromise.then(() => storeWithdrawn(before)),
    )
    // Each handler resolves once its data is stored, so the record that the
    // push's update is on the device goes in only now.
    .then(() => storeIfAny(after()))
    .then(() => {
      console.debug('[OnyxUpdateManager] Done applying Pusher update');
    });

  return pusherEventsPromise;
}

function applyAirshipOnyxUpdates(
  events: OnyxUpdateEvent[],
  {before, after}: PushBookkeeping,
) {
  airshipEventsPromise = airshipEventsPromise.then(() => {
    console.debug('[OnyxUpdateManager] Applying Airship updates');
    return storeWithdrawn(before);
  });

  airshipEventsPromise = events
    .reduce(
      (promise, update) => promise.then(() => Onyx.update(update.data)),
      airshipEventsPromise,
    )
    .then(() => storeIfAny(after()))
    .then(() => {
      console.debug('[OnyxUpdateManager] Done applying Airship updates');
    });

  return airshipEventsPromise;
}

/**
 * @param [updateParams.request] Exists if updateParams.type === 'https'
 * @param [updateParams.response] Exists if updateParams.type === 'https'
 * @param [updateParams.updates] Exists if updateParams.type === 'pusher'
 */
function apply({
  lastUpdateID,
  type,
  request,
  response,
  updates,
}: Merge<
  OnyxUpdatesFromServer,
  {updates: OnyxUpdateEvent[]; type: 'pusher'}
>): Promise<void>;
function apply({
  lastUpdateID,
  type,
  request,
  response,
  updates,
}: Merge<
  OnyxUpdatesFromServer,
  {request: Request; response: Response; type: 'https'}
>): Promise<Response>;
function apply({
  lastUpdateID,
  type,
  request,
  response,
  updates,
}: OnyxUpdatesFromServer): Promise<Response>;
function apply({
  lastUpdateID,
  previousUpdateID,
  type,
  request,
  response,
  updates,
}: OnyxUpdatesFromServer): Promise<void | Response> | undefined {
  Log.info(
    `[OnyxUpdateManager] Applying update type: ${type} with lastUpdateID: ${lastUpdateID}`,
    false,
    {command: request?.command},
  );
  // Read before this update moves it: the sessions bookkeeping compares a
  // snapshot's `lastUpdateID` with what the device had applied until now.
  const appliedUpdateID = lastUpdateIDAppliedToClient ?? 0;

  // OpenApp and a full ReconnectApp (no `updateIDFrom`) return the authoritative
  // snapshot rather than an incremental delta, so their onyxData must be applied
  // even when the response's lastUpdateID is <= the client's applied ID.
  // Otherwise a client that advanced its applied ID via incremental Pusher
  // deltas but never received the snapshot is stranded (e.g. an empty
  // `cachedDrinkingSessions`). Mirrors upstream Expensify's `apply`.
  const isUpdateOld =
    lastUpdateID &&
    lastUpdateIDAppliedToClient &&
    Number(lastUpdateID) <= lastUpdateIDAppliedToClient;
  const isOpenAppRequest = request?.command === WRITE_COMMANDS.OPEN_APP;
  const isFullReconnectRequest =
    request?.command === SIDE_EFFECT_REQUEST_COMMANDS.RECONNECT_APP &&
    !request?.data?.updateIDFrom;

  if (isUpdateOld && !isOpenAppRequest && !isFullReconnectRequest) {
    Log.info(
      '[OnyxUpdateManager] Update received was older than or the same as current state, returning without applying the updates other than successData and failureData',
    );

    // In this case, we're already received the OnyxUpdate included in the response, so we don't need to apply it again.
    // However, we do need to apply the successData and failureData from the request
    if (
      type === CONST.ONYX_UPDATE_TYPES.HTTPS &&
      request &&
      response &&
      (!isEmptyObject(request.successData) ||
        !isEmptyObject(request.failureData) ||
        !isEmptyObject(request.finallyData))
    ) {
      Log.info(
        '[OnyxUpdateManager] Applying success or failure data from request without onyxData from response',
      );

      // We use a spread here instead of delete because we don't want to change the response for other middlewares
      const {onyxData, ...responseWithoutOnyxData} = response;
      // Its data is skipped, so it has no range of updates to record either.
      return applyHTTPSOnyxUpdates(request, responseWithoutOnyxData, {
        appliedUpdateID,
        previousUpdateID: undefined,
      });
    }

    return Promise.resolve();
  }
  if (
    lastUpdateID &&
    (lastUpdateIDAppliedToClient === undefined ||
      Number(lastUpdateID) > lastUpdateIDAppliedToClient)
  ) {
    Onyx.merge(
      ONYXKEYS.ONYX_UPDATES_LAST_UPDATE_ID_APPLIED_TO_CLIENT,
      Number(lastUpdateID),
    );
  }
  if (type === CONST.ONYX_UPDATE_TYPES.HTTPS && request && response) {
    return applyHTTPSOnyxUpdates(request, response, {
      appliedUpdateID,
      previousUpdateID: getResponsePreviousUpdateID(request, response),
    });
  }
  // A push is applied by its own handler, as soon as it arrives.
  const pushBookkeeping = SessionWindow.getPushBookkeeping(
    (updates ?? []).flatMap(update => update.data),
    {
      previousUpdateID: getPushPreviousUpdateID(previousUpdateID, lastUpdateID),
      lastUpdateID: toUpdateID(lastUpdateID),
      isAheadOfQueue: QueuedOnyxUpdates.hasUnappliedUpdates(),
    },
  );
  if (type === CONST.ONYX_UPDATE_TYPES.PUSHER && updates) {
    return applyPusherOnyxUpdates(updates, pushBookkeeping);
  }
  if (type === CONST.ONYX_UPDATE_TYPES.AIRSHIP && updates) {
    return applyAirshipOnyxUpdates(updates, pushBookkeeping);
  }
}

/**
 * @param [updateParams.request] Exists if updateParams.type === 'https'
 * @param [updateParams.response] Exists if updateParams.type === 'https'
 * @param [updateParams.updates] Exists if updateParams.type === 'pusher'
 */
function saveUpdateInformation(updateParams: OnyxUpdatesFromServer) {
  // If we got here, that means we are missing some updates on our local storage. To
  // guarantee that we're not fetching more updates before our local data is up to date,
  // let's stop the sequential queue from running until we're done catching up.
  SequentialQueue.pause();

  // Always use set() here so that the updateParams are never merged and always unique to the request that came in
  Onyx.set(ONYXKEYS.ONYX_UPDATES_FROM_SERVER, updateParams);
}

/**
 * This function will receive the previousUpdateID from any request/pusher update that has it, compare to our current app state
 * and return if an update is needed
 * @param previousUpdateID The previousUpdateID contained in the response object
 * @param clientLastUpdateID an optional override for the lastUpdateIDAppliedToClient
 */
function doesClientNeedToBeUpdated(
  previousUpdateID = 0,
  clientLastUpdateID = 0,
): boolean {
  // If no previousUpdateID is sent, this is not a WRITE request so we don't need to update our current state
  if (!previousUpdateID) {
    return false;
  }

  const lastUpdateIDFromClient =
    clientLastUpdateID || lastUpdateIDAppliedToClient;

  // If we don't have any value in lastUpdateIDFromClient, this is the first time we're receiving anything, so we need to do a last reconnectApp
  if (!lastUpdateIDFromClient) {
    Log.info('We do not have lastUpdateIDFromClient, client needs updating');
    return true;
  }
  if (lastUpdateIDFromClient < previousUpdateID) {
    Log.info(
      'lastUpdateIDFromClient is less than the previousUpdateID received, client needs updating',
      false,
      {lastUpdateIDFromClient, previousUpdateID},
    );
    return true;
  }

  return false;
}

// eslint-disable-next-line import/prefer-default-export
export {apply, doesClientNeedToBeUpdated, saveUpdateInformation};
