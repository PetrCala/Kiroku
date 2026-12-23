import type {OnyxUpdate} from 'react-native-onyx';
import Onyx from 'react-native-onyx';
import Str from '@libs/common/str';
import Log from '@libs/Log';
import * as Middleware from '@libs/Middleware';
import * as NetworkStore from '@libs/Network/NetworkStore';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import * as Pusher from '@libs/Pusher/pusher';
import {getRefusalUpdates, isAlreadyDone} from '@libs/RefusedWrites';
import * as Request from '@libs/Request';
import * as SessionOpRejections from '@libs/SessionOpRejections';
import * as PersistedRequests from '@userActions/PersistedRequests';
import CONST from '@src/CONST';
import type {ErrorKey} from '@src/ERRORS';
import type OnyxRequest from '@src/types/onyx/Request';
import type {RequestConflictResolver} from '@src/types/onyx/Request';
import type Response from '@src/types/onyx/Response';
import pkg from '../../../package.json';
import {isPrivateCommand} from './privateCommands';
import {SIDE_EFFECT_REQUEST_COMMANDS} from './types';
import type {
  ApiRequest,
  ApiRequestCommandParameters,
  ReadCommand,
  SideEffectRequestCommand,
  WriteCommand,
} from './types';

// Setup API middlewares. Each request made will pass through a series of middleware functions that will get called in sequence (each one passing the result of the previous to the next).
// Note: The ordering here is intentional as we want to Log, Recheck Connection, Reauthenticate, and Save the Response in Onyx. Errors thrown in one middleware will bubble to the next.
// e.g. an error thrown in Logging or Reauthenticate logic will be caught by the next middleware or the SequentialQueue which retries failing requests.

// Logging - Logs request details and errors.
Request.use(Middleware.Logging);

// RecheckConnection - Sets a timer for a request that will "recheck" if we are connected to the internet if time runs out. Also triggers the connection recheck when we encounter any error.
// eslint-disable-next-line react-hooks/rules-of-hooks -- Request.use is not a React hook (name heuristic false positive)
Request.use(Middleware.RecheckConnection);

// Reauthentication - Handles jsonCode 407 (expired Firebase ID token): force-refreshes the token and replays the request.
// eslint-disable-next-line react-hooks/rules-of-hooks -- Request.use is not a React hook (name heuristic false positive)
Request.use(Middleware.Reauthentication);

// ReportSessionFallback - A session report whose session the server can't find (404) is replayed in place as a report against the person, so it is not lost.
// eslint-disable-next-line react-hooks/rules-of-hooks -- Request.use is not a React hook (name heuristic false positive)
Request.use(Middleware.ReportSessionFallback);

// NearbyMatches - Takes the nearby matches out of an answer, so that SaveResponseInOnyx never writes them to disk. Has to come before it.
// eslint-disable-next-line react-hooks/rules-of-hooks -- Request.use is not a React hook (name heuristic false positive)
Request.use(Middleware.NearbyMatches);

// RepeatOvertakenRead - Reads a shared session again when an update was applied while the read was out, so an old answer can't undo it. Right before the answer is saved.
// eslint-disable-next-line react-hooks/rules-of-hooks -- Request.use is not a React hook (name heuristic false positive)
Request.use(Middleware.RepeatOvertakenRead);

// SaveResponseInOnyx - Merges either the successData or failureData (or finallyData, if included in place of the former two values) into Onyx depending on if the call was successful or not. This needs to be the LAST middleware we use, don't add any
// middlewares after this, because the SequentialQueue depends on the result of this middleware to pause the queue (if needed) to bring the app to an up-to-date state.
Request.use(Middleware.SaveResponseInOnyx);

// A session op the server refuses is rolled back against what the device holds by then, and leaves a record of why. Set here so it is in place before the queue left by an earlier run is sent.
// Any write made with a `refusalError` leaves a record for the user to be told as well.
SequentialQueue.setRollbackData((request, error) =>
  isAlreadyDone(request, error)
    ? []
    : [
        ...SessionOpRejections.prepareRollback(request, error),
        ...getRefusalUpdates(request, error),
      ],
);

