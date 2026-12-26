import {useIsFocused} from '@react-navigation/native';
import {useEffect} from 'react';
import {openJoinedSession} from '@userActions/JoinedSession';
import type {JoinedSessionId} from '@src/types/onyx';
import useJoinedSessionsEnabled from './useJoinedSessionsEnabled';
import useNetwork from './useNetwork';

/**
 * Read a link whenever a screen that shows who is in it comes into focus, the
 * live screen first of all: app open doesn't bring links, and a round goes only
 * to the people this device knows of. From then on the update stream keeps it
 * current. Read again once the device is back online, for a link it opened
 * without.
 *
 * @param joinedID - `undefined` for a session that isn't in any
 */
function useOpenJoinedSession(joinedID: JoinedSessionId | undefined): void {
  const isFocused = useIsFocused();
  const isEnabled = useJoinedSessionsEnabled();
  const {isOffline} = useNetwork();

  useEffect(() => {
    if (!isFocused || !isEnabled || isOffline || !joinedID) {
      return;
    }
    openJoinedSession(joinedID);
  }, [isFocused, isEnabled, isOffline, joinedID]);
}

export default useOpenJoinedSession;
