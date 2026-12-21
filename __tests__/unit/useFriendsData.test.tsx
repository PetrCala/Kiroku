/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable @typescript-eslint/no-require-imports, global-require -- jest mock factories require their deps lazily */

/**
 * Coverage for useFriendsData's cold-load gate and its batch reads.
 *
 * A saved list (any friend's status in `USER_DATA_LIST`) paints at once, on
 * the first open of an app run too, and the read refreshes it in the
 * background; the list component keeps the order still meanwhile. Offline,
 * saved profiles alone paint too. Only with nothing saved does the gate hold
 * skeletons, until the first read settles or a bounded wait runs out, and once
 * the list has painted the gate never closes again. Each open reads once,
 * whatever the caller's array identity does.
 */
import {act, renderHook} from '@testing-library/react-native';
import {useOnyx} from 'react-native-onyx';
import useFriendsData from '@hooks/useFriendsData';
import useNetwork from '@hooks/useNetwork';
import * as Profile from '@userActions/Profile';
import CONST from '@src/CONST';
import type {UserDataList} from '@src/types/onyx';

jest.mock('react-native-onyx', () => ({
  __esModule: true,
  useOnyx: jest.fn(),
  default: {},
}));

// React Navigation's focus contract, reduced to what the hook relies on: the
// callback runs while the screen is focused, its cleanup runs on blur, and a
// NEW callback runs again while focused. That last rule is what turned every
// re-render of the open list into another batch read.
const mockNavigationFocus = {
  isFocused: true,
  listeners: new Set<() => void>(),
};

jest.mock('@react-navigation/native', () => {
  const {useEffect, useState} = require('react') as {
    useEffect: (effect: () => void | (() => void), deps: unknown[]) => void;
    useState: <T>(initial: T) => [T, (value: T) => void];
  };
  function useFocusEffect(callback: () => void | (() => void)): void {
    const [isFocused, setIsFocused] = useState(mockNavigationFocus.isFocused);
    useEffect(() => {
      const listener = () => setIsFocused(mockNavigationFocus.isFocused);
      mockNavigationFocus.listeners.add(listener);
      return () => {
        mockNavigationFocus.listeners.delete(listener);
      };
    }, []);
    useEffect(
      () => (isFocused ? callback() : undefined),
      [callback, isFocused],
    );
  }
  return {__esModule: true, useFocusEffect};
});

function setFocused(isFocused: boolean): void {
  act(() => {
    mockNavigationFocus.isFocused = isFocused;
    mockNavigationFocus.listeners.forEach(listener => listener());
  });
}

jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('@userActions/Profile', () => ({
  __esModule: true,
  fetchUsersData: jest.fn(),
}));

const mockedUseOnyx = jest.mocked(useOnyx);
const mockedUseNetwork = jest.mocked(useNetwork);
const mockedFetchUsersData = jest.mocked(Profile.fetchUsersData);

const FRIENDS = ['f1', 'f2'];
const NO_FRIENDS: string[] = [];

/** A persisted-looking cache entry for f1 (profile + status). */
const CACHED_LIST: UserDataList = {
  f1: {
    profile: {display_name: 'Friend One', photo_url: ''},
    user_status: {last_online: 1},
  },
} as unknown as UserDataList;

let mockIsOffline = false;
type FetchResult = Awaited<ReturnType<typeof Profile.fetchUsersData>>;
let resolveFetch: (value: FetchResult) => void;
let rejectFetch: (reason: unknown) => void;

function setOnyx(value: UserDataList | undefined): void {
  mockedUseOnyx.mockReturnValue([value, {status: 'loaded'}] as ReturnType<
    typeof useOnyx
  >);
}

beforeEach(() => {
  jest.clearAllMocks();
  mockNavigationFocus.isFocused = true;
  mockIsOffline = false;
  mockedUseNetwork.mockImplementation(() => ({isOffline: mockIsOffline}));
  mockedFetchUsersData.mockImplementation(
    () =>
      new Promise<FetchResult>((resolve, reject) => {
        resolveFetch = resolve;
        rejectFetch = reject;
      }),
  );
  setOnyx(CACHED_LIST);
});

