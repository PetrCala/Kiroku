import type {ValueOf} from 'type-fest';
import type CONST from '@src/CONST';
import type {Timestamp, UserID} from './OnyxCommon';

/** What the main button of a match does */
type NearbyMatchAction = ValueOf<typeof CONST.NEARBY.MATCH_ACTION>;

/** A friend who might be nearby. Says nothing about where. */
type NearbyMatch = {
  /** When it was found (ms) */
  at: Timestamp;

  /** When the card goes away (ms) */
  expires_at: Timestamp;

  /** What the main button does */
  action: NearbyMatchAction;

  /** They asked to join the user's session */
  asked_by_friend?: true;

  /** The user asked to join theirs. Set whether or not the ask reached them. */
  asked_by_me?: true;

  /** Their session is over, so there is nothing left to join */
  ended?: true;
};

/**
 * The friends who might be nearby, by user ID. Kept in memory only
 * (docs/nearby-join.md, 4.4), so this is not the value of any Onyx key.
 */
type NearbyMatches = Record<UserID, NearbyMatch>;

export default NearbyMatches;
export type {NearbyMatch, NearbyMatchAction};