// Use timestamp-based IDs to avoid collisions between browser tabs.
// Each tab has its own JS context with its own counter, so a simple
// incrementing number would collide across tabs.
let requestIndex = Date.now();

type OnyxData = {
  optimisticData?: OnyxUpdate[];
  successData?: OnyxUpdate[];
  failureData?: OnyxUpdate[];
  finallyData?: OnyxUpdate[];
  rebaseData?: OnyxUpdate[];
  refusalError?: ErrorKey;
};

/**
 * What the log says about a request: the command, and what it sends unless that
 * is nobody's business (`isPrivateCommand`).
 */
function getLoggedRequest(
  command: string,
  parameters: Record<string, unknown>,
): Record<string, unknown> {
  return isPrivateCommand(command) ? {command} : {command, ...parameters};
}

/**
 * A write's idempotency key. A caller may pin one (a session op sends its
 * `opId`, which the server requires to match); otherwise a fresh one is minted.
 */
function getIdempotencyKey(parameters: Record<string, unknown>): string {
  const pinned = parameters.idempotencyKey;
  return typeof pinned === 'string' ? pinned : Str.guid();
}

/**
 * All calls to API.write() will be persisted to disk as JSON with the params, successData, and failureData (or finallyData, if included in place of the former two values).
 * This is so that if the network is unavailable or the app is closed, we can send the WRITE request later.
 *
 * The promise resolves once the write is queued, and never rejects because of what the server says. A `.catch` or a `try` around this call
 * hears nothing of a refusal: pass `refusalError` to have the user told, and `failureData` to undo what the screen shows.
 *
 * @param command - Name of API command to call.
 * @param apiCommandParameters - Parameters to send to the API.
 * @param onyxData  - Object containing errors, loading states, and optimistic UI data that will be merged
 *                             into Onyx before and after a request is made. Each nested object will be formatted in
 *                             the same way as an API response.
 * @param [onyxData.optimisticData] - Onyx instructions that will be passed to Onyx.update() before the request is made.
 * @param [onyxData.successData] - Onyx instructions that will be passed to Onyx.update() when the response has jsonCode === 200.
 * @param [onyxData.failureData] - Onyx instructions that will be passed to Onyx.update() when the response has jsonCode !== 200.
 * @param [onyxData.finallyData] - Onyx instructions that will be passed to Onyx.update() when the response has jsonCode === 200 or jsonCode !== 200.
 * @param [onyxData.rebaseData] - Onyx instructions re-applied on top of any read response that lands while this write is still pending, so the read
 *                                    cannot undo the optimistic data (see `OnyxUpdates.applyHTTPSOnyxUpdates`).
 * @param [onyxData.refusalError] - What to tell the user if the server refuses the write (a 4xx the queue drops), in an alert away from where drinks are
 *                                    logged (see `RefusedWriteAlert`). Only for something the user did themselves, and only with a right `failureData`.
 * @param [conflictResolver] - callbacks used in special cases to detect and handle conflicting requests in the sequential queue
 */
