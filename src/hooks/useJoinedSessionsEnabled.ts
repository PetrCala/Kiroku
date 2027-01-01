import useFeatureFlag from './useFeatureFlag';

/**
 * Whether joined sessions are on, for components: the `JOINED_SESSIONS` flag
 * together with `SESSION_OPS`. Re-renders when a remote override changes. Outside React, use `isJoinedSessionsEnabled`
 * (`@libs/JoinedSessionUtils`).
 *
 * With it off nothing about joined sessions renders, none of their routes is
 * called, and a `joinedSessions_*` key, a `joined_id` or a `joined_invites`
 * that arrives anyway is ignored.
 */
function useJoinedSessionsEnabled(): boolean {
  const isJoinedSessionsOn = useFeatureFlag('JOINED_SESSIONS');
  const areOpsOn = useFeatureFlag('SESSION_OPS');
  return isJoinedSessionsOn && areOpsOn;
}

export default useJoinedSessionsEnabled;
