/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds the global config directly, the way app open and the config channel deliver it */

/**
 * `GROUPS` ships off in every build. Sessions with a group also need shared
 * sessions, and so all their flags. Off, the app asks for no groups. Runs
 * against real Onyx, like the other flag tests.
 */
import {act, render, renderHook, waitFor} from '@testing-library/react-native';
import React from 'react';
import Onyx from 'react-native-onyx';
import GroupListSync from '@components/GroupListSync';
import useGroupList from '@hooks/useGroupList';
import useGroupsEnabled from '@hooks/useGroupsEnabled';
import useGroupSessionsEnabled from '@hooks/useGroupSessionsEnabled';
import * as FeatureFlags from '@libs/FeatureFlags';
import {isGroupsEnabled, isGroupSessionsEnabled} from '@libs/GroupUtils';
import {refreshGroupList} from '@userActions/Group';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import {buildGroupListItem, GROUP_ID} from '../utils/groupFixtures';

// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));
jest.mock('@userActions/Group', () => ({
  __esModule: true,
  refreshGroupList: jest.fn(),
}));
jest.mock('@hooks/useAppFocusEvent', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({preferredLocale: 'en'}),
}));
jest.mock('@libs/NetworkConnection', () => ({
  __esModule: true,
  default: {onReconnect: jest.fn(() => () => {})},
}));

type Flags = Partial<
  Record<
    'GROUPS' | 'SHARED_SESSIONS' | 'SESSION_OPS' | 'SESSIONS_V2_SCHEMA',
    boolean
  >
>;

const SHARED_ON: Flags = {
  SHARED_SESSIONS: true,
  SESSION_OPS: true,
  SESSIONS_V2_SCHEMA: true,
};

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
  jest.clearAllMocks();
  await act(async () => {
    await Onyx.clear();
  });
});

afterEach(() => {
  act(() => {
    FeatureFlags.setIsInternalBuild(false);
  });
});

describe('the GROUPS flag', () => {
  it('is off by default, on internal test installs too', () => {
    expect(CONST.FEATURES.GROUPS).toBe(false);
    expect(Object.keys(CONST.INTERNAL_BUILD_FEATURES)).not.toContain('GROUPS');
    act(() => {
      FeatureFlags.setIsInternalBuild(true);
    });
    expect(isGroupsEnabled()).toBe(false);
  });

  it.each<[Flags, boolean, boolean]>([
    [{}, false, false],
    [SHARED_ON, false, false],
    [{GROUPS: true}, true, false],
    [{GROUPS: true, ...SHARED_ON}, true, true],
    [{GROUPS: true, ...SHARED_ON, SESSION_OPS: false}, true, false],
  ])(
    'with %j groups are on: %s, and so are their sessions: %s',
    async (flags, isOn, hasSessions) => {
      await setFlags(flags);
      const groups = renderHook(() => useGroupsEnabled());
      const sessions = renderHook(() => useGroupSessionsEnabled());
      await waitFor(() => {
        expect(groups.result.current).toBe(isOn);
        expect(sessions.result.current).toBe(hasSessions);
      });
      expect(isGroupsEnabled()).toBe(isOn);
      expect(isGroupSessionsEnabled()).toBe(hasSessions);
    },
  );

  it('asks for the list only once it is on', async () => {
    await setFlags({});
    render(<GroupListSync />);
    await act(async () => {});
    expect(refreshGroupList).not.toHaveBeenCalled();
    await setFlags({GROUPS: true});
    await waitFor(() => {
      expect(refreshGroupList).toHaveBeenCalled();
    });
  });

  it('hides a list that is on the device', async () => {
    await setFlags({});
    await act(async () => {
      await Onyx.set(ONYXKEYS.GROUP_LIST, {
        groups: {[GROUP_ID]: buildGroupListItem()},
        invites: {},
      });
    });
    const {result} = renderHook(() => useGroupList());
    await act(async () => {});
    expect(result.current).toEqual({groups: [], invites: [], isLoaded: false});
    await setFlags({GROUPS: true});
    await waitFor(() => {
      expect(result.current.groups).toHaveLength(1);
      expect(result.current.isLoaded).toBe(true);
    });
  });
});
