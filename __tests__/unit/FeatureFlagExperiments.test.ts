/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds the global config directly, the way app open and the config channel deliver it */

/**
 * Where an experiment comes in when a flag is resolved (docs/experiments.md
 * §2.3), for `FeatureFlags.isEnabled` and `useFeatureFlag` alike. Runs against
 * real Onyx.
 */
import {act, renderHook, waitFor} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import useFeatureFlag from '@hooks/useFeatureFlag';
import useFeatureFlagResolver from '@hooks/useFeatureFlagResolver';
import * as FeatureFlags from '@libs/FeatureFlags';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Config} from '@src/types/onyx';
import type Experiment from '@src/types/onyx/Experiment';

// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

// Off on every install, so an answer of `true` can only come from an experiment.
const FLAG = 'AA_CHECK';

// Buckets 479 and 5851 in `aa_check_1`: on either side of a share of 50.
const IN_TREATMENT = 'AbCdEfGhIjKlMnOpQrStUvWxYz01';
const IN_CONTROL = 'k3Jd8sPq1LmZx7VbN5cR2tYw9HgF';

const ON = {EXPERIMENTS: true};

function experiment(changes: Partial<Experiment> = {}): Experiment {
  return {
    id: 'aa_check_1',
    status: 'running',
    treatment: 50,
    min_version: '1.0.0',
    started_at: 1_800_000_000_000,
    planned_end_at: 1_802_000_000_000,
    steps: [{at: 1_800_000_000_000, treatment: 50}],
    ...changes,
  };
}

function setConfig(config: Partial<Config> | null): Promise<void> {
  return act(async () => {
    await Onyx.set(
      ONYXKEYS.CONFIG,
      config && {
        app_settings: {},
        maintenance: {maintenance_mode: false},
        ...config,
      },
    );
  });
}

function setAccount(accountID: string | null) {
  act(() => FeatureFlags.setAccountID(accountID));
}

/** A flag as both readers resolve it, which has to be the same answer. */
function readFlag(flag: FeatureFlags.FeatureFlag = FLAG): boolean {
  const {result, unmount} = renderHook(() => useFeatureFlag(flag));
  const fromHook = result.current;
  unmount();
  expect(FeatureFlags.isEnabled(flag)).toBe(fromHook);
  return fromHook;
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  await act(async () => {
    await Onyx.clear();
  });
  setAccount(IN_TREATMENT);
});

afterEach(() => {
  act(() => {
    FeatureFlags.setIsInternalBuild(false);
    FeatureFlags.setDevOverride('EXPERIMENTS', undefined);
    FeatureFlags.setDevOverride(FLAG, undefined);
  });
});

describe('the new flags', () => {
  it.each(['EXPERIMENTS', 'PRODUCT_EVENTS', 'AA_CHECK'] as const)(
    '%s ships off, on internal installs too',
    flag => {
      expect(CONST.FEATURES[flag]).toBe(false);
      expect(flag in CONST.INTERNAL_BUILD_FEATURES).toBe(false);
    },
  );

  it('are ready for an experiment only where the spec says so', () => {
    expect(CONST.EXPERIMENT_READY_FLAGS).toEqual([
      'AA_CHECK',
      'KIROKU_PLUS',
      'KIROKU_PLUS_B',
    ]);
  });
});

