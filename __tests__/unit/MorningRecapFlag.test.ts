/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds the global config directly, the way app open and the config channel deliver it */

/**
 * `MORNING_RECAP` is off for store installs and on for internal test ones, and
 * counts only while `SESSION_OPS` is on too. Runs against real Onyx, like the
 * other flag tests.
 */
import {act, renderHook, waitFor} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import useMorningRecapEnabled from '@hooks/useMorningRecapEnabled';
import * as FeatureFlags from '@libs/FeatureFlags';
import {isMorningRecapEnabled} from '@libs/MorningRecap';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Config} from '@src/types/onyx';

// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

async function setFlags(
  flags: Partial<Record<'MORNING_RECAP' | 'SESSION_OPS', boolean>>,
): Promise<void> {
  const config: Config = {
    app_settings: {},
    maintenance: {maintenance_mode: false},
    feature_flags: flags,
  };
  await act(async () => {
    await Onyx.set(ONYXKEYS.CONFIG, config);
  });
}

function setIsInternalBuild(value: boolean) {
  act(() => FeatureFlags.setIsInternalBuild(value));
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  await act(async () => {
    await Onyx.clear();
  });
});

afterEach(() => setIsInternalBuild(false));

it('is off for store installs', () => {
  expect(CONST.FEATURES.MORNING_RECAP).toBe(false);
  expect(isMorningRecapEnabled()).toBe(false);
});

it('is on for internal test installs, once the app knows it is one', async () => {
  const {result} = renderHook(() => useMorningRecapEnabled());
  expect(result.current).toBe(false);
  setIsInternalBuild(true);
  expect(isMorningRecapEnabled()).toBe(true);
  await waitFor(() => expect(result.current).toBe(true));
});

it('can be switched off remotely on internal test installs', async () => {
  setIsInternalBuild(true);
  const {result} = renderHook(() => useMorningRecapEnabled());
  await setFlags({MORNING_RECAP: false});
  expect(isMorningRecapEnabled()).toBe(false);
  await waitFor(() => expect(result.current).toBe(false));
});

it('counts for nothing without the session ops', async () => {
  setIsInternalBuild(true);
  const {result} = renderHook(() => useMorningRecapEnabled());
  await setFlags({SESSION_OPS: false});
  expect(isMorningRecapEnabled()).toBe(false);
  await waitFor(() => expect(result.current).toBe(false));
});
