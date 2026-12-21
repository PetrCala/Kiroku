/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The friend list keeps one order per visit.
 *
 * The display-priority order is taken when the screen is focused and the
 * first rows can be shown, then holds while it stays focused: fresh statuses
 * landing under the reader update rows in place, a new friend is appended, a
 * removed one drops out, and search results keep the same order. The next
 * focus sorts again.
 *
 * Priority is stubbed to a plain number per friend (`user_status.rank`) so the
 * cases read as "who is on top", independent of the real session scoring.
 */
import {render} from '@testing-library/react-native';
import React from 'react';
import UserListComponent from '@components/Social/UserListComponent';
import type {ProfileList, UserStatusList} from '@src/types/onyx';
import type {UserArray} from '@src/types/onyx/OnyxCommon';

let mockIsFocused = true;
jest.mock('@react-navigation/native', () => ({
  __esModule: true,
  useIsFocused: () => mockIsFocused,
}));

jest.mock('@libs/algorithms/DisplayPriority', () => ({
  __esModule: true,
  calculateAllUsersPriority: (
    userIDs: string[],
    statuses: Record<string, {rank?: number} | undefined>,
  ) =>
    Object.fromEntries(
      userIDs.map(userID => [userID, statuses[userID]?.rank ?? -1]),
    ),
  orderUsersByPriority: (userIDs: string[], priority: Record<string, number>) =>
    [...userIDs].sort((a, b) => priority[b] - priority[a]),
}));

jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn()},
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@components/Pressable', () => ({
  __esModule: true,
  PressableWithFeedback: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/Social/FriendOfflineFeedback', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));

type OverviewProps = {
  userID: string;
  profileData: {display_name?: string};
  userStatusData: {rank?: number};
};
const mockRendered: {
  rows: UserArray | null;
  skeletons: number;
  overviews: Record<string, OverviewProps>;
} = {rows: null, skeletons: 0, overviews: {}};

jest.mock('@components/Social/UserOverviewSkeleton', () => ({
  __esModule: true,
  default: () => {
    mockRendered.skeletons += 1;
    return null;
  },
}));

jest.mock('@components/Social/UserOverview', () => ({
  __esModule: true,
  default: (props: OverviewProps) => {
    mockRendered.overviews[props.userID] = props;
    return null;
  },
}));
jest.mock('@components/FlatList', () => ({
  __esModule: true,
  default: (props: {
    data: string[];
    renderItem: (info: {item: string; index: number}) => React.ReactNode;
  }) => {
    mockRendered.rows = props.data;
    return props.data.map((item, index) => props.renderItem({item, index}));
  },
}));

type ListInputs = {
  users: UserArray;
  ranks: Record<string, number>;
  names?: Record<string, string>;
  isLoading?: boolean;
  userSubset?: UserArray;
  /** Leave the profiles out, as before a first read lands. */
  noProfiles?: boolean;
};

function listElement({
  users,
  ranks,
  names = {},
  isLoading = false,
  userSubset,
  noProfiles = false,
}: ListInputs): React.JSX.Element {
  const profileList: ProfileList = {};
  const userStatusList: Record<string, {rank: number}> = {};
  for (const userID of users) {
    if (!noProfiles) {
      profileList[userID] = {
        display_name: names[userID] ?? userID,
        photo_url: '',
      };
    }
    if (ranks[userID] !== undefined) {
      userStatusList[userID] = {rank: ranks[userID]};
    }
  }
  return (
    <UserListComponent
      fullUserArray={users}
      initialLoadSize={20}
      profileList={profileList}
      userStatusList={userStatusList as unknown as UserStatusList}
      userSubset={userSubset}
      orderUsers
      isLoading={isLoading}
    />
  );
}

const USERS = ['f1', 'f2', 'f3'];
const RANKS = {f1: 1, f2: 2, f3: 3};

beforeEach(() => {
  mockIsFocused = true;
  mockRendered.rows = null;
  mockRendered.skeletons = 0;
  mockRendered.overviews = {};
});

describe('UserListComponent visit order', () => {
  it('keeps the order while fresh statuses and names land', () => {
    const list = render(listElement({users: USERS, ranks: RANKS}));
    expect(mockRendered.rows).toEqual(['f3', 'f2', 'f1']);

    // A background refresh puts f1 on top and renames them.
    list.rerender(
      listElement({
        users: USERS,
        ranks: {...RANKS, f1: 9},
        names: {f1: 'Alice'},
      }),
    );

    expect(mockRendered.rows).toEqual(['f3', 'f2', 'f1']);
    expect(mockRendered.overviews.f1.profileData.display_name).toBe('Alice');
    expect(mockRendered.overviews.f1.userStatusData.rank).toBe(9);
  });

  it('appends a new friend and drops a removed one', () => {
    const list = render(listElement({users: USERS, ranks: RANKS}));

    list.rerender(
      listElement({users: [...USERS, 'f4'], ranks: {...RANKS, f4: 99}}),
    );
    expect(mockRendered.rows).toEqual(['f3', 'f2', 'f1', 'f4']);

    list.rerender(
      listElement({users: ['f1', 'f3', 'f4'], ranks: {...RANKS, f4: 99}}),
    );
    expect(mockRendered.rows).toEqual(['f3', 'f1', 'f4']);
  });

  it('keeps the order while blurred and sorts again on the next focus', () => {
    const list = render(listElement({users: USERS, ranks: RANKS}));
    const fresh = {users: USERS, ranks: {...RANKS, f1: 9}};

    // A screen slides over the list: no reshuffle underneath it.
    mockIsFocused = false;
    list.rerender(listElement(fresh));
    expect(mockRendered.rows).toEqual(['f3', 'f2', 'f1']);

    mockIsFocused = true;
    list.rerender(listElement(fresh));
    expect(mockRendered.rows).toEqual(['f1', 'f3', 'f2']);
  });

  it('shows search results in the frozen order', () => {
    const list = render(listElement({users: USERS, ranks: RANKS}));

    list.rerender(
      listElement({
        users: USERS,
        ranks: {...RANKS, f1: 9},
        userSubset: ['f1', 'f3'],
      }),
    );

    expect(mockRendered.rows).toEqual(['f3', 'f1']);
  });

  it('takes the order when the first read lands, not over skeletons', () => {
    // Nothing saved: skeletons while the first read runs.
    const list = render(
      listElement({users: USERS, ranks: {}, noProfiles: true, isLoading: true}),
    );
    expect(mockRendered.skeletons).toBeGreaterThan(0);
    expect(mockRendered.rows).toBeNull();

    // The read lands: this is the order the visit keeps.
    list.rerender(listElement({users: USERS, ranks: RANKS}));
    expect(mockRendered.rows).toEqual(['f3', 'f2', 'f1']);

    list.rerender(listElement({users: USERS, ranks: {...RANKS, f1: 9}}));
    expect(mockRendered.rows).toEqual(['f3', 'f2', 'f1']);
  });

  it('does not freeze rows painted before any status is known', () => {
    // Profiles another screen saved, or a read that outlasted the skeleton
    // wait: rows show, but there is nothing to order them by yet.
    const list = render(listElement({users: USERS, ranks: {}}));
    expect(mockRendered.rows).toEqual(['f1', 'f2', 'f3']);

    // The statuses land: sorted once, then kept.
    list.rerender(listElement({users: USERS, ranks: RANKS}));
    expect(mockRendered.rows).toEqual(['f3', 'f2', 'f1']);

    list.rerender(listElement({users: USERS, ranks: {...RANKS, f1: 9}}));
    expect(mockRendered.rows).toEqual(['f3', 'f2', 'f1']);
  });
});
