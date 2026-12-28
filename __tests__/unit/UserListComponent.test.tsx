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
jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);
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
  inviteSessionName?: string;
  onJoinPress?: () => void;
};
const mockRendered: {
  rows: UserArray | null;
  items: string[];
  headers: Array<{title: string; hasSearch: boolean}>;
  skeletons: number;
  overviews: Record<string, OverviewProps>;
} = {rows: null, items: [], headers: [], skeletons: 0, overviews: {}};

jest.mock('@components/Skeleton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Social/FriendRowSkeleton', () => ({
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
jest.mock('@components/Social/FriendListSectionHeader', () => ({
  __esModule: true,
  default: (props: {title: string; onSearchPress?: () => void}) => {
    mockRendered.headers.push({
      title: props.title,
      hasSearch: !!props.onSearchPress,
    });
    return null;
  },
}));
// The list's rows are typed items; the friends among them, in order, are what
// most cases look at.
type ListItem = {type: string; key: string; userID?: string};
jest.mock('@components/FlatList', () => ({
  __esModule: true,
  default: (props: {
    data: ListItem[];
    renderItem: (info: {item: ListItem; index: number}) => React.ReactNode;
    ListHeaderComponent: React.ReactNode;
  }) => {
    mockRendered.items = props.data.map(item => item.type);
    mockRendered.rows = props.data.flatMap(item =>
      item.userID ? [item.userID] : [],
    );
    return [
      props.ListHeaderComponent,
      ...props.data.map((item, index) => props.renderItem({item, index})),
    ];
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
  /** Friends in a live session. */
  live?: UserArray;
  /** Friends who sent a shared-session invite, with the session's name. */
  invites?: Record<string, string>;
  searchComponent?: React.JSX.Element;
  onSearchPress?: () => void;
};

function listElement({
  users,
  ranks,
  names = {},
  isLoading = false,
  userSubset,
  noProfiles = false,
  live = [],
  invites,
  searchComponent,
  onSearchPress,
}: ListInputs): React.JSX.Element {
  const profileList: ProfileList = {};
  const userStatusList: Record<string, Record<string, unknown>> = {};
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
    if (live.includes(userID)) {
      userStatusList[userID] = {
        ...userStatusList[userID],
        latest_session: {ongoing: true, start_time: Date.now() - 60_000},
      };
    }
  }
  const invitesByInviter = invites
    ? Object.fromEntries(
        Object.entries(invites).map(([userID, name]) => [
          userID,
          {
            sessionId: `session-${userID}`,
            session_id: `session-${userID}`,
            invited_by: userID,
            invited_at: 1,
            name,
          },
        ]),
      )
    : undefined;
  return (
    <UserListComponent
      fullUserArray={users}
      initialLoadSize={20}
      profileList={profileList}
      userStatusList={userStatusList as unknown as UserStatusList}
      userSubset={userSubset}
      orderUsers
      isLoading={isLoading}
      invitesByInviter={invitesByInviter}
      searchComponent={searchComponent}
      noResultsComponent={<React.Fragment key="none" />}
      onSearchPress={onSearchPress}
    />
  );
}

const USERS = ['f1', 'f2', 'f3'];
const RANKS = {f1: 1, f2: 2, f3: 3};

beforeEach(() => {
  mockIsFocused = true;
  mockRendered.rows = null;
  mockRendered.items = [];
  mockRendered.headers = [];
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
    expect(mockRendered.rows).toEqual([]);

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

describe('UserListComponent sections', () => {
  it('lists friends in a live session first, under their own heading', () => {
    render(listElement({users: USERS, ranks: RANKS, live: ['f1']}));

    expect(mockRendered.items).toEqual([
      'liveHeader',
      'user',
      'friendsHeader',
      'user',
      'user',
    ]);
    expect(mockRendered.rows).toEqual(['f1', 'f3', 'f2']);
    expect(mockRendered.headers.map(header => header.title)).toEqual([
      'friendListScreen.drinkingNow',
      'friendListScreen.friendsCount',
    ]);
  });

  it('has no live heading while nobody is in a session', () => {
    render(listElement({users: USERS, ranks: RANKS}));

    expect(mockRendered.items).toEqual([
      'friendsHeader',
      'user',
      'user',
      'user',
    ]);
  });

  it('has no "Friends" heading when everyone is in a session', () => {
    render(listElement({users: USERS, ranks: RANKS, live: USERS}));

    expect(mockRendered.items).toEqual(['liveHeader', 'user', 'user', 'user']);
  });

  it('moves a friend between sections as their session starts, keeping the order inside each', () => {
    const list = render(listElement({users: USERS, ranks: RANKS}));
    expect(mockRendered.rows).toEqual(['f3', 'f2', 'f1']);

    list.rerender(listElement({users: USERS, ranks: RANKS, live: ['f2']}));
    expect(mockRendered.rows).toEqual(['f2', 'f3', 'f1']);
  });

  it('leaves a friend without a profile out of the rows and the counts', () => {
    const profileless = render(
      listElement({users: USERS, ranks: RANKS, noProfiles: true}),
    );

    expect(mockRendered.rows).toEqual([]);
    expect(mockRendered.items).toEqual([]);
    profileless.unmount();
  });

  it('puts the magnifier on the "Friends" heading only when search is offered', () => {
    const list = render(listElement({users: USERS, ranks: RANKS}));
    expect(mockRendered.headers.at(-1)?.hasSearch).toBe(false);

    mockRendered.headers = [];
    list.rerender(
      listElement({users: USERS, ranks: RANKS, onSearchPress: () => undefined}),
    );
    expect(mockRendered.headers.at(-1)?.hasSearch).toBe(true);
  });

  it('shows the open search in place of the "Friends" heading and narrows that section only', () => {
    render(
      listElement({
        users: USERS,
        ranks: RANKS,
        live: ['f1'],
        userSubset: ['f2'],
        searchComponent: <React.Fragment key="search" />,
      }),
    );

    // f1 is live and does not match, and stays: who is drinking now is not
    // part of the search.
    expect(mockRendered.items).toEqual([
      'liveHeader',
      'user',
      'search',
      'user',
    ]);
    expect(mockRendered.rows).toEqual(['f1', 'f2']);
  });

  it('says so when the search finds nobody', () => {
    render(
      listElement({
        users: USERS,
        ranks: RANKS,
        userSubset: [],
        searchComponent: <React.Fragment key="search" />,
      }),
    );

    expect(mockRendered.items).toEqual(['search', 'noResults']);
  });

  it('does not say nobody was found when the match is in the live section', () => {
    render(
      listElement({
        users: USERS,
        ranks: RANKS,
        live: ['f1'],
        userSubset: ['f1'],
        searchComponent: <React.Fragment key="search" />,
      }),
    );

    expect(mockRendered.items).toEqual(['liveHeader', 'user', 'search']);
  });

  it('leads a section with the friend whose invite is waiting and gives the row a way to join', () => {
    render(
      listElement({
        users: USERS,
        ranks: RANKS,
        live: ['f3', 'f1'],
        invites: {f1: 'Pivo u Kuby'},
      }),
    );

    expect(mockRendered.rows).toEqual(['f1', 'f3', 'f2']);
    expect(mockRendered.overviews.f1.inviteSessionName).toBe('Pivo u Kuby');
    expect(mockRendered.overviews.f1.onJoinPress).toBeDefined();
    expect(mockRendered.overviews.f3.inviteSessionName).toBeUndefined();
  });
});
