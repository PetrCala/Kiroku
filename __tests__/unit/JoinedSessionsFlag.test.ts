/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds the global config directly, the way app open and the config channel deliver it */

/**
 * `JOINED_SESSIONS` is on for every install, and counts only while
 * `SESSION_OPS` is on too: a round is an op. Runs against real Onyx, like the
 * other flag tests.
 */
import {act, renderHook, waitFor} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import useJoinedSessionsEnabled from '@hooks/useJoinedSessionsEnabled';
import * as FeatureFlags from '@libs/FeatureFlags';
import {isJoinedSessionsEnabled} from '@libs/JoinedSessionUtils';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Config} from '@src/types/onyx';

// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

type Flags = {
  JOINED_SESSIONS: boolean;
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

describe('the JOINED_SESSIONS defaults', () => {
  it.each([
    ['store', false],
    ['internal test', true],
  ])('is on for %s installs, without shared sessions', (_name, isInternal) => {
    act(() => {
      FeatureFlags.setIsInternalBuild(isInternal);
    });
    expect(isJoinedSessionsEnabled()).toBe(true);
    expect(FeatureFlags.isEnabled('SHARED_SESSIONS')).toBe(false);
  });

  it.each([
    ['store', false],
    ['internal test', true],
  ])(
    'can be switched off remotely on %s installs',
    async (_name, isInternal) => {
      act(() => {
        FeatureFlags.setIsInternalBuild(isInternal);
      });
      await setFlags({
        JOINED_SESSIONS: false,
        SESSION_OPS: true,
      });
      expect(isJoinedSessionsEnabled()).toBe(false);
    },
  );
});

describe('isJoinedSessionsEnabled', () => {
  it.each(COMBINATIONS)(
    'JOINED_SESSIONS %s, SESSION_OPS %s',
    async (joinedSessions, sessionOps) => {
      await setFlags({
        JOINED_SESSIONS: joinedSessions,
        SESSION_OPS: sessionOps,
      });
      expect(isJoinedSessionsEnabled()).toBe(joinedSessions && sessionOps);
    },
  );

  it('follows the remote kill switch', async () => {
    await setFlags({
      JOINED_SESSIONS: true,
      SESSION_OPS: true,
    });
    expect(isJoinedSessionsEnabled()).toBe(true);

    await setFlags({
      JOINED_SESSIONS: false,
      SESSION_OPS: true,
    });
    expect(isJoinedSessionsEnabled()).toBe(false);
  });
});

describe('useJoinedSessionsEnabled', () => {
  it.each(COMBINATIONS)(
    'JOINED_SESSIONS %s, SESSION_OPS %s',
    async (joinedSessions, sessionOps) => {
      await setFlags({
        JOINED_SESSIONS: joinedSessions,
        SESSION_OPS: sessionOps,
      });
      const {result} = renderHook(() => useJoinedSessionsEnabled());
      await waitFor(() =>
        expect(result.current).toBe(joinedSessions && sessionOps),
      );
    },
  );

  it('re-renders when the kill switch flips', async () => {
    await setFlags({
      JOINED_SESSIONS: true,
      SESSION_OPS: true,
    });
    const {result} = renderHook(() => useJoinedSessionsEnabled());
    await waitFor(() => expect(result.current).toBe(true));

    await setFlags({
      JOINED_SESSIONS: false,
      SESSION_OPS: true,
    });
    await waitFor(() => expect(result.current).toBe(false));
  });
});
