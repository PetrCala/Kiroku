import {useSyncExternalStore} from 'react';
import * as ForegroundSync from '@libs/ForegroundSync';

/**
 * Whether the app has heard from the server since it came to the front. See
 * `ForegroundSync` for what that does and doesn't promise.
 */
function useHasSyncedSinceCameToFront(): boolean {
  return useSyncExternalStore(
    ForegroundSync.subscribe,
    ForegroundSync.hasSyncedSinceCameToFront,
  );
}

export default useHasSyncedSinceCameToFront;
