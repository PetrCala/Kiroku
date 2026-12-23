import type {ExperimentGroup} from '@libs/Experiments';
import type {ExperimentReadyFlag} from '@libs/FeatureFlags';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import * as EventBuffer from './EventBuffer';

/**
 * Record that an account reached the place where an experiment's groups differ,
 * once per run. Through `useExperimentExposure`, not directly.
 */
function reportExposure(
  accountID: UserID,
  flag: ExperimentReadyFlag,
  experiment: string,
  group: ExperimentGroup,
) {
  EventBuffer.logOnce(
    `experiment_exposed:${accountID}:${experiment}`,
    'experiment_exposed',
    {flag, experiment, group},
  );
}

export default reportExposure;
