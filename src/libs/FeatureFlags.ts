import Onyx from 'react-native-onyx';
import type {TupleToUnion} from 'type-fest';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  ExperimentEntries,
  FeatureFlagOverrides,
} from '@src/types/onyx/Config';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import pkg from '../../package.json';
import {getExperimentAssignment} from './Experiments';
import type {ExperimentAssignment} from './Experiments';

type FeatureFlag = keyof typeof CONST.FEATURES;

/** The switches that experiments and events hang on can't be split themselves. */
type SplittableFlag = Exclude<FeatureFlag, 'EXPERIMENTS' | 'PRODUCT_EVENTS'>;

/** A flag an experiment may decide. */
type ExperimentReadyFlag = TupleToUnion<typeof CONST.EXPERIMENT_READY_FLAGS>;

/** Who is signed in: `null` for nobody, `undefined` until Firebase has said. */
type SignedInAccount = UserID | null | undefined;

// The type is the check that the list names real flags and neither switch.
const experimentReadyFlags: readonly SplittableFlag[] =
  CONST.EXPERIMENT_READY_FLAGS;

const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach(listener => listener());
}

/**
 * Hear about every change to what flags are resolved from: the global config,
 * the signed-in account, the kind of install. Also the `useSyncExternalStore`
 * subscription for `useFeatureFlagInputs`.
 */
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// Remote overrides and experiments from the global config, kept in module state
// for the non-React `isEnabled`. The config arrives with every app open and
// reconnect, and live over the Pusher `config` channel.
let remoteOverrides: FeatureFlagOverrides | undefined;
let remoteExperiments: ExperimentEntries | undefined;
let isConfigLoaded = false;
Onyx.connectWithoutView({
  key: ONYXKEYS.CONFIG,
  callback: config => {
    remoteOverrides = config?.feature_flags;
    remoteExperiments = config?.experiments;
    isConfigLoaded = !!config;
    notifyListeners();
  },
});

/**
 * Whether the app has a global config, from this launch or an earlier one.
 * Without it a flag reads its default, which an override may be about to change.
 */
function hasConfig(): boolean {
  return isConfigLoaded;
}

/**
 * Flags flipped for the current page load by the dev-only e2e hooks
 * (`src/libs/E2EHooks`). Always empty outside `__DEV__` builds.
 */
const devOverrides: Partial<Record<FeatureFlag, boolean>> = {};

const internalBuildDefaults: Partial<Record<FeatureFlag, boolean>> =
  CONST.INTERNAL_BUILD_FEATURES;

/**
 * Whether this install is an internal test build (TestFlight, the Play
 * internal track). `src/setup` sets it once the environment check answers, so
 * until then every install reads the store defaults. It is set from outside
 * because the check would pull `betaChecker` (and on Android Onyx and
 * `actions/AppUpdate`) into every module that reads a flag.
 */
let isInternalBuild = false;

function setIsInternalBuild(value: boolean) {
  if (value === isInternalBuild) {
    return;
  }
  isInternalBuild = value;
  notifyListeners();
}

/** `useSyncExternalStore` snapshot for `useFeatureFlagInputs`. */
function getIsInternalBuild(): boolean {
  return isInternalBuild;
}

/**
 * The signed-in account, which decides the group in an experiment. `src/setup`
 * sets it from Firebase Auth, from outside for the same reason as above.
 */
let accountID: SignedInAccount;

function setAccountID(value: UserID | null) {
  if (value === accountID) {
    return;
  }
  accountID = value;
  notifyListeners();
}

/** `useSyncExternalStore` snapshot for `useFeatureFlagInputs`. */
function getAccountID(): SignedInAccount {
  return accountID;
}

/**
 * What an experiment says about a flag, or `undefined` when none decides it: a
 * remote override is there and wins, experiments are switched off, the flag
 * isn't ready for one, nobody is signed in, this is an internal test install, or
 * the entry is missing, malformed, stopped or for a newer version of the app.
 */
function resolveExperiment(
  flag: FeatureFlag,
  overrides: FeatureFlagOverrides | undefined,
  isInternal: boolean,
  experiments: ExperimentEntries | undefined,
  account: SignedInAccount,
): ExperimentAssignment | undefined {
  if (
    !experiments ||
    !account ||
    isInternal ||
    typeof overrides?.[flag] === 'boolean' ||
    !experimentReadyFlags.some(readyFlag => readyFlag === flag) ||
    !resolveFeatureFlag('EXPERIMENTS', overrides, isInternal)
  ) {
    return undefined;
  }
  return getExperimentAssignment(experiments[flag], account, pkg.version);
}

/**
 * Resolve a flag. A boolean remote override wins; anything else (absent,
 * `null`, a string) leaves it to a running experiment, where there is one and
 * the account takes part (`resolveExperiment`). After that comes the build's
 * default: the internal one in `CONST.INTERNAL_BUILD_FEATURES` on an internal
 * test install when it names the flag, otherwise the compile-time default in
 * `CONST.FEATURES`.
 */
function resolveFeatureFlag(
  flag: FeatureFlag,
  overrides: FeatureFlagOverrides | undefined,
  isInternal: boolean,
  experiments?: ExperimentEntries,
  account?: SignedInAccount,
): boolean {
  const override = overrides?.[flag];
  if (typeof override === 'boolean') {
    return override;
  }
  const assignment = resolveExperiment(
    flag,
    overrides,
    isInternal,
    experiments,
    account,
  );
  if (assignment) {
    return assignment.group === 'treatment';
  }
  const internalDefault = isInternal ? internalBuildDefaults[flag] : undefined;
  return internalDefault ?? Boolean(CONST.FEATURES[flag]);
}

/**
 * Single accessor for feature flags. A dev-only e2e override wins, then a
 * server override (`config/feature_flags/<FLAG>`) is checked, so a flag can be
 * switched off remotely as a kill switch without a release; then an experiment
 * on the flag, and otherwise the build's default applies (see
 * `resolveFeatureFlag`). See contributingGuides/FEATURE_FLAGS.md.
 *
 * This doesn't re-render anything when the answer changes. Components that
 * should react to a kill switch right away use `useFeatureFlag`.
 */
function isEnabled(flag: FeatureFlag): boolean {
  // Merged, so that a dev override of `EXPERIMENTS` counts for other flags too.
  const overrides = __DEV__
    ? {...remoteOverrides, ...devOverrides}
    : remoteOverrides;
  return resolveFeatureFlag(
    flag,
    overrides,
    isInternalBuild,
    remoteExperiments,
    accountID,
  );
}

/**
 * Flip a flag in memory until the next page load, so an e2e spec can exercise
 * code that ships switched off. A no-op outside `__DEV__` builds, so a
 * production build always reads `CONST.FEATURES`.
 */
function setDevOverride(flag: FeatureFlag, value: boolean | undefined) {
  if (!__DEV__) {
    return;
  }
  if (value === undefined) {
    delete devOverrides[flag];
    return;
  }
  devOverrides[flag] = value;
}

export {
  getAccountID,
  getIsInternalBuild,
  hasConfig,
  isEnabled,
  resolveExperiment,
  resolveFeatureFlag,
  setAccountID,
  setDevOverride,
  setIsInternalBuild,
  subscribe,
};
export type {ExperimentReadyFlag, FeatureFlag, SignedInAccount};