describe('useFriendsData cold-load gate', () => {
  it('paints a saved list at once on the first open and refreshes it in the background', async () => {
    const {result} = renderHook(() => useFriendsData(FRIENDS));

    // No skeletons over a saved list, however old: the list component keeps
    // the order still while the refresh lands, so nothing reshuffles.
    expect(result.current.isLoading).toBe(false);
    expect(result.current.profileList.f1).toBeDefined();
    expect(result.current.userStatusList.f1).toBeDefined();
    expect(mockedFetchUsersData).toHaveBeenCalledWith(FRIENDS);

    await act(async () => {
      resolveFetch({profiles: {}, statuses: {}});
    });

    expect(result.current.isLoading).toBe(false);
    expect(mockedFetchUsersData).toHaveBeenCalledTimes(1);
  });

  it('paints a saved list on later mounts too, with one background read each', async () => {
    const first = renderHook(() => useFriendsData(FRIENDS));
    await act(async () => {
      resolveFetch({profiles: {}, statuses: {}});
    });
    first.unmount();

    const second = renderHook(() => useFriendsData(FRIENDS));

    expect(second.result.current.isLoading).toBe(false);
    expect(mockedFetchUsersData).toHaveBeenCalledTimes(2);
  });

  it('gates the first-ever load with nothing saved until the read lands', async () => {
    setOnyx(undefined);
    const {result} = renderHook(() => useFriendsData(FRIENDS));

    expect(result.current.isLoading).toBe(true);
    expect(result.current.profileList).toEqual({});

    await act(async () => {
      resolveFetch({profiles: {}, statuses: {}});
    });

    expect(result.current.isLoading).toBe(false);
  });

  it('waits for the read when other screens saved only profiles', async () => {
    // Home reads friends' names and avatars without statuses. That is not a
    // saved friend list: painting it would have nothing to order by.
    setOnyx({
      f1: {profile: {display_name: 'Friend One', photo_url: ''}},
    } as unknown as UserDataList);
    const {result} = renderHook(() => useFriendsData(FRIENDS));

    expect(result.current.isLoading).toBe(true);

    setOnyx(CACHED_LIST);
    await act(async () => {
      resolveFetch({profiles: {}, statuses: {}});
    });
    expect(result.current.isLoading).toBe(false);
  });

  it('paints a saved list while offline', () => {
    mockIsOffline = true;
    const {result} = renderHook(() => useFriendsData(FRIENDS));

    expect(result.current.isLoading).toBe(false);
    expect(result.current.profileList.f1).toBeDefined();
    expect(result.current.userStatusList.f1).toBeDefined();
  });

  it('paints saved profiles at once while offline, even without statuses', () => {
    // Home saved names and avatars; the read would be discarded offline, so
    // there is nothing to wait for.
    mockIsOffline = true;
    setOnyx({
      f1: {profile: {display_name: 'Friend One', photo_url: ''}},
    } as unknown as UserDataList);
    const {result} = renderHook(() => useFriendsData(FRIENDS));

    expect(result.current.isLoading).toBe(false);
    expect(result.current.profileList.f1).toBeDefined();
    expect(result.current.userStatusList).toEqual({});
  });

  it('keeps saved profiles painted offline on screen when the device comes online', () => {
    mockIsOffline = true;
    setOnyx({
      f1: {profile: {display_name: 'Friend One', photo_url: ''}},
    } as unknown as UserDataList);
    const {result, rerender} = renderHook(() => useFriendsData(FRIENDS));
    expect(result.current.isLoading).toBe(false);

    // Back online with the read still pending: the rows must not blank back
    // to skeletons.
    mockIsOffline = false;
    rerender({});
    expect(result.current.isLoading).toBe(false);
    expect(result.current.profileList.f1).toBeDefined();
  });

  it('holds skeletons offline with nothing saved until the read settles', async () => {
    mockIsOffline = true;
    setOnyx(undefined);
    const {result} = renderHook(() => useFriendsData(FRIENDS));

    expect(result.current.isLoading).toBe(true);

    // Offline reads are discarded and settle; the gate then opens on nothing.
    await act(async () => {
      resolveFetch({profiles: {}, statuses: {}});
    });
    expect(result.current.isLoading).toBe(false);
  });

  it('releases the gate after the bounded wait when nothing is saved and the read is slow', () => {
    setOnyx(undefined);
    // The repo's setupAfterEnv runs on real timers; this test drives the
    // bounded-wait timer, so fake them locally and restore before cleanup.
    jest.useFakeTimers();
    try {
      const {result, unmount} = renderHook(() => useFriendsData(FRIENDS));
      expect(result.current.isLoading).toBe(true);

      act(() => {
        jest.advanceTimersByTime(CONST.TIMING.FRIENDS_COLD_SYNC_TIMEOUT - 1);
      });
      expect(result.current.isLoading).toBe(true);

      act(() => {
        jest.advanceTimersByTime(1);
      });
      expect(result.current.isLoading).toBe(false);
      unmount();
    } finally {
      jest.useRealTimers();
    }
  });

  it('releases the gate on a failed read with nothing saved', async () => {
    setOnyx(undefined);
    const {result} = renderHook(() => useFriendsData(FRIENDS));
    expect(result.current.isLoading).toBe(true);

    await act(async () => {
      rejectFetch(new Error('boom'));
    });

    // Degrade to an empty list rather than skeletons forever. Data self-heals
    // via the on-focus and reconnect refreshes.
    expect(result.current.isLoading).toBe(false);
  });

  it('keeps a saved list on screen when the read fails', async () => {
    const {result} = renderHook(() => useFriendsData(FRIENDS));

    await act(async () => {
      rejectFetch(new Error('boom'));
    });

    expect(result.current.isLoading).toBe(false);
    expect(result.current.profileList.f1).toBeDefined();
  });

  it('never gates or fetches for an empty friend set', () => {
    const {result} = renderHook(() => useFriendsData(NO_FRIENDS));

    expect(result.current.isLoading).toBe(false);
    expect(mockedFetchUsersData).not.toHaveBeenCalled();
  });
});

