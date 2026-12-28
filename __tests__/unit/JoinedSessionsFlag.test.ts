/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds the global config directly, the way app open and the config channel deliver it */

/**
 * `JOINED_SESSIONS` is off for store installs and on for internal test ones,
 * and counts only while `SESSION_OPS` and `SESSIONS_V2_SCHEMA` are on too: a
 * round is an op, and it names drinks by their id. Runs against real Onyx,
 * like the other flag tests.
 */
import {act, renderHook, waitFor} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import useJoinedSessionsEnabled from '@hooks/useJoinedSessionsEnabled';
import * as FeatureFlags from '@libs/FeatureFlags';
import {isJoinedSessionsEnabled} from '@libs/JoinedSessionUtils';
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
  JOINED_SESSIONS: boolean;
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

describe('the JOINED_SESSIONS defaults', () => {
  it('is off for store installs', () => {
    expect(CONST.FEATURES.JOINED_SESSIONS).toBe(false);
    expect(isJoinedSessionsEnabled()).toBe(false);
  });

  it('is on for internal test installs, without shared sessions', () => {
    act(() => {
      FeatureFlags.setIsInternalBuild(true);
    });
    expect(isJoinedSessionsEnabled()).toBe(true);
    // With both on, inviting asks which kind.
    expect(FeatureFlags.isEnabled('SHARED_SESSIONS')).toBe(false);
  });

  it('can be switched off remotely on internal test installs', async () => {
    act(() => {
      FeatureFlags.setIsInternalBuild(true);
    });
    await setFlags({
      JOINED_SESSIONS: false,
      SESSION_OPS: true,
      SESSIONS_V2_SCHEMA: true,
    });
    expect(isJoinedSessionsEnabled()).toBe(false);
  });
});

describe('isJoinedSessionsEnabled', () => {
  it.each(COMBINATIONS)(
    'JOINED_SESSIONS %s, SESSION_OPS %s, SESSIONS_V2_SCHEMA %s',
    async (joinedSessions, sessionOps, schemaV2) => {
      await setFlags({
        JOINED_SESSIONS: joinedSessions,
        SESSION_OPS: sessionOps,
        SESSIONS_V2_SCHEMA: schemaV2,
      });
      expect(isJoinedSessionsEnabled()).toBe(
        joinedSessions && sessionOps && schemaV2,
      );
    },
  );

  it('follows the remote kill switch', async () => {
    await setFlags({
      JOINED_SESSIONS: true,
      SESSION_OPS: true,
      SESSIONS_V2_SCHEMA: true,
    });
    expect(isJoinedSessionsEnabled()).toBe(true);

    await setFlags({
      JOINED_SESSIONS: false,
      SESSION_OPS: true,
      SESSIONS_V2_SCHEMA: true,
    });
    expect(isJoinedSessionsEnabled()).toBe(false);
  });
});

describe('useJoinedSessionsEnabled', () => {
  it.each(COMBINATIONS)(
    'JOINED_SESSIONS %s, SESSION_OPS %s, SESSIONS_V2_SCHEMA %s',
    async (joinedSessions, sessionOps, schemaV2) => {
      await setFlags({
        JOINED_SESSIONS: joinedSessions,
        SESSION_OPS: sessionOps,
        SESSIONS_V2_SCHEMA: schemaV2,
      });
      const {result} = renderHook(() => useJoinedSessionsEnabled());
      await waitFor(() =>
        expect(result.current).toBe(joinedSessions && sessionOps && schemaV2),
      );
    },
  );

  it('re-renders when the kill switch flips', async () => {
    await setFlags({
      JOINED_SESSIONS: true,
      SESSION_OPS: true,
      SESSIONS_V2_SCHEMA: true,
    });
    const {result} = renderHook(() => useJoinedSessionsEnabled());
    await waitFor(() => expect(result.current).toBe(true));

    await setFlags({
      JOINED_SESSIONS: false,
      SESSION_OPS: true,
      SESSIONS_V2_SCHEMA: true,
    });
    await waitFor(() => expect(result.current).toBe(false));
  });
});
