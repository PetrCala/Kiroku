/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable @typescript-eslint/no-require-imports, global-require -- jest mock factories require their deps lazily */

/**
 * The friend list reads its friends' profiles and statuses once per open.
 *
 * The screen derives its friend array at render time, so the array is new on
 * every render it isn't memoized for (and always under jest, which runs without
 * the React Compiler). React Navigation re-runs a focus effect whenever its
 * callback changes while focused, so a fetch keyed on that array fired again on
 * every re-render of the open list. These tests render the real screen and the
 * real `useFriendsData` and count the batch reads through a whole first open.
 */
import {act, render} from '@testing-library/react-native';
import React from 'react';
import {useOnyx} from 'react-native-onyx';
import FriendListScreen from '@screens/Social/FriendListScreen';
import * as Profile from '@userActions/Profile';
import ONYXKEYS from '@src/ONYXKEYS';
import type {UserData, UserDataList} from '@src/types/onyx';

jest.mock('react-native-onyx', () => ({
  __esModule: true,
  default: {
    connect: jest.fn(),
    connectWithoutView: jest.fn(),
    disconnect: jest.fn(),
  },
  useOnyx: jest.fn(),
}));

// Runs the focus callback as React Navigation does while the screen stays
// focused: again whenever the callback changes.
jest.mock('@react-navigation/native', () => {
  const {useEffect} = require('react') as {
    useEffect: (effect: () => void | (() => void), deps: unknown[]) => void;
  };
  return {
    __esModule: true,
    useFocusEffect: (callback: () => void | (() => void)) =>
      useEffect(callback, [callback]),
  };
});

jest.mock('@userActions/Profile', () => ({
  __esModule: true,
  fetchUsersData: jest.fn(),
}));

let mockUserData: Partial<UserData>;
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => mockUserData,
}));
// It reads live friends' preferences through the API layer.
jest.mock('@hooks/useLiveFriendPreferences', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: false}),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => ({flex1: {flex: 1}, noResultsText: {}}),
}));
jest.mock('@components/SharedSession/JoinSessionEntry', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Social/FriendRequestsRow', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Groups/FriendsTabGroups', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Groups/FirstGroupEntry', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Button', () => ({
  __esModule: true,
  default: () => null,
}));
let mockSharedSessionsEnabled = false;
jest.mock('@hooks/useSharedSessionsEnabled', () => ({
  __esModule: true,
  default: () => mockSharedSessionsEnabled,
}));
// Search opens from two friends up here, so the small lists below have it.
jest.mock('@src/CONST', () => {
  const actual = jest.requireActual<{default: Record<string, unknown>}>(
    '@src/CONST',
  );
  return {
    __esModule: true,
    default: {...actual.default, FRIEND_LIST_SEARCH_MIN_FRIENDS: 2},
  };
});
jest.mock('@components/Social/NoFriendInfo', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Text', () => ({
  __esModule: true,
  default: () => null,
}));

// The search box, reduced to the handler the screen hands it.
const mockSearch: {onSearch: ((text: string) => void) | null} = {
  onSearch: null,
};
jest.mock('@components/Social/SearchWindow', () => ({
  __esModule: true,
  default: (props: {onSearch: (text: string) => void}) => {
    mockSearch.onSearch = props.onSearch;
    return null;
  },
}));

const mockUserListProps: {current: Record<string, unknown> | null} = {
  current: null,
};
// Captures the props and renders the search field the screen hands over, as
// the real list does in place of its "Friends" heading.
jest.mock('@components/Social/UserListComponent', () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) => {
    mockUserListProps.current = props;
    return (props.searchComponent as React.ReactElement | undefined) ?? null;
  },
}));

/** Taps the magnifier on the "Friends" heading. */
function openSearch() {
  act(() => (mockUserListProps.current?.onSearchPress as () => void)());
}

const mockedUseOnyx = jest.mocked(useOnyx);
const mockedFetchUsersData = jest.mocked(Profile.fetchUsersData);

type FetchResult = Awaited<ReturnType<typeof Profile.fetchUsersData>>;
let resolveFetch: (value: FetchResult) => void;
let userDataList: UserDataList | undefined;

const SAVED_LIST = {
  f1: {
    profile: {display_name: 'Alice', photo_url: ''},
    user_status: {last_online: 1},
  },
  f2: {
    profile: {display_name: 'Bob', photo_url: ''},
    user_status: {last_online: 1},
  },
} as unknown as UserDataList;

beforeEach(() => {
  jest.clearAllMocks();
  mockSearch.onSearch = null;
  mockSharedSessionsEnabled = false;
  mockUserListProps.current = null;
  mockUserData = {friends: {f1: true, f2: true}, blocked: {}};
  userDataList = SAVED_LIST;
  mockedUseOnyx.mockImplementation(((key: string) => {
    if (key === ONYXKEYS.IS_LOADING_APP) {
      return [false, {status: 'loaded'}];
    }
    return [userDataList, {status: 'loaded'}];
  }) as unknown as typeof useOnyx);
  mockedFetchUsersData.mockImplementation(
    () =>
      new Promise<FetchResult>(resolve => {
        resolveFetch = resolve;
      }),
  );
});

