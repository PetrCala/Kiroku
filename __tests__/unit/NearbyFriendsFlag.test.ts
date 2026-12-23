/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds the global config directly, the way app open and the config channel deliver it */

/**
 * `NEARBY_FRIENDS` ships off in every build, and counts only while shared
 * sessions are on too: all a match can lead to is a shared session. Runs
 * against real Onyx, like the other flag tests.
 */
import {act, renderHook, waitFor} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import useNearbyFriendsEnabled from '@hooks/useNearbyFriendsEnabled';
import * as FeatureFlags from '@libs/FeatureFlags';
import isNearbyFriendsEnabled from '@libs/Nearby/isNearbyFriendsEnabled';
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

type Flags = {
  NEARBY_FRIENDS: boolean;
  SHARED_SESSIONS: boolean;
  SESSION_OPS: boolean;
  SESSIONS_V2_SCHEMA: boolean;
};

const ALL_ON: Flags = {
  NEARBY_FRIENDS: true,
  SHARED_SESSIONS: true,
  SESSION_OPS: true,
  SESSIONS_V2_SCHEMA: true,
};

const CASES: Array<[string, Flags, boolean]> = [
  ['every flag', ALL_ON, true],
  ['all but NEARBY_FRIENDS', {...ALL_ON, NEARBY_FRIENDS: false}, false],
  ['all but SHARED_SESSIONS', {...ALL_ON, SHARED_SESSIONS: false}, false],
  ['all but SESSION_OPS', {...ALL_ON, SESSION_OPS: false}, false],
  ['all but SESSIONS_V2_SCHEMA', {...ALL_ON, SESSIONS_V2_SCHEMA: false}, false],
];

/** One that puts every account in the group with the flag on. */
const EXPERIMENT: Experiment = {
  id: 'nearby_1',
  status: 'running',
  treatment: 100,
  min_version: '1.0.0',
  started_at: 1,
  planned_end_at: 2,
  steps: [{at: 1, treatment: 100}],
};

async function setFlags(
  flags: Partial<Flags> & {EXPERIMENTS?: boolean},
  experiments?: Config['experiments'],
): Promise<void> {
  const config: Config = {
    app_settings: {},
    maintenance: {maintenance_mode: false},
    feature_flags: flags,
    ...(experiments && {experiments}),
  };
  await act(async () => {
    await Onyx.set(ONYXKEYS.CONFIG, config);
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
    FeatureFlags.setAccountID(null);
  });
});

it('is off by default, on internal test installs too', () => {
  expect(CONST.FEATURES.NEARBY_FRIENDS).toBe(false);
  expect(Object.keys(CONST.INTERNAL_BUILD_FEATURES)).not.toContain(
    'NEARBY_FRIENDS',
  );
  act(() => {
    FeatureFlags.setIsInternalBuild(true);
  });
  expect(FeatureFlags.isEnabled('NEARBY_FRIENDS')).toBe(false);
  expect(isNearbyFriendsEnabled()).toBe(false);
});

it.each(CASES)('with %s on: %#', async (_name, flags, expected) => {
  await setFlags(flags);
  expect(isNearbyFriendsEnabled()).toBe(expected);
  const {result} = renderHook(() => useNearbyFriendsEnabled());
  await waitFor(() => expect(result.current).toBe(expected));
});

it('re-renders when the kill switch flips', async () => {
  await setFlags(ALL_ON);
  const {result} = renderHook(() => useNearbyFriendsEnabled());
  await waitFor(() => expect(result.current).toBe(true));
  await setFlags({...ALL_ON, NEARBY_FRIENDS: false});
  await waitFor(() => expect(result.current).toBe(false));
});

it('is never decided by an experiment, in a component or outside one', async () => {
  act(() => FeatureFlags.setAccountID('account'));
  const {result} = renderHook(() => useNearbyFriendsEnabled());
  const {NEARBY_FRIENDS, ...others} = ALL_ON;
  await setFlags({...others, EXPERIMENTS: true}, {NEARBY_FRIENDS: EXPERIMENT});
  expect(result.current).toBe(false);
  expect(isNearbyFriendsEnabled()).toBe(false);

  // Nor does it get in the way of the switch.
  await setFlags(
    {...others, NEARBY_FRIENDS, EXPERIMENTS: true},
    {NEARBY_FRIENDS: {...EXPERIMENT, treatment: 0}},
  );
  await waitFor(() => expect(result.current).toBe(true));
  expect(isNearbyFriendsEnabled()).toBe(true);
});
