import {useMemo} from 'react';
import {getSessionsForInvite} from '@libs/JoinedSessionUtils';
import type {SessionForInvite} from '@libs/JoinedSessionUtils';
import type {JoinedInvite} from '@src/types/onyx';
import useCurrentUserDrinkingSessions from './useCurrentUserDrinkingSessions';
import useJoinedSessionsEnabled from './useJoinedSessionsEnabled';

const NO_SESSIONS: SessionForInvite[] = [];

/**
 * Which of the user's own sessions an invite may be about, the closest first. A
 * session that was just deleted isn't one of them while that can be undone.
 *
 * @param now - for how long a running session has gone on. One value for as long
 *   as the screen is up, so the list doesn't change under a finger.
 */
function useSessionsForInvite(
  invite: JoinedInvite | undefined,
  now: number,
): SessionForInvite[] {
  const isEnabled = useJoinedSessionsEnabled();
  const sessions = useCurrentUserDrinkingSessions();
  return useMemo(
    () =>
      isEnabled && invite
        ? getSessionsForInvite(sessions, invite, now)
        : NO_SESSIONS,
    [isEnabled, sessions, invite, now],
  );
}

export default useSessionsForInvite;
