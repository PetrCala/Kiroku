import * as FeatureFlags from '@libs/FeatureFlags';
import {isSharedSessionsEnabled} from '@libs/SharedSessionUtils';

/**
 * Whether nearby friends can be used at all: its flag, together with shared
 * sessions, which are all a match leads to. Use it outside React; components
 * use `useNearbyFriendsEnabled`. It says nothing about whether the user has
 * turned it on.
 */
function isNearbyFriendsEnabled(): boolean {
  return FeatureFlags.isEnabled('NEARBY_FRIENDS') && isSharedSessionsEnabled();
}

export default isNearbyFriendsEnabled;
