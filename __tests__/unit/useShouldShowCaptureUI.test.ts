/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) and flag names are dictated by their modules */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds the global config directly, the way app open and the config channel deliver it */

/**
 * Which sessions get the capture UI. The backfill turned old sessions into
 * schema 2, so a release that ships with `SESSIONS_V2_SCHEMA` off must not
 * show the UI on them. Runs against real Onyx.
 */
import {act, renderHook, waitFor} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import useShouldShowCaptureUI from '@hooks/useShouldShowCaptureUI';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession} from '@src/types/onyx';

// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

const LEGACY_SESSION: DrinkingSession = {start_time: 0};
const SCHEMA_2_SESSION: DrinkingSession = {
  start_time: 0,
  schema_version: CONST.SESSION.SCHEMA_VERSION,
};

async function setFlag(value: boolean): Promise<void> {
  await act(async () => {
    await Onyx.set(ONYXKEYS.CONFIG, {
      app_settings: {},
      maintenance: {maintenance_mode: false},
      feature_flags: {SESSIONS_V2_SCHEMA: value},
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

describe('useShouldShowCaptureUI', () => {
  it('stays off for a backfilled session while the flag ships off', () => {
    const {result} = renderHook(() => useShouldShowCaptureUI(SCHEMA_2_SESSION));

    expect(result.current).toBe(false);
  });

  it('follows the flag on a schema 2 session', async () => {
    const {result} = renderHook(() => useShouldShowCaptureUI(SCHEMA_2_SESSION));

    await setFlag(true);
    await waitFor(() => expect(result.current).toBe(true));

    await setFlag(false);
    await waitFor(() => expect(result.current).toBe(false));
  });

  it('never shows on a legacy session or on no session', async () => {
    await setFlag(true);
    const legacy = renderHook(() => useShouldShowCaptureUI(LEGACY_SESSION));
    const missing = renderHook(() => useShouldShowCaptureUI(undefined));

    expect(legacy.result.current).toBe(false);
    expect(missing.result.current).toBe(false);
  });
});
