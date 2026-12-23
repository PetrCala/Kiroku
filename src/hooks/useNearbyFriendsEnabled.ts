import useFeatureFlag from './useFeatureFlag';
import useSharedSessionsEnabled from './useSharedSessionsEnabled';

/**
 * Whether nearby friends can be used at all, for components: the
 * `NEARBY_FRIENDS` flag together with shared sessions. Re-renders when a remote
 * override changes. Outside React, use `isNearbyFriendsEnabled`. Whether the
 * user has turned it on is `useNearbyFriends`.
 */
function useNearbyFriendsEnabled(): boolean {
  const isNearbyOn = useFeatureFlag('NEARBY_FRIENDS');
  const areSharedSessionsOn = useSharedSessionsEnabled();
  return isNearbyOn && areSharedSessionsOn;
}

export default useNearbyFriendsEnabled;
