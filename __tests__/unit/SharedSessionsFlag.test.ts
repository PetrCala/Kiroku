/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds the global config directly, the way app open and the config channel deliver it */

/**
 * `SHARED_SESSIONS` ships off in every build, and counts only while
 * `SESSION_OPS` and `SESSIONS_V2_SCHEMA` are on too: a shared session takes
 * ops only, and ops need schema 2 entries. Runs against real Onyx, like the
 * other flag tests.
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
  SESSIONS_V2_SCHEMA: boolean;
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

// All eight combinations of the three flags; only the all-on one enables.
const COMBINATIONS: Array<[boolean, boolean, boolean]> = [
  [false, false, false],
  [false, false, true],
  [false, true, false],
  [false, true, true],
  [true, false, false],
  [true, false, true],
  [true, true, false],
  [true, true, true],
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
    'SHARED_SESSIONS %s, SESSION_OPS %s, SESSIONS_V2_SCHEMA %s',
    async (sharedSessions, sessionOps, schemaV2) => {
      await setFlags({
        SHARED_SESSIONS: sharedSessions,
        SESSION_OPS: sessionOps,
        SESSIONS_V2_SCHEMA: schemaV2,
      });
      expect(isSharedSessionsEnabled()).toBe(
        sharedSessions && sessionOps && schemaV2,
      );
    },
  );

  it('follows the remote kill switch', async () => {
    await setFlags({
      SHARED_SESSIONS: true,
      SESSION_OPS: true,
      SESSIONS_V2_SCHEMA: true,
    });
    expect(isSharedSessionsEnabled()).toBe(true);

    await setFlags({
      SHARED_SESSIONS: false,
      SESSION_OPS: true,
      SESSIONS_V2_SCHEMA: true,
    });
    expect(isSharedSessionsEnabled()).toBe(false);
  });
});

describe('useSharedSessionsEnabled', () => {
  it.each(COMBINATIONS)(
    'SHARED_SESSIONS %s, SESSION_OPS %s, SESSIONS_V2_SCHEMA %s',
    async (sharedSessions, sessionOps, schemaV2) => {
      await setFlags({
        SHARED_SESSIONS: sharedSessions,
        SESSION_OPS: sessionOps,
        SESSIONS_V2_SCHEMA: schemaV2,
      });
      const {result} = renderHook(() => useSharedSessionsEnabled());
      await waitFor(() =>
        expect(result.current).toBe(sharedSessions && sessionOps && schemaV2),
      );
    },
  );

  it('re-renders when the kill switch flips', async () => {
    await setFlags({
      SHARED_SESSIONS: true,
      SESSION_OPS: true,
      SESSIONS_V2_SCHEMA: true,
    });
    const {result} = renderHook(() => useSharedSessionsEnabled());
    await waitFor(() => expect(result.current).toBe(true));

    await setFlags({
      SHARED_SESSIONS: false,
      SESSION_OPS: true,
      SESSIONS_V2_SCHEMA: true,
    });
    await waitFor(() => expect(result.current).toBe(false));
  });
});