describe('FriendListScreen batch reads', () => {
  it('reads the friends once across the first open', async () => {
    const screen = render(<FriendListScreen />);
    expect(mockedFetchUsersData).toHaveBeenCalledTimes(1);
    expect(mockedFetchUsersData).toHaveBeenCalledWith(['f1', 'f2']);
    // The saved list paints at once while the read runs.
    expect(mockUserListProps.current?.isLoading).toBe(false);

    // The response lands in Onyx and the first-open gate releases.
    userDataList = {...SAVED_LIST};
    await act(async () => {
      resolveFetch({profiles: {}, statuses: {}});
    });
    screen.rerender(<FriendListScreen />);

    expect(mockUserListProps.current?.isLoading).toBe(false);
    expect(mockedFetchUsersData).toHaveBeenCalledTimes(1);
  });

  it('reads nothing while the user types in the search box', async () => {
    render(<FriendListScreen />);
    await act(async () => {
      resolveFetch({profiles: {}, statuses: {}});
    });
    expect(mockedFetchUsersData).toHaveBeenCalledTimes(1);

    openSearch();
    act(() => mockSearch.onSearch?.('A'));
    act(() => mockSearch.onSearch?.('Al'));
    act(() => mockSearch.onSearch?.('Ali'));

    expect(mockUserListProps.current?.userSubset).toEqual(['f1']);
    expect(mockedFetchUsersData).toHaveBeenCalledTimes(1);
  });

  it('reads again when a friend is added', async () => {
    const screen = render(<FriendListScreen />);
    await act(async () => {
      resolveFetch({profiles: {}, statuses: {}});
    });

    mockUserData = {friends: {f1: true, f2: true, f3: true}, blocked: {}};
    screen.rerender(<FriendListScreen />);

    expect(mockedFetchUsersData).toHaveBeenCalledTimes(2);
    expect(mockedFetchUsersData).toHaveBeenLastCalledWith(['f1', 'f2', 'f3']);
  });
});

describe('FriendListScreen search', () => {
  it('shows the live list when the search is empty', () => {
    const screen = render(<FriendListScreen />);
    openSearch();

    // The search box runs an empty search on mount. Its result must not pin
    // the list to the friends known at that moment.
    act(() => mockSearch.onSearch?.(''));
    expect(mockUserListProps.current?.userSubset).toEqual(['f1', 'f2']);

    mockUserData = {friends: {f1: true, f2: true, f3: true}, blocked: {}};
    screen.rerender(<FriendListScreen />);
    expect(mockUserListProps.current?.userSubset).toEqual(['f1', 'f2', 'f3']);

    act(() => mockSearch.onSearch?.('Bo'));
    expect(mockUserListProps.current?.userSubset).toEqual(['f2']);
    act(() => mockSearch.onSearch?.(''));
    expect(mockUserListProps.current?.userSubset).toEqual(['f1', 'f2', 'f3']);
  });
});

describe('FriendListScreen search threshold', () => {
  it('offers no search to a list under the threshold', () => {
    mockUserData = {friends: {f1: true}, blocked: {}};
    render(<FriendListScreen />);

    expect(mockUserListProps.current?.onSearchPress).toBeUndefined();
    expect(mockUserListProps.current?.searchComponent).toBeUndefined();
  });

  it('opens the field from the heading', () => {
    render(<FriendListScreen />);
    expect(mockUserListProps.current?.searchComponent).toBeUndefined();

    openSearch();
    expect(mockUserListProps.current?.searchComponent).toBeDefined();
    act(() => mockSearch.onSearch?.('Bo'));
    expect(mockUserListProps.current?.userSubset).toEqual(['f2']);
  });

  it('drops the field and its filter when the list shrinks under the threshold', () => {
    const screen = render(<FriendListScreen />);
    openSearch();
    act(() => mockSearch.onSearch?.('Bo'));
    expect(mockUserListProps.current?.userSubset).toEqual(['f2']);

    mockUserData = {friends: {f1: true}, blocked: {}};
    screen.rerender(<FriendListScreen />);

    expect(mockUserListProps.current?.searchComponent).toBeUndefined();
    expect(mockUserListProps.current?.userSubset).toEqual(['f1']);
  });
});

describe('FriendListScreen invites', () => {
  const invite = {
    session_id: 's1',
    invited_by: 'f1',
    invited_at: 1,
    name: 'Pivo u Kuby',
  };

  it('hands the list no invite while shared sessions are off', () => {
    mockUserData = {
      friends: {f1: true, f2: true},
      blocked: {},
      session_invites: {s1: invite},
    };
    render(<FriendListScreen />);

    expect(mockUserListProps.current?.invitesByInviter).toBeUndefined();
  });

  it('hands the list the invite by its sender once they are on', () => {
    mockSharedSessionsEnabled = true;
    mockUserData = {
      friends: {f1: true, f2: true},
      blocked: {},
      session_invites: {s1: invite},
    };
    render(<FriendListScreen />);

    expect(mockUserListProps.current?.invitesByInviter).toMatchObject({
      f1: {sessionId: 's1', name: 'Pivo u Kuby'},
    });
  });
});
