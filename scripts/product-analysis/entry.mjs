/**
 * What an experiment is and who is in which group: docs/experiments.md 2.1 and
 * 2.2, in the skill's own copy.
 */
const EXPERIMENT_ID = /^[a-z][a-z0-9_]{0,39}$/;
const VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;

/**
 * The account's place among 10,000, by FNV-1a with murmur3's final mix. The app
 * and the server hold the same lines; docs/experiments.md 2.2 has the values
 * all three are tested against.
 */
function experimentBucket(id, accountId) {
  /* eslint-disable no-bitwise -- the hash is defined on 32-bit words */
  const text = `${id}:${accountId}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35);
  hash ^= hash >>> 16;
  return (hash >>> 0) % 10000;
  /* eslint-enable no-bitwise */
}

/** Whether a share is 0 to 100 percent with at most two decimals. */
function isShare(value) {
  return (
    typeof value === 'number' &&
    value >= 0 &&
    value <= 100 &&
    Math.round(value * 100) / 100 === value
  );
}

/** The first bucket that is not in a share, so 0.57% is 57 of them. */
function cutOff(share) {
  return Math.round(share * 100);
}

/** Above the upper bound a number of milliseconds is no date any more. */
const isTime = value => Number.isFinite(value) && value > 0 && value <= 8.64e15;

/**
 * A stored entry, checked field by field. Returns `{entry, problems}`: one bad
 * field and there is no entry. The app only needs the id, the status, the share
 * and the version, and can follow an entry this refuses: with a wrong date or
 * step there is no telling who had what when.
 */
function parseEntry(raw) {
  const problems = [];
  const need = (ok, problem) => {
    if (!ok) {
      problems.push(problem);
    }
  };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {entry: null, problems: ['the entry is not an object']};
  }
  const optional = value => value === undefined || isTime(value);
  // The database turns a list into an object once an item is missing.
  const steps =
    raw.steps && typeof raw.steps === 'object' ? Object.values(raw.steps) : [];
  need(EXPERIMENT_ID.test(raw.id ?? ''), 'id is malformed');
  need(
    ['running', 'stopped'].includes(raw.status),
    'status is neither running nor stopped',
  );
  need(isShare(raw.treatment), 'treatment is not a share from 0 to 100');
  need(VERSION.test(raw.min_version ?? ''), 'min_version is malformed');
  need(isTime(raw.started_at), 'started_at is not a time');
  need(optional(raw.swapped_at), 'swapped_at is not a time');
  need(optional(raw.stopped_at), 'stopped_at is not a time');
  // An entry given by hand may have none. The server always writes it.
  need(optional(raw.planned_end_at), 'planned_end_at is not a time');
  need(
    !isTime(raw.planned_end_at) || raw.planned_end_at > raw.started_at,
    'planned_end_at is not after the start',
  );
  need(
    raw.status !== 'stopped' || isTime(raw.stopped_at),
    'it is stopped but has no stopped_at',
  );
  need(
    steps.length > 0 &&
      steps.every(step => isTime(step?.at) && isShare(step?.treatment)),
    'steps is empty or malformed',
  );
  if (!problems.length) {
    need(
      steps.every(
        (step, i) =>
          i === 0 ||
          (step.at >= steps[i - 1].at &&
            step.treatment >= steps[i - 1].treatment),
      ),
      'steps are not in order, or the share went down',
    );
    need(
      steps[steps.length - 1].treatment === raw.treatment,
      'the last step is not the current share',
    );
  }
  if (problems.length) {
    return {entry: null, problems};
  }
  return {
    problems,
    entry: {
      id: raw.id,
      status: raw.status,
      treatment: raw.treatment,
      min_version: raw.min_version,
      started_at: raw.started_at,
      ...(raw.planned_end_at && {planned_end_at: raw.planned_end_at}),
      steps: steps.map(({at, treatment}) => ({at, treatment})),
      ...(raw.swapped_at && {swapped_at: raw.swapped_at}),
      ...(raw.stopped_at && {stopped_at: raw.stopped_at}),
    },
  };
}

export {EXPERIMENT_ID, cutOff, experimentBucket, isShare, parseEntry};
