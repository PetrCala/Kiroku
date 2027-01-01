import type {OnyxUpdate} from 'react-native-onyx';
import Onyx from 'react-native-onyx';
import * as GoneSessions from '@libs/GoneSessions';
import * as SessionHistory from '@libs/SessionHistory';
import type {Merge} from 'type-fest';
import {SIDE_EFFECT_REQUEST_COMMANDS, WRITE_COMMANDS} from '@libs/API/types';
import Log from '@libs/Log';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import PusherUtils from '@libs/PusherUtils';
import {
  getSessionRebaseUpdates,
  mergeOnTop,
  withoutRemovedPhotos,
  withSessionsLeftOut,
} from '@libs/SessionRebase';
import {bringsSession, withoutSessionPieces} from '@libs/SessionPieces';
import * as JoinedEntriesReads from '@libs/JoinedEntriesReads';
import * as Trail from '@libs/Trail';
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
 * Whether a response replays updates from the server's log: the answer to
 * `GET /v1/updates`, or to a reconnect that said how far the device had got.
 * (A reconnect the server answers in full instead is a snapshot, and is
 * treated as one whatever this says.)
 *
 * The server names no `previousUpdateID` on a replay, and none is made up for
 * it from the `updateIDFrom` it was asked for: the log skips an update it has
 * no entry for, so the answer does not show that it holds every update it
 * spans. `SessionHistory` records no range for one, whatever it names.
 */
function isLogReplay(request: Request): boolean {
  return (
    request.command ===
      SIDE_EFFECT_REQUEST_COMMANDS.GET_MISSING_ONYX_MESSAGES ||
    (request.command === SIDE_EFFECT_REQUEST_COMMANDS.RECONNECT_APP &&
      toUpdateID(request.data?.updateIDFrom) !== undefined)
  );
}

