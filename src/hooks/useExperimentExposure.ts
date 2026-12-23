import {useEffect} from 'react';
import {resolveExperiment} from '@libs/FeatureFlags';
import type {ExperimentReadyFlag} from '@libs/FeatureFlags';
import reportExposure from '@libs/ProductEvents/reportExposure';
import useFeatureFlagInputs from './useFeatureFlagInputs';

/**
 * Report that this account has reached the place where an experiment's two
 * groups first differ. Goes next to `useFeatureFlag('FLAG')` in the component
 * that shows the difference, and has to run in both groups, so never below a
 * check of the flag: reporting it only where the new thing is drawn compares
 * people who saw something with people who never came near it.
 *
 * Reports once per app run, and nothing while no experiment decides the flag.
 * See docs/experiments.md §2.4.
 */
function useExperimentExposure(flag: ExperimentReadyFlag): void {
  const {overrides, experiments, isInternalBuild, accountID} =
    useFeatureFlagInputs();
  const assignment = resolveExperiment(
    flag,
    overrides,
    isInternalBuild,
    experiments,
    accountID,
  );
  const experimentID = assignment?.id;
  const group = assignment?.group;

  useEffect(() => {
    if (!accountID || !experimentID || !group) {
      return;
    }
    reportExposure(accountID, flag, experimentID, group);
  }, [accountID, flag, experimentID, group]);
}

export default useExperimentExposure;