describe('a running experiment', () => {
  it('turns the flag on for treatment and off for control', async () => {
    await setConfig({feature_flags: ON, experiments: {[FLAG]: experiment()}});
    expect(readFlag()).toBe(true);

    setAccount(IN_CONTROL);
    expect(readFlag()).toBe(false);
  });

  it('changes nothing while EXPERIMENTS is off', async () => {
    const experiments = {[FLAG]: experiment({treatment: 100})};
    await setConfig({experiments});
    expect(readFlag()).toBe(false);

    await setConfig({feature_flags: {EXPERIMENTS: false}, experiments});
    expect(readFlag()).toBe(false);
  });

  it.each([true, false])('loses to a remote %s', async override => {
    await setConfig({
      feature_flags: {...ON, [FLAG]: override},
      experiments: {[FLAG]: experiment({treatment: override ? 0 : 100})},
    });
    expect(readFlag()).toBe(override);
  });

  it('is not masked by an override that is not a boolean', async () => {
    const overrides: Record<string, unknown> = {...ON, [FLAG]: 'false'};
    await setConfig({
      feature_flags: overrides as Config['feature_flags'],
      experiments: {[FLAG]: experiment({treatment: 100})},
    });
    expect(readFlag()).toBe(true);
  });

  it('leaves internal test installs on their own default', async () => {
    act(() => FeatureFlags.setIsInternalBuild(true));
    await setConfig({
      feature_flags: ON,
      experiments: {[FLAG]: experiment({treatment: 100})},
    });
    expect(readFlag()).toBe(false);
  });

  it('takes a flag that is on by default away from control', async () => {
    // No ready flag is on by default, so one is made so for this test.
    const defaults = CONST.FEATURES as Record<string, boolean>;
    defaults[FLAG] = true;
    try {
      await setConfig({feature_flags: ON, experiments: {[FLAG]: experiment()}});
      expect(readFlag()).toBe(true);

      setAccount(IN_CONTROL);
      expect(readFlag()).toBe(false);
    } finally {
      defaults[FLAG] = false;
    }
  });

  it('decides nothing while nobody is signed in', async () => {
    await setConfig({
      feature_flags: ON,
      experiments: {[FLAG]: experiment({treatment: 100})},
    });
    setAccount(null);
    expect(readFlag()).toBe(false);
  });

  it.each(['EXPERIMENTS', 'PRODUCT_EVENTS', 'SESSION_OPS'] as const)(
    'cannot split %s',
    async flag => {
      const byDefault = CONST.FEATURES[flag];
      await setConfig({
        feature_flags: flag === 'EXPERIMENTS' ? {} : ON,
        experiments: {[flag]: experiment({treatment: byDefault ? 0 : 100})},
      });
      expect(readFlag(flag)).toBe(byDefault);
    },
  );

  it('waits for the version it names', async () => {
    await setConfig({
      feature_flags: ON,
      experiments: {
        [FLAG]: experiment({treatment: 100, min_version: '999.0.0'}),
      },
    });
    expect(readFlag()).toBe(false);
  });

  it('counts as absent when it is malformed', async () => {
    await setConfig({
      feature_flags: ON,
      experiments: {
        [FLAG]: experiment({treatment: 100, min_version: '1.0'}),
      },
    });
    expect(readFlag()).toBe(false);
  });

  it.each([null, 'all', [FLAG], 7])(
    'survives %p in place of the entries',
    async experiments => {
      await setConfig({
        feature_flags: ON,
        experiments: experiments as unknown as Config['experiments'],
      });
      expect(readFlag()).toBe(false);
    },
  );

  it('loses to a dev override outside React, and reads one of EXPERIMENTS', async () => {
    await setConfig({
      experiments: {[FLAG]: experiment({treatment: 100})},
    });
    FeatureFlags.setDevOverride('EXPERIMENTS', true);
    expect(FeatureFlags.isEnabled(FLAG)).toBe(true);

    FeatureFlags.setDevOverride(FLAG, false);
    expect(FeatureFlags.isEnabled(FLAG)).toBe(false);
  });
});

describe('a component on screen', () => {
  it.each([
    ['useFeatureFlag', () => useFeatureFlag(FLAG)],
    ['useFeatureFlagResolver', () => useFeatureFlagResolver()(FLAG)],
  ])('%s follows the experiment, account and install', async (_name, read) => {
    const running = {feature_flags: ON, experiments: {[FLAG]: experiment()}};
    const {result} = renderHook(read);
    expect(result.current).toBe(false);

    await setConfig(running);
    await waitFor(() => expect(result.current).toBe(true));

    // Stopped live, as the config channel delivers it.
    await setConfig({
      ...running,
      experiments: {
        [FLAG]: experiment({status: 'stopped', stopped_at: 1_800_000_900_000}),
      },
    });
    await waitFor(() => expect(result.current).toBe(false));

    await setConfig(running);
    await waitFor(() => expect(result.current).toBe(true));

    // The groups trade places.
    await setConfig({
      ...running,
      experiments: {[FLAG]: experiment({swapped_at: 1_800_000_500_000})},
    });
    await waitFor(() => expect(result.current).toBe(false));

    // Another account signs in, on the other side of the split.
    setAccount(null);
    expect(result.current).toBe(false);
    setAccount(IN_CONTROL);
    expect(result.current).toBe(true);

    // The environment check says it's TestFlight after all, which takes no
    // part in experiments.
    act(() => FeatureFlags.setIsInternalBuild(true));
    expect(result.current).toBe(false);
  });

  it('does not re-render when the config changes but the answer does not', async () => {
    const config = {feature_flags: ON, experiments: {[FLAG]: experiment()}};
    await setConfig(config);
    let renders = 0;
    renderHook(() => {
      renders++;
      return useFeatureFlag(FLAG);
    });
    await waitFor(() => expect(renders).toBeGreaterThan(0));
    const settled = renders;

    // The same entries in new objects, which is what every app open brings.
    await setConfig({
      ...JSON.parse(JSON.stringify(config)),
      terms_last_updated: 5,
    } as Config);
    expect(renders).toBe(settled);
  });
});
