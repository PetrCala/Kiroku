import type {NearbyCell} from '@libs/Nearby/cell';
import type {DrinkingSessionId} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

/** What every nearby request says: which of the account's devices is asking. */
type NearbyParams = {
  /** This install's id (`Device.getDeviceID`), the one pushes are registered under. */
  deviceId: string;
};

/**
 * Params for `POST /v1/nearby/settings`. Turning things off works from any
 * device; turning a friend on only from the one the feature is tied to.
 */
type UpdateNearbySettingsParams = NearbyParams & {
  /** Turn the whole thing on, here, or off everywhere. */
  enabled?: boolean;

  /** The friends to turn on or off. The ones left out stay as they are. */
  friends?: Record<UserID, boolean>;
};

/** Params for `POST /v1/nearby/ping`. The only one that says where. */
type SendNearbyPingParams = NearbyParams & {
  /** The live session the square belongs to. */
  sessionId: DrinkingSessionId;

  /** The square, never a coordinate. */
  cell: NearbyCell;
};

/** Params for `POST /v1/nearby/dismiss` and `POST /v1/nearby/ask`. */
type NearbyFriendParams = NearbyParams & {
  /** The friend the match is with. */
  friendId: UserID;
};

export type {
  NearbyFriendParams,
  NearbyParams,
  SendNearbyPingParams,
  UpdateNearbySettingsParams,
};
