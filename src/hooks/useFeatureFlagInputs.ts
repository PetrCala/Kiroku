import {useSyncExternalStore} from 'react';
import type {OnyxEntry} from 'react-native-onyx';
import {useOnyx} from 'react-native-onyx';
import * as FeatureFlags from '@libs/FeatureFlags';
import type {SignedInAccount} from '@libs/FeatureFlags';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Config} from '@src/types/onyx';
import type {
  ExperimentEntries,
  FeatureFlagOverrides,
} from '@src/types/onyx/Config';

type FeatureFlagInputs = {
  overrides: FeatureFlagOverrides | undefined;
  experiments: ExperimentEntries | undefined;
  isInternalBuild: boolean;
  accountID: SignedInAccount;
};

// One selector per field, each returning what the config already holds: a
// selector that builds an object makes a new one on every read. Both read the
// same key, so an override and the experiment it masks always arrive together.
const overridesSelector = (config: OnyxEntry<Config>) => config?.feature_flags;
const experimentsSelector = (config: OnyxEntry<Config>) => config?.experiments;

/**
 * Everything a flag is resolved from besides the build itself. Re-renders when
 * any of it changes: the config, the signed-in account, or the answer to
 * whether this is an internal test install.
 */
function useFeatureFlagInputs(): FeatureFlagInputs {
  const [overrides] = useOnyx(ONYXKEYS.CONFIG, {
    selector: overridesSelector,
    canBeMissing: true,
  });
  const [experiments] = useOnyx(ONYXKEYS.CONFIG, {
    selector: experimentsSelector,
    canBeMissing: true,
  });
  const isInternalBuild = useSyncExternalStore(
    FeatureFlags.subscribe,
    FeatureFlags.getIsInternalBuild,
  );
  const accountID = useSyncExternalStore(
    FeatureFlags.subscribe,
    FeatureFlags.getAccountID,
  );
  return {overrides, experiments, isInternalBuild, accountID};
}

export default useFeatureFlagInputs;
