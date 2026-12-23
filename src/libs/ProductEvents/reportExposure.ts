import type {ExperimentGroup} from '@libs/Experiments';
import type {ExperimentReadyFlag} from '@libs/FeatureFlags';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import * as EventBuffer from './EventBuffer';

/** Who has already been counted for which experiment in this run of the app. */
const reported = new Set<string>();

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
  const exposure = `${accountID}:${experiment}`;
  // While counting is off nothing is noted either, so that somebody who
  // switches it on is still counted the next time they come here.
  if (reported.has(exposure) || EventBuffer.isOff()) {
    return;
  }
  reported.add(exposure);
  EventBuffer.log('experiment_exposed', {flag, experiment, group});
}

export default reportExposure;
