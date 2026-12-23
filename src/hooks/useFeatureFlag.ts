import {resolveFeatureFlag} from '@libs/FeatureFlags';
import type {FeatureFlag} from '@libs/FeatureFlags';
import useFeatureFlagInputs from './useFeatureFlagInputs';

/**
 * `FeatureFlags.isEnabled` for components: re-renders when a remote override or
 * an experiment changes, so a kill switch takes effect on screen without
 * waiting for an unrelated re-render, when another account signs in, and once
 * launch has found out whether this is an internal test install.
 */
function useFeatureFlag(flag: FeatureFlag): boolean {
  const {overrides, experiments, isInternalBuild, accountID} =
    useFeatureFlagInputs();
  return resolveFeatureFlag(
    flag,
    overrides,
    isInternalBuild,
    experiments,
    accountID,
  );
}

export default useFeatureFlag;
