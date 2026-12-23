import {
  getNearbyMatchesUpdate,
  withoutNearbyUpdates,
} from '@libs/Nearby/updates';
import type Middleware from './types';

/**
 * Move the nearby matches from an answer's updates to `response.nearbyMatches`.
 * They stay in memory only, and everything in `onyxData` is written to disk.
 * Whoever sent the request puts them in the store, unless the session or the
 * user they were for is gone by then (`actions/Nearby`).
 */
const NearbyMatches: Middleware = requestResponse =>
  requestResponse.then(response => {
    if (!response?.onyxData) {
      return response;
    }
    const onyxData = withoutNearbyUpdates(response.onyxData);
    if (onyxData === response.onyxData) {
      return response;
    }
    return {
      ...response,
      onyxData,
      nearbyMatches: getNearbyMatchesUpdate(response.onyxData),
    };
  });

export default NearbyMatches;
