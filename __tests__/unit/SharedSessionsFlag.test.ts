/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds the global config directly, the way app open and the config channel deliver it */

/**
 * `SHARED_SESSIONS` ships off in every build, and counts only while
 * `SESSION_OPS` is on too: a shared session takes ops only. Runs against real
 * Onyx, like the other flag tests.
 */
import {act, renderHook, waitFor} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import useSharedSessionsEnabled from '@hooks/useSharedSessionsEnabled';
import * as FeatureFlags from '@libs/FeatureFlags';
import {isSharedSessionsEnabled} from '@libs/SharedSessionUtils';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Config} from '@src/types/onyx';

// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

type Flags = {
  SHARED_SESSIONS: boolean;
  SESSION_OPS: boolean;
};

async function setFlags(flags: Flags): Promise<void> {
  const config: Config = {
    app_settings: {},
    maintenance: {maintenance_mode: false},
    feature_flags: flags,
  };
  await act(async () => {
    await Onyx.set(ONYXKEYS.CONFIG, config);
  });
}

// All four combinations of the two flags; only the all-on one enables.
const COMBINATIONS: Array<[boolean, boolean]> = [
  [false, false],
  [false, true],
  [true, false],
  [true, true],
];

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

describe('the SHARED_SESSIONS defaults', () => {
  it('is off by default', () => {
    expect(CONST.FEATURES.SHARED_SESSIONS).toBe(false);
    expect(isSharedSessionsEnabled()).toBe(false);
  });

  it('is not on for internal test installs, which run on production', () => {
    expect(Object.keys(CONST.INTERNAL_BUILD_FEATURES)).not.toContain(
      'SHARED_SESSIONS',
    );
    act(() => {
      FeatureFlags.setIsInternalBuild(true);
    });
    expect(FeatureFlags.isEnabled('SHARED_SESSIONS')).toBe(false);
    expect(isSharedSessionsEnabled()).toBe(false);
  });
});

describe('isSharedSessionsEnabled', () => {
  it.each(COMBINATIONS)(
    'SHARED_SESSIONS %s, SESSION_OPS %s',
    async (sharedSessions, sessionOps) => {
      await setFlags({
        SHARED_SESSIONS: sharedSessions,
        SESSION_OPS: sessionOps,
      });
      expect(isSharedSessionsEnabled()).toBe(sharedSessions && sessionOps);
    },
  );

  it('follows the remote kill switch', async () => {
    await setFlags({
      SHARED_SESSIONS: true,
      SESSION_OPS: true,
    });
    expect(isSharedSessionsEnabled()).toBe(true);

    await setFlags({
      SHARED_SESSIONS: false,
      SESSION_OPS: true,
    });
    expect(isSharedSessionsEnabled()).toBe(false);
  });
});

describe('useSharedSessionsEnabled', () => {
  it.each(COMBINATIONS)(
    'SHARED_SESSIONS %s, SESSION_OPS %s',
    async (sharedSessions, sessionOps) => {
      await setFlags({
        SHARED_SESSIONS: sharedSessions,
        SESSION_OPS: sessionOps,
      });
      const {result} = renderHook(() => useSharedSessionsEnabled());
      await waitFor(() =>
        expect(result.current).toBe(sharedSessions && sessionOps),
      );
    },
  );

  it('re-renders when the kill switch flips', async () => {
    await setFlags({
      SHARED_SESSIONS: true,
      SESSION_OPS: true,
    });
    const {result} = renderHook(() => useSharedSessionsEnabled());
    await waitFor(() => expect(result.current).toBe(true));

    await setFlags({
      SHARED_SESSIONS: false,
      SESSION_OPS: true,
    });
    await waitFor(() => expect(result.current).toBe(false));
  });
});
