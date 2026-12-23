/**
 * Which group of an experiment an account is in (docs/experiments.md §2). Pure:
 * the flag rules around it are in `libs/FeatureFlags`.
 *
 * kiroku-api and the product-analysis skill carry their own copies of the split
 * and all of them have to agree on every account, so a change here is a change
 * in three places and in the vectors of the spec.
 */
import semver from 'semver';
import {cleanSemver} from '@libs/Validation';
import type Experiment from '@src/types/onyx/Experiment';

/** Control has the flag off, treatment has it on. */
type ExperimentGroup = 'control' | 'treatment';

/** The answer an experiment gives for one account. */
type ExperimentAssignment = {
  /** The id of the experiment */
  id: string;

  /** The group the account is in now, trades included */
  group: ExperimentGroup;
};

/** The part of an entry that decides who gets the flag. */
type ExperimentSplit = Pick<
  Experiment,
  'id' | 'status' | 'treatment' | 'min_version' | 'swapped_at'
>;

const EXPERIMENT_ID_PATTERN = /^[a-z][a-z0-9_]{0,39}$/;

/** The app versions an entry may name: three numbers, no build number. */
const MIN_VERSION_PATTERN = /^(?:0|[1-9]\d{0,3})(?:\.(?:0|[1-9]\d{0,3})){2}$/;

const BUCKET_COUNT = 10000;

/** How many buckets one percent of the accounts takes up. */
const BUCKETS_PER_PERCENT = BUCKET_COUNT / 100;

/* eslint-disable no-bitwise -- a hash is made of these */
/**
 * The bucket (0 to 9999) an account falls into for one experiment: FNV-1a with
 * murmur3's final mix. Changing anything here moves people between the groups
 * of a running experiment.
 */
function getExperimentBucket(id: string, accountID: string): number {
  const text = `${id}:${accountID}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35);
  hash ^= hash >>> 16;
  return (hash >>> 0) % BUCKET_COUNT;
}
/* eslint-enable no-bitwise */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isExperimentID(value: unknown): value is string {
  return typeof value === 'string' && EXPERIMENT_ID_PATTERN.test(value);
}

/** A share in percent, with no more decimals than the buckets can tell apart. */
function isShare(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    value >= 0 &&
    value <= 100 &&
    Math.round(value * BUCKETS_PER_PERCENT) / BUCKETS_PER_PERCENT === value
  );
}

function isTimestamp(value: unknown): value is number {
  return Number.isSafeInteger(value) && Number(value) > 0;
}

/**
 * Whether a value out of `config/experiments` can decide a flag. One bad field
 * among the ones the split needs and the entry counts as absent, because half
 * of it would split people differently here than on the server.
 *
 * The rest of an entry (its dates, its steps, whatever a newer server adds) is
 * for the readout and isn't looked at. Checking it would drop every older app
 * out of an experiment as soon as the server changes one of those fields.
 */
function isExperimentSplit(value: unknown): value is ExperimentSplit {
  return (
    isRecord(value) &&
    isExperimentID(value.id) &&
    (value.status === 'running' || value.status === 'stopped') &&
    isShare(value.treatment) &&
    typeof value.min_version === 'string' &&
    MIN_VERSION_PATTERN.test(value.min_version) &&
    (value.swapped_at === undefined || isTimestamp(value.swapped_at))
  );
}

/** The group an account is in while the experiment runs. */
function getExperimentGroup(
  experiment: ExperimentSplit,
  accountID: string,
): ExperimentGroup {
  // Rounded because a share like 1.1 comes out as 110.00000000000001, which
  // would let one bucket too many in.
  const isInShare =
    getExperimentBucket(experiment.id, accountID) <
    Math.round(experiment.treatment * BUCKETS_PER_PERCENT);
  const haveGroupsSwapped = experiment.swapped_at !== undefined;
  return isInShare !== haveGroupsSwapped ? 'treatment' : 'control';
}

/**
 * Whether this version of the app takes part. A build number doesn't count:
 * semver reads "1.0.6-3" as a prerelease, older than the "1.0.6" it's a build of.
 */
function isVersionIncluded(minVersion: string, appVersion: string): boolean {
  const version = semver.valid(cleanSemver(appVersion));
  return !!version && semver.gte(version, minVersion);
}

/**
 * What an entry decides for an account on this version of the app, or
 * `undefined` when it decides nothing.
 */
function getExperimentAssignment(
  entry: unknown,
  accountID: string,
  appVersion: string,
): ExperimentAssignment | undefined {
  if (
    !accountID ||
    !isExperimentSplit(entry) ||
    entry.status !== 'running' ||
    !isVersionIncluded(entry.min_version, appVersion)
  ) {
    return undefined;
  }
  return {id: entry.id, group: getExperimentGroup(entry, accountID)};
}

export {
  getExperimentAssignment,
  getExperimentBucket,
  getExperimentGroup,
  isExperimentID,
  isExperimentSplit,
};
export type {ExperimentAssignment, ExperimentGroup};