function write<TCommand extends WriteCommand>(
  command: TCommand,
  apiCommandParameters: ApiRequestCommandParameters[TCommand],
  onyxData: OnyxData = {},
  conflictResolver: RequestConflictResolver = {},
): Promise<void> {
  Log.info(
    'Called API write',
    false,
    getLoggedRequest(command, apiCommandParameters),
  );

  const {optimisticData, ...onyxDataWithoutOptimisticData} = onyxData;

  // Assemble the data we'll send to the API
  const data = {
    ...apiCommandParameters,
    appversion: pkg.version,
    apiRequestType: CONST.API_REQUEST_TYPE.WRITE,

    // We send the pusherSocketID with all write requests so that the api can include it in push events to prevent Pusher from sending the events to the requesting client. The push event
    // is sent back to the requesting client in the response data instead, which prevents a replay effect in the UI. See https://github.com/Expensify/App/issues/12775.
    pusherSocketID: Pusher.getPusherSocketID(),
  };

  // Assemble all the request data we'll be storing in the queue
  const request: OnyxRequest = {
    command,
    data: {
      ...data,

      // One key per write, persisted with the request, so every retry and
      // every replay after an app restart carries the same key. kiroku-api
      // answers a repeat from its record instead of applying the write again.
      // HttpUtils sends it as a header, never in the body.
      idempotencyKey: getIdempotencyKey(apiCommandParameters),

      // This should be removed once we are no longer using deprecatedAPI https://github.com/Expensify/Expensify/issues/215650
      shouldRetry: true,
      canCancel: true,
    },
    initiatedOffline: NetworkStore.isOffline(),
    requestID: requestIndex++,
    ...onyxDataWithoutOptimisticData,
    ...conflictResolver,
  };

  // When a conflict resolver decides this request is a no-op against the queue (e.g. it cancels
  // out a previously queued request), we must NOT apply its optimistic data: there is no request
  // that will later reconcile it, so the optimistic update would never be cleared. The resolver
  // gets the assembled request, so it can coalesce it into a queued one.
  let shouldApplyOptimisticData = true;
  if (conflictResolver.checkAndFixConflictingRequest) {
    const {conflictAction} = conflictResolver.checkAndFixConflictingRequest(
      PersistedRequests.getAll(),
      request,
    );
    shouldApplyOptimisticData = conflictAction.type !== 'noAction';
  }

  // Optimistically update Onyx
  if (optimisticData && shouldApplyOptimisticData) {
    Onyx.update(optimisticData);
  }

  // Write commands can be saved and retried, so push it to the SequentialQueue
  return SequentialQueue.push(request);
}

/**
 * For commands where the network response must be accessed directly or when there is functionality that can only
 * happen once the request is finished (eg. calling third-party services like Onfido and Plaid, redirecting a user
 * depending on the response data, etc.).
 * It works just like API.read(), except that it will return a promise.
 * Using this method is discouraged and will throw an ESLint error. Use it sparingly and only when all other alternatives have been exhausted.
 * It is best to discuss it in Slack anytime you are tempted to use this method.
 *
 * @param command - Name of API command to call.
 * @param apiCommandParameters - Parameters to send to the API.
 * @param onyxData  - Object containing errors, loading states, and optimistic UI data that will be merged
 *                             into Onyx before and after a request is made. Each nested object will be formatted in
 *                             the same way as an API response.
 * @param [onyxData.optimisticData] - Onyx instructions that will be passed to Onyx.update() before the request is made.
 * @param [onyxData.successData] - Onyx instructions that will be passed to Onyx.update() when the response has jsonCode === 200.
 * @param [onyxData.failureData] - Onyx instructions that will be passed to Onyx.update() when the response has jsonCode !== 200.
 * @param [onyxData.finallyData] - Onyx instructions that will be passed to Onyx.update() when the response has jsonCode === 200 or jsonCode !== 200.
 * @param [apiRequestType] - Can be either 'read', 'write', or 'makeRequestWithSideEffects'. We use this to either return the chained
 *                                    response back to the caller or to trigger reconnection callbacks when re-authentication is required.
 * @returns
 */
function makeRequestWithSideEffects<
  TCommand extends SideEffectRequestCommand | WriteCommand | ReadCommand,
