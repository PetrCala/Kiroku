import useGroupsEnabled from './useGroupsEnabled';
import useSharedSessionsEnabled from './useSharedSessionsEnabled';

/**
 * Whether a group can have sessions, for components: groups together with
 * shared sessions. It gates the start button, the sessions that are on, and the
 * groups as chips in a session's invite picker. Outside React, use
 * `isGroupSessionsEnabled` (`@libs/GroupUtils`).
 */
function useGroupSessionsEnabled(): boolean {
  const isGroupsOn = useGroupsEnabled();
  const isSharedSessionsOn = useSharedSessionsEnabled();
  return isGroupsOn && isSharedSessionsOn;
}

export default useGroupSessionsEnabled;
