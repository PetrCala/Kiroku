import useFeatureFlag from './useFeatureFlag';

/**
 * Whether shared sessions are on, for components: the `SHARED_SESSIONS` flag
 * together with `SESSION_OPS` and `SESSIONS_V2_SCHEMA`, because a shared
 * session takes ops only and ops need schema 2 entries. Re-renders when a
 * remote override changes. Outside React, use `isSharedSessionsEnabled`
 * (`@libs/SharedSessionUtils`).
 *
 * With it off nothing shared renders, no shared-session route is called, and a
 * `sharedSessions_*` key or `session_invites` that arrives anyway is ignored.
 */
function useSharedSessionsEnabled(): boolean {
  const isSharedSessionsOn = useFeatureFlag('SHARED_SESSIONS');
  const areOpsOn = useFeatureFlag('SESSION_OPS');
  const isSchemaOn = useFeatureFlag('SESSIONS_V2_SCHEMA');
  return isSharedSessionsOn && areOpsOn && isSchemaOn;
}

export default useSharedSessionsEnabled;
