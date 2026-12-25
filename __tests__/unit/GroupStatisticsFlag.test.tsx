/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds the global config directly, the way app open and the config channel deliver it */

/**
 * `GROUP_STATISTICS` ships off in every build and needs `GROUPS`. What the
 * Statistics tab looks like makes no difference to it. Runs against real Onyx,
 * like the other flag tests.
 */
import {act, renderHook, waitFor} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import useGroupStatisticsEnabled from '@hooks/useGroupStatisticsEnabled';
import * as FeatureFlags from '@libs/FeatureFlags';
import {isGroupStatisticsEnabled} from '@libs/GroupUtils';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';

// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

type Flags = Partial<
  Record<'GROUPS' | 'GROUP_STATISTICS' | 'NEW_STATISTICS', boolean>
>;

async function setFlags(flags: Flags): Promise<void> {
  await act(async () => {
    await Onyx.set(ONYXKEYS.CONFIG, {
      app_settings: {},
      maintenance: {maintenance_mode: false},
      feature_flags: flags,
    });
  });
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  await act(async () => {
    await Onyx.clear();
  });
});

afterEach(() => {
  act(() => {
    FeatureFlags.setIsInternalBuild(false);
  });
});

describe('the GROUP_STATISTICS flag', () => {
  it('is off by default, on internal test installs too', () => {
    expect(CONST.FEATURES.GROUP_STATISTICS).toBe(false);
    expect(Object.keys(CONST.INTERNAL_BUILD_FEATURES)).not.toContain(
      'GROUP_STATISTICS',
    );
    expect(CONST.EXPERIMENT_READY_FLAGS).not.toContain('GROUP_STATISTICS');
    act(() => {
      FeatureFlags.setIsInternalBuild(true);
    });
    expect(isGroupStatisticsEnabled()).toBe(false);
  });

  it.each<[Flags, boolean]>([
    [{}, false],
    [{GROUPS: true}, false],
    [{GROUP_STATISTICS: true}, false],
    [{GROUP_STATISTICS: true, NEW_STATISTICS: true}, false],
    [{GROUPS: true, GROUP_STATISTICS: true}, true],
    [{GROUPS: true, GROUP_STATISTICS: true, NEW_STATISTICS: false}, true],
  ])('with %j is on: %s', async (flags, isOn) => {
    await setFlags(flags);
    const {result} = renderHook(() => useGroupStatisticsEnabled());
    await waitFor(() => {
      expect(result.current).toBe(isOn);
    });
    expect(isGroupStatisticsEnabled()).toBe(isOn);
  });
});
