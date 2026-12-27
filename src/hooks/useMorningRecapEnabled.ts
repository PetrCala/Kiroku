import useFeatureFlag from './useFeatureFlag';

/**
 * Whether the morning recap is on, for components: the `MORNING_RECAP` flag
 * together with `SESSION_OPS`. Re-renders when a remote override changes.
 * Outside React, use `isMorningRecapEnabled` (`@libs/MorningRecap`).
 */
function useMorningRecapEnabled(): boolean {
  const isRecapOn = useFeatureFlag('MORNING_RECAP');
  const areOpsOn = useFeatureFlag('SESSION_OPS');
  return isRecapOn && areOpsOn;
}

export default useMorningRecapEnabled;
