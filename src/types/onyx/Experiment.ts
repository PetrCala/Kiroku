import type {Timestamp} from './OnyxCommon';

/** One share an experiment has had, and since when */
type ExperimentStep = {
  /** When the share took effect (ms) */
  at: Timestamp;

  /** Share of accounts with the flag on, in percent */
  treatment: number;
};

/**
 * A feature flag that is on for one share of accounts and off for the rest
 * (docs/experiments.md §2.1). Written by the admin routes in kiroku-api.
 */
type Experiment = {
  /** Names this run and seeds the split, so a new run gets a fresh split */
  id: string;

  /** A stopped one gives everybody the build's default */
  status: 'running' | 'stopped';

  /** Share of accounts with the flag on, in percent: 0 to 100, at most two decimals */
  treatment: number;

  /** First app version that takes part, without a build number */
  min_version: string;

  /** When it started (ms) */
  started_at: Timestamp;

  /** When it's meant to end (ms). Nothing in the app happens then: the readout goes by it */
  planned_end_at: Timestamp;

  /** Every share it has had, oldest first, the first one included */
  steps: ExperimentStep[];

  /** When the two groups traded places (ms), if they did */
  swapped_at?: Timestamp;

  /** When it was stopped (ms) */
  stopped_at?: Timestamp;
};

export default Experiment;
export type {ExperimentStep};
