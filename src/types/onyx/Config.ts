import type Experiment from './Experiment';
import type {Semver, Timestamp} from './OnyxCommon';

/** A model of global application settings */
type AppSettings = {
  /** Minimum supported version of the application */
  min_supported_version?: Semver;

  /** A minimum version in which a user can create a new account */
  min_user_creation_possible_version?: Semver;

  /** The latest app version available to the users */
  latest_version?: Semver;
};

/** A model of maintenance related data */
type Maintenance = {
  /** Whether or not a maintenance is ongoing */
  maintenance_mode: boolean;

  /** Start time of the maintenance */
  start_time?: number;

  /** End time of the maintenance */
  end_time?: number;
};

/**
 * Remote overrides for the app's feature flags, keyed by `CONST.FEATURES`
 * name (RTDB `config/feature_flags/<FLAG>`). A boolean wins over the
 * compile-time default; see `FeatureFlags.isEnabled`.
 */
type FeatureFlagOverrides = Partial<Record<string, boolean>>;

/**
 * Experiments, keyed by the flag they split (RTDB `config/experiments/<FLAG>`).
 * The type is what kiroku-api writes. Read an entry only through
 * `libs/Experiments`, which checks it field by field.
 */
type ExperimentEntries = Partial<Record<string, Experiment>>;

/** Global configuration data */
type Config = {
  /** Application settings */
  app_settings: AppSettings;

  /** Information about the application maintenance */
  maintenance: Maintenance;

  /** A timestamp representing the last update of terms and conditions */
  terms_last_updated?: Timestamp;

  /** Remote feature-flag overrides (kill switches) */
  feature_flags?: FeatureFlagOverrides;

  /** Flags that are on for a share of accounts (docs/experiments.md) */
  experiments?: ExperimentEntries;

  /**
   * Remote changes to the plan of Kiroku Plus (docs/premium.md, 5.2). Edited by
   * hand, so it's read only through `libs/Plus/resolvePlan`, which checks it
   * value by value
   */
  plus_plan?: unknown;

  /**
   * How many hours of inactivity before the server's sweep auto-closes an
   * ongoing session (kiroku-api `POST /v1/jobs/close-stale-sessions`). Absent
   * means the sweep is off for this environment, so nothing auto-closes. A
   * per-user `auto_close_sessions_after_hours` preference overrides it.
   */
  auto_close_default_hours?: number;
};

export default Config;
export type {Maintenance, AppSettings, ExperimentEntries, FeatureFlagOverrides};
