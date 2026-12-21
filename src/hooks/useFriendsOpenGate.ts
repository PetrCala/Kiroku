import {useFocusEffect} from '@react-navigation/native';
import {useCallback, useEffect, useRef} from 'react';
import FriendsOpenMetrics from '@libs/FriendsOpenMetrics';

type FriendsOpenGate = {
  /** The friend list is held behind placeholders (see `useFriendsData`). */
  isLoading: boolean;
  /** A friend's status is saved, so the list can paint at once. */
  hasSavedList: boolean;
  isOffline: boolean;
};

/**
 * What let a list that was not held back out: a saved list, a saved profile
 * while offline (the read is discarded, so nothing better can come), or
 * nothing at all, as when there are no friends to wait for.
 */
function getReleasedAtOnce({
  hasSavedList,
  isOffline,
}: Pick<FriendsOpenGate, 'hasSavedList' | 'isOffline'>) {
  if (hasSavedList) {
    return 'saved_list';
  }
  return isOffline ? 'offline' : 'none';
}

/**
 * Tells the running `friends_open` trace what let the friend list out of its
 * loading state.
 *
 * - On focus, when the list is not held back: it was released at once (see
 *   `getReleasedAtOnce`). `saved_list` is reported
 *   here too.
 * - When a held list is let go: by the read that settled, or offline, when the
 *   read was discarded. The timeout reports itself, before this runs; the trace
 *   keeps the first release.
 *
 * Reads the latest values through a ref, so a change in them never re-runs the
 * focus effect.
 */
function useFriendsOpenGate({
  isLoading,
  hasSavedList,
  isOffline,
}: FriendsOpenGate) {
  const latestRef = useRef({isLoading, hasSavedList, isOffline});
  const wasLoadingRef = useRef(isLoading);
  useEffect(() => {
    latestRef.current = {isLoading, hasSavedList, isOffline};
  });

  useEffect(() => {
    if (wasLoadingRef.current && !isLoading) {
      FriendsOpenMetrics.setAttributes({
        released_by: isOffline ? 'offline' : 'fetch',
      });
    }
    wasLoadingRef.current = isLoading;
  }, [isLoading, isOffline]);

  useFocusEffect(
    useCallback(() => {
      const latest = latestRef.current;
      FriendsOpenMetrics.setAttributes({
        saved_list: latest.hasSavedList ? 'yes' : 'none',
      });
      if (!latest.isLoading) {
        FriendsOpenMetrics.setAttributes({
          released_by: getReleasedAtOnce(latest),
        });
      }
    }, []),
  );
}

export default useFriendsOpenGate;