/**
 * The update a push's data starts after. A push carries the one update it is
 * stamped with, so that is the update before it, unless the push names an
 * earlier one itself: that is the server saying the push carries every update
 * in between, which is taken at its word as it is for a write's answer.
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

/** What `apply` reads off before it applies a response. */
type UpdatesAtApply = {
  /** How many updates from the user's log had been applied before this one */
  appliedUpdateCount: number;

  /**
   * The update the response's data starts after, when the response names it:
   * the answer to a write, whose data is the update the write published.
   * Together with `lastUpdateID` this is the range of updates whose data the
   * response holds, which is recorded once that data is stored
   * (`SessionHistory`). `undefined` when the data is skipped, or the response
   * names none.
   */
  previousUpdateID: number | undefined;

  /** Whether the response replays the server's log (`isLogReplay`) */
  isLogReplay: boolean;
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
 * (`SessionHistory`, "The order things are stored in").
 */
type BookkeptResponse = {
  /** What stops being true: stored before the data is applied */
  before: OnyxUpdate[];

  /**
   * The response's onyxData with what goes in its batch, if there is any. A
   * read's answer calls this when the data is about to be applied, since the
   * floor it sets is judged against what the map reaches at that moment. A
   * write's answer calls it when the data joins the queue.
   */
  getOnyxData: () => OnyxUpdate[] | undefined;

  /** What the data proves, to be asked for and stored once the data is */
  after: () => OnyxUpdate[];
};

/**
 * The response's onyxData with what the app records about the sessions in it:
 *
 * - how far back the map now reaches (`SessionWindow`), whether a full
 *   snapshot leaves the sessions older than its window in place, and which
 *   updates the data covers (`SessionHistory`). `isAheadOfQueue` says the
 *   data is applied right away while answers of writes still wait. The floor
 *   goes in the batch of the sessions. What vouches for them does not: it is
 *   withdrawn before (`before`) or recorded after (`after`);
 * - for a full snapshot, the server update it was taken at
 *   (`SESSIONS_SNAPSHOT_UPDATE_ID`). `DrinkingSession.syncLocalLiveSessionData`
 *   compares the stamp with the update that acknowledged its own writes, so a
 *   snapshot that predates them (one queued ahead of them while offline) cannot
 *   roll a live session back or clear it.
 */
function withSessionsBookkeeping(
  request: Request,
  response: Response,
  updatesAtApply: UpdatesAtApply,
  isAheadOfQueue: boolean,
): BookkeptResponse {
  const replacedUserIDs = getReplacedSnapshotUserIDs(response.onyxData ?? []);
  const lastUpdateID = getResponseUpdateID(response);
  const {before, data, after} = SessionHistory.getResponseBookkeeping(
    request,
    response,
    {...updatesAtApply, replacedUserIDs, lastUpdateID, isAheadOfQueue},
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

/** The writes still pending: the one in flight, then the queue in send order. */
function getPendingWrites(): Request[] {
  const inFlight = PersistedRequests.getOngoingRequest();
  return inFlight
    ? [inFlight, ...PersistedRequests.getAll()]
    : PersistedRequests.getAll();
}

/**
 * A read's onyxData with the rebase data (`Request.rebaseData`) of every write
 * that is still pending on top of it, the one in flight first and then the
 * queue in send order, limited to the keys `onyxData` writes.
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
 * A session's photos may have changed since the write was made, so what a write
 * says about a session goes through `SessionRebase`. A photo whose removal is
 * pending is taken out of `onyxData` itself, and where `onyxData` replaces a
 * session, as a full snapshot does, the write goes into it (`mergeOnTop`).
 *
 * Write responses don't need this. They wait in `QueuedOnyxUpdates` until the
 * queue is empty, so no write is pending when they are applied.
 */
function withPendingWrites(onyxData: OnyxUpdate[]): OnyxUpdate[] {
  if (onyxData.length === 0) {
    return onyxData;
  }
  const pending = getPendingWrites();
  const touchedKeys = new Set<string>(onyxData.map(update => update.key));
  const rebaseData = pending
    .map(request =>
      (request.rebaseData ?? []).filter(update => touchedKeys.has(update.key)),
    )
    .filter(updates => updates.length > 0);
  if (rebaseData.length === 0) {
    return onyxData;
  }
  const allRebaseData = rebaseData.flat();
  return mergeOnTop(
    withSessionsLeftOut(
      withoutRemovedPhotos(onyxData, allRebaseData),
      allRebaseData,
    ),
    rebaseData.flatMap(updates => getSessionRebaseUpdates(updates, onyxData)),
  );
}

/**
 * The response's onyxData with every friend's status in it replacing the saved
 * one instead of being merged into it.
 *
 * The server always sends a whole `user_status`, but as a merge, and leaves out
 * what the friend doesn't have. Merged deep, the saved `latest_session` would
 * keep the drinks, photos, name and note of every earlier latest session, and
 * the Friends tab would count those drinks in the one that is running. Each
 * status is therefore cleared by a merge of `null` right before it is written.
 * Onyx applies both in one go, so no reader sees the friend without a status.
 */
function withReplacedUserStatuses(onyxData: OnyxUpdate[]): OnyxUpdate[] {
  return onyxData.flatMap(update => {
    if (
      update.key !== ONYXKEYS.USER_DATA_LIST ||
      update.onyxMethod !== Onyx.METHOD.MERGE ||
      !update.value
    ) {
      return [update];
    }
    const userIDs = Object.entries(
      update.value as Record<string, {user_status?: unknown} | null>,
    )
      .filter(([, userData]) => !!userData?.user_status)
      .map(([userID]) => userID);
    if (userIDs.length === 0) {
      return [update];
    }
    const cleared = {
      onyxMethod: Onyx.METHOD.MERGE,
      key: ONYXKEYS.USER_DATA_LIST,
      value: Object.fromEntries(
        userIDs.map(userID => [userID, {user_status: null}]),
      ),
    } as unknown as OnyxUpdate;
    return [cleared, update];
  });
}

/**
 * `updates` without what others' changes to the user's sessions would leave
 * behind on this device (`SessionPieces`). An answer that brings a session can
 * still be waiting for the request queue to drain, and what changes in it
 * meanwhile stays. Nor do they make others' sessions look newer than they are
 * (`JoinedEntriesReads`).
 */
function withoutUnheldSessionPieces(updates: OnyxUpdate[]): OnyxUpdate[] {
  return withoutSessionPieces(
    JoinedEntriesReads.withoutPushedAge(updates),
    (userID, sessionId) =>
      QueuedOnyxUpdates.hasQueuedUpdate(update =>
        bringsSession([update], userID, sessionId),
      ),
  );
}

/**
 * A read's onyxData without the sessions of somebody else that its answer
 * shows are gone (`GoneSessions`). A session stays when something that still
 * waits says anything about it: a pending write, or an answer in the queue.
 */
function withoutGoneSessions(
  request: Request,
  response: Response,
  onyxData: OnyxUpdate[],
): OnyxUpdate[] {
  const pending = getPendingWrites();
  return GoneSessions.withoutGoneSessions(
    request,
    response,
    onyxData,
    (userID, sessionId) => {
      const names = (update: OnyxUpdate) =>
        GoneSessions.namesSession(update, userID, sessionId);
      return (
        pending.some(write =>
          [
            write.rebaseData,
            write.successData,
            write.failureData,
            write.finallyData,
          ].some(updates => updates?.some(names)),
        ) || QueuedOnyxUpdates.hasQueuedUpdate(names)
      );
    },
  );
}

/** What a push withdraws before its data is applied and records after. */
type PushBookkeeping = Pick<
  SessionHistory.SessionsBookkeeping,
  'before' | 'after'
>;

/** Store `updates`, when there are any. */
function storeIfAny(updates: OnyxUpdate[]): Promise<unknown> {
  return updates.length > 0 ? Onyx.update(updates) : Promise.resolve();
}

// Settles once everything withdrawn so far is stored.
let lastWithdrawn: Promise<void> = Promise.resolve();

/**
 * Start storing what a response, a push or a rollback withdraws (`before`).
 * `undefined` when it withdraws nothing. The promise settles once that is
 * stored, and it never rejects: the data that waits for it is applied whether
 * or not the write went through.
 *
 * It also waits for every earlier one. Onyx skips a write that changes
 * nothing and reports it done at once, though the write that made it so may
 * still be on its way to storage: a second mark right behind the first, say.
 * The data behind the second must not be applied before the first is stored.
 *
 * Nothing times this out. A write that never settled would hold back the data
 * behind it and every later one, the same as a write of the data itself that
 * never settled always held back what came after it.
 */
function storeWithdrawn(before: OnyxUpdate[]): Promise<void> | undefined {
  if (before.length === 0) {
    return undefined;
  }
  const stored = Onyx.update(before).catch(() => undefined);
  lastWithdrawn = Promise.all([lastWithdrawn, stored]).then(() => undefined);
  return lastWithdrawn;
}

// A write the server answers with a 4xx never comes back as a response: the
// request queue drops it and rolls it back by itself. It waits for this
// first, with the rollback and with dropping the request (`SessionHistory`,
// "Data that may not match the server"), the same as a refusal that does come
// back as an answer.
SequentialQueue.setBeforeRollback(failureData =>
  storeWithdrawn(SessionHistory.getRollbackMarkUpdates(failureData)),
);

function applyHTTPSOnyxUpdates(
  request: Request,
  response: Response,
  updatesAtApply: UpdatesAtApply,
) {
  console.debug('[OnyxUpdateManager] Applying https update');
  // For most requests we can immediately update Onyx. For write requests we queue the updates and apply them after the sequential queue has flushed to prevent a replay effect in
  // the UI. See https://github.com/Expensify/App/issues/12775 for more info.
  const isWrite =
    request?.data?.apiRequestType === CONST.API_REQUEST_TYPE.WRITE;

  const {before, getOnyxData, after} = withSessionsBookkeeping(
    request,
    response,
    updatesAtApply,
    // A write's data takes its place in the queue. Anything else jumps it.
    !isWrite && QueuedOnyxUpdates.hasUnappliedUpdates(),
  );
  // The data as it goes to Onyx. Put together only when it is applied: a
  // read's answer takes the rebase data of the writes that are pending at
  // that moment, and the floor it sets is judged then too.
  const getOnyxDataToApply = (): OnyxUpdate[] | undefined => {
    const responseOnyxData = getOnyxData();
    if (!responseOnyxData) {
      return undefined;
    }
    const bookkeptOnyxData = withReplacedUserStatuses(responseOnyxData);
    if (isWrite) {
      return bookkeptOnyxData;
    }
    return withPendingWrites(
      withoutUnheldSessionPieces(
        withoutGoneSessions(request, response, bookkeptOnyxData),
      ),
    );
  };
  const successData = request.successData
    ? resolveResponseTemplates(request.successData, response)
    : undefined;

  // What the response withdraws goes to storage first, and the data is not
  // applied until it is there.
  const withdrawn = storeWithdrawn(before);

  // A write's answer joins the queue in one piece, the request's own data
  // behind the response's. The queue is told what to wait for and what to
  // record once it has stored the data. It takes until what was withdrawn and
  // the answer itself are stored, and the request queue keeps the write until
  // then: killed any sooner, the app sends it again. It cannot drain before
  // then either, so a read that waits for it is not sent while the data it
  // must land after is still held back.
  if (isWrite) {
    const requestData = [
      ...((response.jsonCode === 200 ? successData : request.failureData) ??
        []),
      ...(request.finallyData ?? []),
    ];
    return QueuedOnyxUpdates.queueOnyxUpdates(
      [...(getOnyxDataToApply() ?? []), ...requestData],
      {storedFirst: withdrawn, storedAfter: after},
    ).then(() => {
      console.debug('[OnyxUpdateManager] Done applying HTTPS update');
      return response;
    });
  }

  // Everything else is applied here, in that order.
  let onyxDataUpdatePromise: Promise<unknown>;
  if (withdrawn) {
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
        return Onyx.update(successData);
      }
      if (response.jsonCode !== 200 && request.failureData) {
        return Onyx.update(request.failureData);
      }
      return Promise.resolve();
    })
    .then(() => {
      if (request.finallyData) {
        return Onyx.update(request.finallyData);
      }
      return Promise.resolve();
    })
    .then(() =>
      // The data is stored, so what it proves can be recorded. First the queue
      // finishes what it is applying. The history read is sent the moment the
      // queue drains, and its answer can be stored before app open's snapshot
      // is done: what it proves about the rebuilt history is judged once the
      // rebuild is on record.
      QueuedOnyxUpdates.whenFlushed().then(() => storeIfAny(after())),
    )
    .then(() => {
      console.debug('[OnyxUpdateManager] Done applying HTTPS update');
      return Promise.resolve(response);
    });
}

/**
 * Applies what an answered request says about itself: its success or failure
 * data and its finally data. The answer's onyxData is left out, and whoever
 * asked for the answer gets it without it.
 */
function applyRequestDataOnly(
  request: Request,
  response: Response,
  appliedUpdateCount: number,
): Promise<Response> {
  // We use a spread here instead of delete because we don't want to change the response for other middlewares
  const {onyxData, ...responseWithoutOnyxData} = response;

  if (
    isEmptyObject(request.successData) &&
    isEmptyObject(request.failureData) &&
    isEmptyObject(request.finallyData)
  ) {
    return Promise.resolve(responseWithoutOnyxData);
  }

  Log.info(
    '[OnyxUpdateManager] Applying success or failure data from request without onyxData from response',
  );

  // Its data is skipped, so it has no range of updates to record either.
  return applyHTTPSOnyxUpdates(request, responseWithoutOnyxData, {
    appliedUpdateCount,
    previousUpdateID: undefined,
    isLogReplay: isLogReplay(request),
  });
}

/**
 * For an answer that shows the device is missing updates. Its onyxData waits
 * for those (`OnyxUpdateManager`), and may never be applied: the server has it
 * anyway. The request's own data must not wait with it. An answered write
 * leaves the request queue, so nothing would bring that data back.
 *
 * A write's joins the queue of answered writes, which is stored, and this
 * settles once it is. When the answer is applied after all, the data goes in
 * once more, on top of the onyxData as ever.
 */
function applyRequestData(
  request: Request,
  response: Response,
): Promise<Response> {
  return applyRequestDataOnly(
    request,
    response,
    SessionHistory.getAppliedUpdateCount(),
  );
}

function applyPusherOnyxUpdates(
  events: OnyxUpdateEvent[],
  {before, after}: PushBookkeeping,
) {
  pusherEventsPromise = events
    .reduce(
      (promise, update) =>
        promise.then(() =>
          PusherUtils.triggerMultiEventHandler(
            update.eventType,
            withoutUnheldSessionPieces(update.data),
          ),
        ),
      // What the push withdraws is stored before its data is applied.
      pusherEventsPromise.then(() => storeWithdrawn(before)),
    )
    // Each handler resolves once its data is stored, so the record that the
    // push's update is on the device goes in only now.
    .then(() => storeIfAny(after()))
    .then(() => {
      JoinedEntriesReads.notePush(events.flatMap(({data}) => data));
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
      (promise, update) =>
        promise.then(() =>
          Onyx.update(withoutUnheldSessionPieces(update.data)),
        ),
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
  // Read before this update counts itself: an own read is compared with how
  // many updates had been applied when it was sent.
  const appliedUpdateCount = SessionHistory.getAppliedUpdateCount();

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
    // An answer still applies its request's successData and failureData, and goes back to the caller without its onyxData.
    if (type === CONST.ONYX_UPDATE_TYPES.HTTPS && request && response) {
      Trail.add('update_skipped', {command: request.command});

      // The rest of the answer goes back to the caller even with no data of
      // its own to apply. Usually the update's push simply landed before this
      // answer did, and a `makeRequestWithSideEffects` caller reads its
      // sidecar (a join code, a session id) off the answer: resolving nothing
      // made a request that worked look failed.
      return applyRequestDataOnly(request, response, appliedUpdateCount);
    }

    return Promise.resolve();
  }
  const isNewUpdate =
    !!lastUpdateID &&
    (lastUpdateIDAppliedToClient === undefined ||
      Number(lastUpdateID) > lastUpdateIDAppliedToClient);
  if (isNewUpdate) {
    Onyx.merge(
      ONYXKEYS.ONYX_UPDATES_LAST_UPDATE_ID_APPLIED_TO_CLIENT,
      Number(lastUpdateID),
    );
  }
  // What the reads in flight are checked against. An answer that changes a
  // session counts with or without an update id of its own, unless it is a
  // read's: the server sends a write's data and no id when it could not
  // publish the update.
  const changesSessionsUnnumbered =
    type === CONST.ONYX_UPDATE_TYPES.HTTPS &&
    request?.data?.apiRequestType !== CONST.API_REQUEST_TYPE.READ &&
    SessionHistory.touchesSessions(response?.onyxData);
  if (isNewUpdate || changesSessionsUnnumbered) {
    SessionHistory.noteAppliedUpdate();
  }
  if (type === CONST.ONYX_UPDATE_TYPES.HTTPS && request && response) {
    return applyHTTPSOnyxUpdates(request, response, {
      appliedUpdateCount,
      previousUpdateID: toUpdateID(response.previousUpdateID),
      isLogReplay: isLogReplay(request),
    });
  }
  // A push is applied by its own handler, as soon as it arrives.
  const pushBookkeeping = SessionHistory.getPushBookkeeping(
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
  // A push that found the gap has no request to name.
  Trail.add('update_gap', {command: updateParams.request?.command});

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
export {
  apply,
  applyRequestData,
  doesClientNeedToBeUpdated,
  saveUpdateInformation,
};
