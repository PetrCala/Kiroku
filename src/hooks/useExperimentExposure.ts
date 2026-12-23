import {useIsFocused} from '@react-navigation/native';
import {useEffect, useSyncExternalStore} from 'react';
import {resolveExperiment} from '@libs/FeatureFlags';
import type {ExperimentReadyFlag} from '@libs/FeatureFlags';
import * as EventBuffer from '@libs/ProductEvents/EventBuffer';
import reportExposure from '@libs/ProductEvents/reportExposure';
import useFeatureFlagInputs from './useFeatureFlagInputs';

/**
 * Report that this account has reached the place where an experiment's two
 * groups first differ. Goes next to `useFeatureFlag('FLAG')` in the screen that
 * shows the difference, and has to run in both groups, so never below a check
 * of the flag: reporting it only where the new thing is drawn compares people
 * who saw something with people who never came near it.
 *
 * Reports once per app run, and nothing while no experiment decides the flag.
 * The screen has to be in front: Home stays mounted under every other tab, and
 * somebody who switches events on in Settings isn't looking at it. They count
 * when they come back to it. See docs/experiments.md §2.4.
 */
function useExperimentExposure(flag: ExperimentReadyFlag): void {
  const {overrides, experiments, isInternalBuild, accountID} =
    useFeatureFlagInputs();
  const isInFront = useIsFocused();
  const areEventsOn = useSyncExternalStore(
    EventBuffer.subscribe,
    EventBuffer.isOn,
  );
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
    if (!isInFront || !areEventsOn || !accountID || !experimentID || !group) {
      return;
    }
    reportExposure(accountID, flag, experimentID, group);
  }, [isInFront, areEventsOn, accountID, flag, experimentID, group]);
}

export default useExperimentExposure;
