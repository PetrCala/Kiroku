import {useIsFocused} from '@react-navigation/native';
import {useEffect} from 'react';
import * as SharedSession from '@userActions/SharedSession';
import type {DrinkingSessionId} from '@src/types/onyx';
import useSharedSessionsEnabled from './useSharedSessionsEnabled';

/**
 * Read the whole shared session whenever a screen showing it comes into
 * focus: the live screen and the summary. From then on the update stream keeps
 * it current; reading it again on focus catches up a device that missed some
 * of it (a cold start, a reconnect, a session joined on another phone).
 *
 * A failed read changes nothing, and a 404 never means "removed": until
 * kiroku-api#243 reaches production, the CDN there can hand back another
 * caller's 404 for this route.
 *
 * @param sessionId The session on screen
 * @param isShared Whether it is shared. A solo session is never read here.
 */
function useOpenSharedSession(
  sessionId: DrinkingSessionId | undefined,
  isShared: boolean,
): void {
  const isFocused = useIsFocused();
  const isEnabled = useSharedSessionsEnabled();

  useEffect(() => {
    if (!isFocused || !isEnabled || !isShared || !sessionId) {
      return;
    }
    SharedSession.openSharedSession(sessionId);
  }, [isFocused, isEnabled, isShared, sessionId]);
}

export default useOpenSharedSession;
