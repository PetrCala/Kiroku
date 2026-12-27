import {useCallback, useEffect, useRef, useState} from 'react';
import {expire, onBehind} from '@libs/JoinedEntriesReads';
import {openJoinedEntries} from '@userActions/JoinedSession';
import type {JoinedSessionResult} from '@userActions/JoinedSession';
import type {JoinedSessionId} from '@src/types/onyx';
import useJoinedEntries from './useJoinedEntries';
import type {JoinedEntriesState} from './useJoinedEntries';
import useIsOnScreen from './useIsOnScreen';
import useJoinedSessionsEnabled from './useJoinedSessionsEnabled';
import useNetwork from './useNetwork';

/**
 * What there is to show: the sessions, or why there are none. They're on their
 * way, they aren't shown together any more (or never were to this user, one
 * answer for both), the device is offline without them, or they didn't load.
 */
type JoinedPageStatus = 'ready' | 'loading' | 'gone' | 'offline' | 'failed';

type JoinedPageState = JoinedEntriesState & {
  status: JoinedPageStatus;

  /** Read the sessions again */
  refresh: () => Promise<void>;
};

function getStatus(
  {parts, hasLoaded}: JoinedEntriesState,
  lastRead: JoinedSessionResult['kind'] | undefined,
  isOffline: boolean,
): JoinedPageStatus {
  // The server's word goes over what the feed still has of them.
  if (lastRead === 'not_found') {
    return 'gone';
  }
  if (parts.length > 0) {
    return 'ready';
  }
  if (isOffline || lastRead === 'offline') {
    return 'offline';
  }
  if (lastRead === 'ok') {
    return hasLoaded ? 'gone' : 'loading';
  }
  return lastRead ? 'failed' : 'loading';
}

/**
 * The page behind a joint entry (docs/joined-sessions.md, 7). It opens with what
 * the device has and is read whenever it comes into view, also after the app was
 * in the background, and once the device is back online.
 *
 * Somebody in the link is pushed every change from then on. For anybody else what
 * was read is current only while they look, so the next look starts with old
 * numbers until it's read.
 */
function useJoinedPage(joinedID: JoinedSessionId): JoinedPageState {
  const isOnScreen = useIsOnScreen();
  const isEnabled = useJoinedSessionsEnabled();
  const {isOffline} = useNetwork();
  const entries = useJoinedEntries(joinedID);
  const [lastRead, setLastRead] = useState<JoinedSessionResult['kind']>();

  const refresh = useCallback(
    () => openJoinedEntries(joinedID).then(({kind}) => setLastRead(kind)),
    [joinedID],
  );

  useEffect(() => {
    if (!isOnScreen || !isEnabled || isOffline) {
      return;
    }
    refresh();
    return onBehind(joinedID, () => {
      refresh();
    });
  }, [isOnScreen, isEnabled, isOffline, joinedID, refresh]);

  // Asked only once they look away: that the user is in it can be news of a read.
  const isInIt = useRef(false);
  useEffect(() => {
    isInIt.current = entries.ownSessionId !== undefined;
  }, [entries.ownSessionId]);
  useEffect(() => {
    if (!isOnScreen) {
      return;
    }
    return () => {
      if (isInIt.current) {
        return;
      }
      expire(joinedID);
    };
  }, [isOnScreen, joinedID]);

  return {
    ...entries,
    status: getStatus(entries, lastRead, isOffline),
    refresh,
  };
}

export default useJoinedPage;
export type {JoinedPageState, JoinedPageStatus};
