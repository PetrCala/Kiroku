import useJoinedSessionsEnabled from './useJoinedSessionsEnabled';
import useSharedSessionsEnabled from './useSharedSessionsEnabled';

/**
 * Whether there's anything a session code could open: a shared session, or
 * people to join sessions with. Both have codes of the same shape, and one
 * screen takes either.
 */
function useSessionCodesEnabled(): boolean {
  const areSharedSessionsOn = useSharedSessionsEnabled();
  const areJoinedSessionsOn = useJoinedSessionsEnabled();
  return areSharedSessionsOn || areJoinedSessionsOn;
}

export default useSessionCodesEnabled;
