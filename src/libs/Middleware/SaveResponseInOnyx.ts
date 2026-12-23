import {isNearbyCommand} from '@libs/API/privateCommands';
import {SIDE_EFFECT_REQUEST_COMMANDS, WRITE_COMMANDS} from '@libs/API/types';
import * as OnyxUpdates from '@userActions/OnyxUpdates';
import CONST from '@src/CONST';
import type Request from '@src/types/onyx/Request';
import type Response from '@src/types/onyx/Response';
import type Middleware from './types';

// If we're executing any of these requests, we don't need to trigger our OnyxUpdates flow to update the current data even if our current value is out of
// date because all these requests are updating the app to the most current state.
const requestsToIgnoreLastUpdateID: string[] = [
  WRITE_COMMANDS.OPEN_APP,
  SIDE_EFFECT_REQUEST_COMMANDS.RECONNECT_APP,
  SIDE_EFFECT_REQUEST_COMMANDS.GET_MISSING_ONYX_MESSAGES,
];

/**
 * The request as it may be stored. When the answer shows that updates were
 * missed, both wait in Onyx until those are fetched, and Onyx is written to
 * disk. A nearby request says where the user is, so what it sent is left out;
 * only the type is needed, to know how to apply the answer.
 */
function getStorableRequest(request: Request): Request {
  if (!isNearbyCommand(request.command)) {
    return request;
  }
  return {
    ...request,
    data: {apiRequestType: request.data?.apiRequestType},
  };
}

/** The response as it may be stored, for the same reason: without who is nearby. */
function getStorableResponse({
  nearbyMatches,
  ...storableResponse
}: Response): Response {
  return storableResponse;
}

const SaveResponseInOnyx: Middleware = (requestResponse, request) =>
  requestResponse.then((response = {}) => {
    const onyxUpdates = response?.onyxData ?? [];

    // Sometimes we call requests that are successfull but they don't have any response or any success/failure/finally data to set. Let's return early since
    // we don't need to store anything here.
    if (
      !onyxUpdates &&
      !request.successData &&
      !request.failureData &&
      !request.finallyData
    ) {
      return Promise.resolve(response);
    }

    const responseToApply = {
      type: CONST.ONYX_UPDATE_TYPES.HTTPS,
      lastUpdateID: Number(response?.lastUpdateID ?? 0),
      previousUpdateID: Number(response?.previousUpdateID ?? 0),
      request: getStorableRequest(request),
      response: response ?? {},
    };

    if (
      requestsToIgnoreLastUpdateID.includes(request.command) ||
      !OnyxUpdates.doesClientNeedToBeUpdated(
        Number(response?.previousUpdateID ?? 0),
      )
    ) {
      return OnyxUpdates.apply(responseToApply);
    }

    // The request's own data is applied (for a write: queued and stored) whatever is missing. Only the response's onyxData waits for the missing updates.
    const requestDataApplied = OnyxUpdates.applyRequestData(
      request,
      responseToApply.response,
    );

    // Save the update IDs to Onyx so they can be used to fetch incremental updates if the client gets out of sync from the server.
    // This also pauses the queue while the gap is resolved, so that updates happen in order. Whoever resolves it unpauses the queue, which can
    // be before this request is handled: nothing may pause it again for this response.
    OnyxUpdates.saveUpdateInformation({
      ...responseToApply,
      response: getStorableResponse(responseToApply.response),
    });

    // The request queue keeps a write until this settles.
    return requestDataApplied.then(() => response);
  });

export default SaveResponseInOnyx;
