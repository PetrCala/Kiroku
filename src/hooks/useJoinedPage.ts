import {useIsFocused} from '@react-navigation/native';
import {useCallback, useEffect, useState} from 'react';
import {openJoinedEntries} from '@userActions/JoinedSession';
import type {JoinedSessionResult} from '@userActions/JoinedSession';
import type {JoinedSessionId} from '@src/types/onyx';
import useJoinedEntries from './useJoinedEntries';
import type {JoinedEntriesState} from './useJoinedEntries';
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
 * the device has and is read whenever it comes into view, and once the device is
 * back online.
 */
function useJoinedPage(joinedID: JoinedSessionId): JoinedPageState {
  const isFocused = useIsFocused();
  const isEnabled = useJoinedSessionsEnabled();
  const {isOffline} = useNetwork();
  const entries = useJoinedEntries(joinedID);
  const [lastRead, setLastRead] = useState<JoinedSessionResult['kind']>();

  const refresh = useCallback(
    () => openJoinedEntries(joinedID).then(({kind}) => setLastRead(kind)),
    [joinedID],
  );

  useEffect(() => {
    if (!isFocused || !isEnabled || isOffline) {
      return;
    }
    refresh();
  }, [isFocused, isEnabled, isOffline, refresh]);

  return {
    ...entries,
    status: getStatus(entries, lastRead, isOffline),
    refresh,
  };
}

export default useJoinedPage;
export type {JoinedPageState, JoinedPageStatus};