describe('useFriendsData batch reads', () => {
  it('fires one read across the first open even when every render passes a new array', async () => {
    // A caller that derives the friend set at render time (as the friend list
    // does) hands the hook a new array on every render. Nothing is saved, so
    // the gate holds until the read lands.
    setOnyx(undefined);
    const {result, rerender} = renderHook(() => useFriendsData([...FRIENDS]));
    expect(result.current.isLoading).toBe(true);
    expect(mockedFetchUsersData).toHaveBeenCalledTimes(1);

    // The response lands in Onyx and the gate releases: two more renders.
    setOnyx({...CACHED_LIST});
    await act(async () => {
      resolveFetch({profiles: {}, statuses: {}});
    });
    rerender({});

    expect(result.current.isLoading).toBe(false);
    expect(mockedFetchUsersData).toHaveBeenCalledTimes(1);
  });

  it('refetches when a friend is added or removed, not when the order changes', () => {
    const {rerender} = renderHook(
      ({ids}: {ids: string[]}) => useFriendsData(ids),
      {initialProps: {ids: FRIENDS}},
    );
    expect(mockedFetchUsersData).toHaveBeenCalledTimes(1);

    rerender({ids: ['f2', 'f1']});
    expect(mockedFetchUsersData).toHaveBeenCalledTimes(1);

    rerender({ids: ['f1', 'f2', 'f3']});
    expect(mockedFetchUsersData).toHaveBeenCalledTimes(2);
    expect(mockedFetchUsersData).toHaveBeenLastCalledWith(['f1', 'f2', 'f3']);

    rerender({ids: ['f1', 'f3']});
    expect(mockedFetchUsersData).toHaveBeenCalledTimes(3);
    expect(mockedFetchUsersData).toHaveBeenLastCalledWith(['f1', 'f3']);
  });

  it('fires one background read on refocus and none while blurred', async () => {
    const {result, rerender} = renderHook(() => useFriendsData([...FRIENDS]));
    await act(async () => {
      resolveFetch({profiles: {}, statuses: {}});
    });
    expect(mockedFetchUsersData).toHaveBeenCalledTimes(1);

    setFocused(false);
    rerender({});
    expect(mockedFetchUsersData).toHaveBeenCalledTimes(1);

    setFocused(true);
    expect(mockedFetchUsersData).toHaveBeenCalledTimes(2);
    // A revisit refreshes behind the list it already shows.
    expect(result.current.isLoading).toBe(false);

    rerender({});
    expect(mockedFetchUsersData).toHaveBeenCalledTimes(2);
  });
});
