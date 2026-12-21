import {useFocusEffect} from '@react-navigation/native';
import {useCallback, useEffect, useRef} from 'react';
import FriendsOpenMetrics from '@libs/FriendsOpenMetrics';

type FriendsOpenGate = {
  /** The friend list is held behind placeholders (see `useFriendsData`). */
  isLoading: boolean;
  /** A friend's status is saved, so the list can paint at once. */
  hasSavedList: boolean;
  isOffline: boolean;
  /** How many friends the list was given. */
  friendCount: number;
};

const doNothing = () => {};

/**
 * What let a list that was not held back out: a saved list, a saved profile
 * while offline (the read is discarded, so nothing better can come), or
 * nothing at all.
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
 * loading state, and counts its batch reads.
 *
 * - On focus, when the list is not held back: it was released at once (see
 *   `getReleasedAtOnce`), and `saved_list` is reported with it. Nothing is
 *   reported while the list has no friends: that is the empty render before the
 *   real list arrives, and the first release sticks.
 * - When a held list is let go: by the read that settled, or offline, when the
 *   read was discarded. The timeout reports itself, before this runs; the trace
 *   keeps the first release.
 * - `traceRead` stamps one batch read: call it as the read starts, and call
 *   what it returns when the read settles. Offline the read is discarded, so it
 *   is not a network read and is not counted.
 *
 * Reads the latest values through a ref, so a change in them never re-runs the
 * read's effect.
 */
function useFriendsOpenGate({
  isLoading,
  hasSavedList,
  isOffline,
  friendCount,
}: FriendsOpenGate) {
  const hasFriends = friendCount > 0;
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
      if (!hasFriends) {
        return;
      }
      const latest = latestRef.current;
      FriendsOpenMetrics.setAttributes({
        saved_list: latest.hasSavedList ? 'yes' : 'none',
      });
      if (!latest.isLoading) {
        FriendsOpenMetrics.setAttributes({
          released_by: getReleasedAtOnce(latest),
        });
      }
    }, [hasFriends]),
  );

  const traceRead = useCallback(() => {
    if (latestRef.current.isOffline) {
      return doNothing;
    }
    FriendsOpenMetrics.mark('request_start');
    return () => {
      FriendsOpenMetrics.mark('request_end');
    };
  }, []);

  return {traceRead};
}

export default useFriendsOpenGate;
