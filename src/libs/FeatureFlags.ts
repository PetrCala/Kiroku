import Onyx from 'react-native-onyx';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {FeatureFlagOverrides} from '@src/types/onyx/Config';

type FeatureFlag = keyof typeof CONST.FEATURES;

// Remote overrides from the global config, kept in module state for the
// non-React `isEnabled`. The config arrives with every app open and reconnect,
// and live over the Pusher `config` channel.
let remoteOverrides: FeatureFlagOverrides | undefined;
Onyx.connectWithoutView({
  key: ONYXKEYS.CONFIG,
  callback: config => {
    remoteOverrides = config?.feature_flags;
  },
});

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
const internalBuildListeners = new Set<() => void>();

function setIsInternalBuild(value: boolean) {
  if (value === isInternalBuild) {
    return;
  }
  isInternalBuild = value;
  internalBuildListeners.forEach(listener => listener());
}

/** `useSyncExternalStore` snapshot for `useFeatureFlag`. */
function getIsInternalBuild(): boolean {
  return isInternalBuild;
}

/** `useSyncExternalStore` subscription for `useFeatureFlag`. */
function subscribeToInternalBuild(listener: () => void): () => void {
  internalBuildListeners.add(listener);
  return () => {
    internalBuildListeners.delete(listener);
  };
}

/**
 * Resolve a flag. A boolean remote override wins; anything else (absent,
 * `null`, a string) falls back to the build's default: the internal one in
 * `CONST.INTERNAL_BUILD_FEATURES` on an internal test install when it names
 * the flag, otherwise the compile-time default in `CONST.FEATURES`.
 */
function resolveFeatureFlag(
  flag: FeatureFlag,
  overrides: FeatureFlagOverrides | undefined,
  isInternal: boolean,
): boolean {
  const override = overrides?.[flag];
  if (typeof override === 'boolean') {
    return override;
  }
  const internalDefault = isInternal ? internalBuildDefaults[flag] : undefined;
  return internalDefault ?? Boolean(CONST.FEATURES[flag]);
}

/**
 * Single accessor for feature flags. A dev-only e2e override wins, then a
 * server override (`config/feature_flags/<FLAG>`) is checked, so a flag can be
 * switched off remotely as a kill switch without a release; otherwise the
 * build's default applies (see `resolveFeatureFlag`). See
 * contributingGuides/FEATURE_FLAGS.md.
 *
 * This doesn't re-render anything when an override changes. Components that
 * should react to a kill switch right away use `useFeatureFlag`.
 */
function isEnabled(flag: FeatureFlag): boolean {
  return (
    devOverrides[flag] ??
    resolveFeatureFlag(flag, remoteOverrides, isInternalBuild)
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
  getIsInternalBuild,
  isEnabled,
  resolveFeatureFlag,
  setDevOverride,
  setIsInternalBuild,
  subscribeToInternalBuild,
};
export type {FeatureFlag};
