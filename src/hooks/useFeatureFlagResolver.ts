import {resolveFeatureFlag} from '@libs/FeatureFlags';
import type {FeatureFlag} from '@libs/FeatureFlags';
import useFeatureFlagInputs from './useFeatureFlagInputs';

/**
 * `useFeatureFlag` for code that only finds out at run time which flags it
 * needs: returns the function that answers for any of them.
 */
function useFeatureFlagResolver(): (flag: FeatureFlag) => boolean {
  const {overrides, experiments, isInternalBuild, accountID} =
    useFeatureFlagInputs();
  return (flag: FeatureFlag) =>
    resolveFeatureFlag(
      flag,
      overrides,
      isInternalBuild,
      experiments,
      accountID,
    );
}

export default useFeatureFlagResolver;
