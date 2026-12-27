import * as FeatureFlags from '@libs/FeatureFlags';

/**
 * Whether the morning recap is on. The flag counts only together with
 * `SESSION_OPS`: the recap adds drinks and ends the session by ops, and a
 * whole-session save could put back a name or a drink changed elsewhere. Use it
 * outside React; components use `useMorningRecapEnabled`.
 */
function isMorningRecapEnabled(): boolean {
  return (
    FeatureFlags.isEnabled('MORNING_RECAP') &&
    FeatureFlags.isEnabled('SESSION_OPS')
  );
}

export default isMorningRecapEnabled;
