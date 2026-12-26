import type {UserID} from './OnyxCommon';

/** What one user turned off that the server hasn't confirmed. */
type NearbyOwedTurnOff = {
  /** Nearby friends as a whole */
  everything?: true;

  /** Single friends */
  friends?: Record<UserID, true>;
};

/**
 * What was turned off in nearby friends and may still be on at the server, by
 * the user who turned it off. Kept through sign-out, which empties the request
 * queue: somebody who turns this off without a connection and signs out would
 * otherwise have it on again after signing in.
 */
type NearbyOwedTurnOffs = Record<UserID, NearbyOwedTurnOff>;

export default NearbyOwedTurnOffs;
export type {NearbyOwedTurnOff};
