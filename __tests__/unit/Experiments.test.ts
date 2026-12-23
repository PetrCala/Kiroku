/**
 * The split of docs/experiments.md §2.2 and the entry of §2.1. The app, the
 * server and the analysis skill each have their own copy of the split, and the
 * vectors are what keeps the three the same.
 */
import {
  getExperimentAssignment,
  getExperimentBucket,
  getExperimentGroup,
  isExperimentSplit,
} from '@libs/Experiments';
import type Experiment from '@src/types/onyx/Experiment';

const ACCOUNT = 'AbCdEfGhIjKlMnOpQrStUvWxYz01';

/** Bucket 479, so in the share from 4.8% up. */
const EXPERIMENT: Experiment = {
  id: 'aa_check_1',
  status: 'running',
  treatment: 50,
  min_version: '1.0.6',
  started_at: 1_800_000_000_000,
  planned_end_at: 1_802_000_000_000,
  steps: [{at: 1_800_000_000_000, treatment: 50}],
};

function without(field: keyof Experiment): Partial<Experiment> {
  const entry: Partial<Experiment> = {...EXPERIMENT};
  delete entry[field];
  return entry;
}

describe('the bucket', () => {
  it.each([
    ['feed_2027_01', 'AbCdEfGhIjKlMnOpQrStUvWxYz01', 9186],
    ['feed_2027_02', 'AbCdEfGhIjKlMnOpQrStUvWxYz01', 2617],
    ['feed_2027_01', 'zzzzzzzzzzzzzzzzzzzzzzzzzzzz', 7201],
    ['feed_2027_01', '0000000000000000000000000000', 8840],
    ['aa_check_1', 'AbCdEfGhIjKlMnOpQrStUvWxYz01', 479],
    ['aa_check_1', 'k3Jd8sPq1LmZx7VbN5cR2tYw9HgF', 5851],
    ['a', '', 1946],
    ['a', 'b', 9259],
  ])('of %s and "%s" is %i', (id, accountID, bucket) => {
    expect(getExperimentBucket(id, accountID)).toBe(bucket);
  });

  it('comes out even over many accounts', () => {
    const count = 20_000;
    const inShare = Array.from({length: count}, (_, index) =>
      getExperimentBucket('evenness', `account-${index}`),
    ).filter(bucket => bucket < 2_000).length;

    expect(inShare / count).toBeGreaterThan(0.19);
    expect(inShare / count).toBeLessThan(0.21);
  });
});

describe('the group', () => {
  it('is treatment when the bucket is below the share', () => {
    const groupAt = (treatment: number) =>
      getExperimentGroup({...EXPERIMENT, treatment}, ACCOUNT);

    expect(groupAt(0)).toBe('control');
    expect(groupAt(4.79)).toBe('control');
    expect(groupAt(4.8)).toBe('treatment');
    expect(groupAt(100)).toBe('treatment');
  });

  // `share * 100` gives 110.00000000000001, 56.99999999999999 and 3333.
  it.each([
    [1.1, 110],
    [0.57, 57],
    [33.33, 3333],
  ])('of a share of %d is cut off at bucket %i', (treatment, cutOff) => {
    const groupInBucket = (bucket: number) => {
      let index = 0;
      while (getExperimentBucket('cut_off', `user-${index}`) !== bucket) {
        index++;
      }
      return getExperimentGroup(
        {...EXPERIMENT, id: 'cut_off', treatment},
        `user-${index}`,
      );
    };

    expect(groupInBucket(cutOff - 1)).toBe('treatment');
    expect(groupInBucket(cutOff)).toBe('control');
  });

  it('only gains people when the share is raised', () => {
    const accounts = Array.from({length: 500}, (_, index) => `user-${index}`);
    const inTreatment = (treatment: number) =>
      accounts.filter(
        account =>
          getExperimentGroup({...EXPERIMENT, treatment}, account) ===
          'treatment',
      );

    expect(inTreatment(50)).toEqual(expect.arrayContaining(inTreatment(10)));
    expect(inTreatment(50).length).toBeGreaterThan(inTreatment(10).length);
  });

  it('is the other one after the groups traded places', () => {
    const swapped = {...EXPERIMENT, swapped_at: 1_800_000_500_000};

    expect(getExperimentGroup({...EXPERIMENT, treatment: 50}, ACCOUNT)).toBe(
      'treatment',
    );
    expect(getExperimentGroup({...swapped, treatment: 50}, ACCOUNT)).toBe(
      'control',
    );
    expect(getExperimentGroup({...swapped, treatment: 1}, ACCOUNT)).toBe(
      'treatment',
    );
  });
});