>(
  command: TCommand,
  apiCommandParameters: ApiRequestCommandParameters[TCommand],
  onyxData: OnyxData = {},
  apiRequestType: ApiRequest = CONST.API_REQUEST_TYPE
    .MAKE_REQUEST_WITH_SIDE_EFFECTS,
): Promise<void | Response> {
  Log.info(
    'Called API makeRequestWithSideEffects',
    false,
    getLoggedRequest(command, apiCommandParameters),
  );
  const {optimisticData, ...onyxDataWithoutOptimisticData} = onyxData;

  // Optimistically update Onyx
  if (optimisticData) {
    Onyx.update(optimisticData);
  }

  // Assemble the data we'll send to the API
  const data = {
    ...apiCommandParameters,
    appversion: pkg.version,
    apiRequestType,

    // Sent for the same reason a write sends it: kiroku-api leaves this socket
    // out of the push it makes for the update, so the update reaches this
    // device only in the response. Without it the push could land first, and
    // the response then counted as an update already applied
    // (`OnyxUpdates.apply`). GET routes build their query from their own
    // fields only, so it never ends up in a URL. A nearby ping makes no push
    // to its own sender, and says nothing it doesn't have to.
    pusherSocketID:
      command === SIDE_EFFECT_REQUEST_COMMANDS.SEND_NEARBY_PING
        ? undefined
        : Pusher.getPusherSocketID(),
  };

  // Assemble all the request data we'll be storing
  const request: OnyxRequest = {
    command,
    data,
    initiatedOffline: NetworkStore.isOffline(),
    requestID: requestIndex++,
    ...onyxDataWithoutOptimisticData,
  };

  // Return a promise containing the response from HTTPS
  const responsePromise = Request.processWithMiddleware(request);

  // Read-type requests are fire-and-forget reads: their response is merged into
  // Onyx by the SaveResponseInOnyx middleware, and callers only await them to
  // settle a loading state (`.finally`) — they don't handle the rejection. A
  // non-2xx response rejects this promise (`HttpUtils` throws an `HttpsError`),
  // so an uncaught read rejection escapes as an UNHANDLED promise rejection,
  // which pops the full-screen react-error-overlay on the web dev server (seen
  // as "Uncaught HttpsError: Unauthorized" during the #781 revoked-token QA).
  // Swallow it here: the Logging middleware already logged the failure, the read
  // carried no optimistic data to roll back, and a 401 already triggered the
  // central sign-out in `HttpUtils`. Writes and true side-effect requests keep
  // rejecting so their callers can still handle errors.
  if (apiRequestType === CONST.API_REQUEST_TYPE.READ) {
    return responsePromise.catch((error: unknown): void => {
      Log.info('[API] Swallowed rejected read request', false, {
        command,
        error: error instanceof Error ? error.message : String(error),
      });
    });
  }

  return responsePromise;
}

/**
 * Requests made with this method are not be persisted to disk. If there is no network connectivity, the request is ignored and discarded.
 *
 * @param command - Name of API command to call.
 * @param apiCommandParameters - Parameters to send to the API.
 * @param onyxData  - Object containing errors, loading states, and optimistic UI data that will be merged
 *                             into Onyx before and after a request is made. Each nested object will be formatted in
 *                             the same way as an API response.
 * @param [onyxData.optimisticData] - Onyx instructions that will be passed to Onyx.update() before the request is made.
 * @param [onyxData.successData] - Onyx instructions that will be passed to Onyx.update() when the response has jsonCode === 200.
 * @param [onyxData.failureData] - Onyx instructions that will be passed to Onyx.update() when the response has jsonCode !== 200.
 * @param [onyxData.finallyData] - Onyx instructions that will be passed to Onyx.update() when the response has jsonCode === 200 or jsonCode !== 200.
 * @returns settles once the answer is handled, and never rejects. It says when the read is over; the data goes to Onyx.
 */
function read<TCommand extends ReadCommand>(
  command: TCommand,
  apiCommandParameters: ApiRequestCommandParameters[TCommand],
  onyxData: OnyxData = {},
): Promise<void | Response> {
  // Ensure all write requests on the sequential queue have finished responding before running read requests.
  // Responses from read requests can overwrite the optimistic data inserted by
  // write requests that use the same Onyx keys and haven't responded yet.
  const handled = SequentialQueue.waitForIdle()
    .then(() =>
      makeRequestWithSideEffects(
        command,
        apiCommandParameters,
        onyxData,
        CONST.API_REQUEST_TYPE.READ,
      ),
    )
    // `makeRequestWithSideEffects` already swallows a read's non-2xx rejection
    // (see above), so this outer catch is a backstop: it guards against a
    // synchronous throw on the read path (or a future change) ever surfacing as
    // an unhandled rejection — which would pop the web dev-server error overlay.
    .catch((error: unknown) => {
      Log.info('[API] Swallowed rejected read request (queue)', false, {
        command,
        error: error instanceof Error ? error.message : String(error),
      });
    });
  return handled;
}

export {write, makeRequestWithSideEffects, read};