describe('an entry', () => {
  it.each([
    ['as the server writes it', EXPERIMENT],
    ['stopped', {...EXPERIMENT, status: 'stopped', stopped_at: 1_800_000_900}],
    ['swapped', {...EXPERIMENT, swapped_at: 1_800_000_500_000}],
    ['with a share of two decimals', {...EXPERIMENT, treatment: 33.33}],
    ['with a share that floats badly', {...EXPERIMENT, treatment: 1.1}],
    [
      'raised twice',
      {
        ...EXPERIMENT,
        treatment: 90,
        steps: [
          {at: 1, treatment: 10},
          {at: 2, treatment: 50},
          {at: 3, treatment: 90},
        ],
      },
    ],
  ])('is well formed %s', (_, entry) => {
    expect(isExperimentSplit(entry)).toBe(true);
  });

  it.each([
    ['nothing', undefined],
    ['null', null],
    ['a string', 'running'],
    ['a boolean', true],
    ['a list', [EXPERIMENT]],
    ['an empty object', {}],
    ['no id', without('id')],
    ['an empty id', {...EXPERIMENT, id: ''}],
    ['an id with a capital', {...EXPERIMENT, id: 'Feed'}],
    ['an id that starts with a digit', {...EXPERIMENT, id: '1_feed'}],
    ['an id with a dash', {...EXPERIMENT, id: 'feed-1'}],
    ['an id with a line break', {...EXPERIMENT, id: 'feed\n'}],
    ['an id of 41 characters', {...EXPERIMENT, id: 'a'.repeat(41)}],
    ['an id that is a number', {...EXPERIMENT, id: 7}],
    ['no status', without('status')],
    ['an unknown status', {...EXPERIMENT, status: 'paused'}],
    ['no share', without('treatment')],
    ['a share in a string', {...EXPERIMENT, treatment: '50'}],
    ['a share below zero', {...EXPERIMENT, treatment: -1}],
    ['a share above a hundred', {...EXPERIMENT, treatment: 100.01}],
    ['a share of three decimals', {...EXPERIMENT, treatment: 0.125}],
    ['a share that is not a number', {...EXPERIMENT, treatment: NaN}],
    ['no version', without('min_version')],
    ['a version with a build', {...EXPERIMENT, min_version: '1.0.6-3'}],
    ['a version of two numbers', {...EXPERIMENT, min_version: '1.0'}],
    ['a version with a v', {...EXPERIMENT, min_version: 'v1.0.6'}],
    ['a version with a leading zero', {...EXPERIMENT, min_version: '1.0.06'}],
    ['a version that is a number', {...EXPERIMENT, min_version: 1}],
    ['a swap that is a boolean', {...EXPERIMENT, swapped_at: true}],
    ['a swap that is null', {...EXPERIMENT, swapped_at: null}],
  ])('with %s counts as absent', (_, entry) => {
    expect(isExperimentSplit(entry)).toBe(false);
    expect(getExperimentAssignment(entry, ACCOUNT, '9.9.9')).toBeUndefined();
  });
});

describe('what the app does not use', () => {
  it.each([
    ['no start', without('started_at')],
    ['a start in a string', {...EXPERIMENT, started_at: '2027-01-01'}],
    ['no planned end', without('planned_end_at')],
    ['a planned end long gone', {...EXPERIMENT, planned_end_at: 1}],
    ['a planned end in a string', {...EXPERIMENT, planned_end_at: 'May'}],
    ['no steps', without('steps')],
    ['no step in the list', {...EXPERIMENT, steps: []}],
    ['steps of another shape', {...EXPERIMENT, steps: {a: {share: 200}}}],
    ['a stop in a string', {...EXPERIMENT, stopped_at: 'now'}],
    ['fields of a newer server', {...EXPERIMENT, note: 'hi', weeks: null}],
  ])('changes nothing: %s', (_, entry) => {
    expect(getExperimentAssignment(entry, ACCOUNT, '1.0.6')).toEqual({
      id: 'aa_check_1',
      group: 'treatment',
    });
  });
});

describe('the answer for an account', () => {
  it('names the experiment and the group', () => {
    expect(getExperimentAssignment(EXPERIMENT, ACCOUNT, '1.0.6')).toEqual({
      id: 'aa_check_1',
      group: 'treatment',
    });
  });

  it.each([
    ['stopped', {...EXPERIMENT, status: 'stopped'}, ACCOUNT],
    ['without an account', EXPERIMENT, ''],
  ])('is none when %s', (_, entry, accountID) => {
    expect(getExperimentAssignment(entry, accountID, '9.9.9')).toBeUndefined();
  });

  it.each([
    ['1.0.5', false],
    ['1.0.5-999', false],
    // semver alone reads the build number as a prerelease, older than 1.0.6.
    ['1.0.6-0', true],
    ['1.0.6-56', true],
    ['1.0.6', true],
    ['1.0.10-1', true],
    ['1.1.0-2', true],
    ['2.0.0', true],
    ['0.9.9', false],
    ['', false],
    ['unknown', false],
  ])('on version "%s" of the app, takes part: %s', (version, takesPart) => {
    expect(!!getExperimentAssignment(EXPERIMENT, ACCOUNT, version)).toBe(
      takesPart,
    );
  });
});
