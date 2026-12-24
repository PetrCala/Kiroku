/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The friends of another person. A friend's list shows the common friends and
 * the others. Anybody else's shows the common ones.
 */
import {act, render, screen} from '@testing-library/react-native';
import React from 'react';
import type * as Localize from '@libs/Localize';
import FriendsFriendsScreen from '@screens/Profile/FriendsFriendsScreen';
import * as Profile from '@userActions/Profile';
import ONYXKEYS from '@src/ONYXKEYS';
import type {UserData} from '@src/types/onyx';

const ME = 'uid-me';
const THEM = 'uid-them';
const SHARED = 'uid-shared';
const MINE = 'uid-mine';
const THEIRS = 'uid-theirs';

const NO_COMMON_FRIENDS = 'You have no friends in common.';
const HAS_NO_FRIENDS = 'This user has not added any friends yet.';

type UserRecord = Pick<UserData, 'friends' | 'blocked'>;

let mockOnyx: Record<string, unknown> = {};
let mockIsOffline = false;
// What every render puts on screen, to catch something that shows for a single
// frame.
let mockShown: unknown[] = [];

jest.mock('react-native-onyx', () => {
  const actual =
    jest.requireActual<Record<string, unknown>>('react-native-onyx');
  return {
    ...actual,
    __esModule: true,
    useOnyx: (key: string) => [mockOnyx[key]],
  };
});
jest.mock('@context/global/FirebaseContext', () => {
  const auth = {currentUser: {uid: 'uid-me'}};
  return {useFirebase: () => ({auth})};
});
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => {
    const users = mockOnyx.userDataList as
      Record<string, UserRecord> | undefined;
    const me = users?.['uid-me'];
    return me ? {...me, userID: 'uid-me'} : {};
  },
}));
jest.mock('@userActions/Profile', () => ({
  openFriendList: jest.fn(() => Promise.resolve()),
  fetchUserProfiles: jest.fn(() => Promise.resolve({})),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn(), navigate: jest.fn()},
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: mockIsOffline}),
}));
jest.mock('@hooks/useLocalize', () => {
  const {translate} = jest.requireActual<typeof Localize>('@libs/Localize');
  return {
    __esModule: true,
    default: () => ({
      translate: (...phrase: [never, never]) => translate('en', ...phrase),
    }),
  };
});
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));

jest.mock('@components/ScreenWrapper', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/ScrollView', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/HeaderWithBackButton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/FillerView', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Social/SearchWindow', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Button', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/FlexibleLoadingIndicator', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<{testID?: string}>;
  };
  return {
    __esModule: true,
    default: () => {
      mockShown.push('loading');
      return <View testID="loading" />;
    },
  };
});
jest.mock('@components/Text', () => {
  const {Text} = require('react-native') as {
    Text: React.ComponentType<{children?: React.ReactNode}>;
  };
  return {
    __esModule: true,
    default: ({children}: {children?: React.ReactNode}) => {
      mockShown.push(children);
      return <Text>{children}</Text>;
    },
  };
});
jest.mock('@components/Search/SearchResult', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<{testID?: string}>;
  };
  return {
    __esModule: true,
    default: ({userID}: {userID: string}) => <View testID={`row-${userID}`} />,
  };
});

function uids(...ids: string[]): UserData['friends'] {
  return Object.fromEntries(ids.map(id => [id, true]));
}

function setUsers(users: Record<string, UserRecord>, isLoadingApp = false) {
  mockOnyx = {
    [ONYXKEYS.USER_DATA_LIST]: users,
    [ONYXKEYS.IS_LOADING_APP]: isLoadingApp,
  };
}

function list() {
  const props = {
    route: {params: {userID: THEM}},
  } as unknown as React.ComponentProps<typeof FriendsFriendsScreen>;
  // eslint-disable-next-line react/jsx-props-no-spreading
  return <FriendsFriendsScreen {...props} />;
}

/** Let the friend list read and the profiles behind the rows arrive. */
async function settle() {
  await act(async () => {
    await new Promise(resolve => {
      setTimeout(resolve, 0);
    });
  });
}

/** Hold the next friend list read until the returned function is called. */
function holdNextRead() {
  let land: () => void = () => {};
  jest.mocked(Profile.openFriendList).mockImplementationOnce(
    () =>
      new Promise<void>(resolve => {
        land = resolve;
      }),
  );
  return () => land();
}

describe('FriendsFriendsScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest
      .mocked(Profile.openFriendList)
      .mockReset()
      .mockResolvedValue(undefined);
    mockIsOffline = false;
    mockShown = [];
  });

  it("lists a friend's common friends and the others", async () => {
    setUsers({
      [ME]: {friends: uids(THEM, SHARED, MINE)},
      [THEM]: {friends: uids(ME, SHARED, THEIRS)},
    });
    render(list());
    await settle();

    expect(screen.getByText('Common Friends (1)')).toBeTruthy();
    expect(screen.getByText('Other Friends (2)')).toBeTruthy();
    expect(screen.getByTestId(`row-${SHARED}`)).toBeTruthy();
    expect(screen.getByTestId(`row-${THEIRS}`)).toBeTruthy();
    expect(Profile.openFriendList).toHaveBeenCalledTimes(1);
  });

  it('lists only the common friends of somebody who is not a friend', async () => {
    setUsers({
      [ME]: {friends: uids(SHARED, MINE)},
      [THEM]: {friends: uids(SHARED)},
    });
    render(list());
    await settle();

    expect(screen.getByText('Common Friends (1)')).toBeTruthy();
    expect(screen.getByTestId(`row-${SHARED}`)).toBeTruthy();
    expect(screen.queryByText(/Other Friends/)).toBeNull();
  });

  it('says so when somebody who is not a friend shares none with you', async () => {
    setUsers({[ME]: {friends: uids(MINE)}, [THEM]: {}});
    render(list());
    await settle();

    expect(screen.getByText(NO_COMMON_FRIENDS)).toBeTruthy();
    expect(screen.queryByText(HAS_NO_FRIENDS)).toBeNull();
    expect(screen.queryByText(/Friends \(/)).toBeNull();
    expect(Profile.openFriendList).toHaveBeenCalledTimes(1);
  });

  it('says so when you have no friends at all', async () => {
    setUsers({[ME]: {}, [THEM]: {}});
    render(list());
    await settle();

    expect(screen.queryByTestId('loading')).toBeNull();
    expect(screen.getByText(NO_COMMON_FRIENDS)).toBeTruthy();
  });

  it('keeps loading until your own friends are known', async () => {
    const them = {friends: uids(ME, SHARED, THEIRS)};
    setUsers({[THEM]: them}, true);
    const {rerender} = render(list());
    await settle();

    expect(screen.getByTestId('loading')).toBeTruthy();
    expect(screen.queryByText(NO_COMMON_FRIENDS)).toBeNull();

    setUsers({[ME]: {friends: uids(THEM, SHARED)}, [THEM]: them});
    rerender(list());
    await settle();

    expect(screen.queryByTestId('loading')).toBeNull();
    expect(screen.getByText('Common Friends (1)')).toBeTruthy();
    expect(screen.getByText('Other Friends (2)')).toBeTruthy();
    expect(Profile.openFriendList).toHaveBeenCalledTimes(1);
  });

  it.each([
    {name: 'some shared friends', shared: [SHARED], common: 1},
    {name: 'no shared friends', shared: [], common: 0},
  ])(
    'reads the list again when a friendship starts with $name',
    async ({shared, common}) => {
      const mine = [MINE, ...shared];
      setUsers({
        [ME]: {friends: uids(...mine)},
        [THEM]: shared.length > 0 ? {friends: uids(...shared)} : {},
      });
      const {rerender} = render(list());
      await settle();
      expect(Profile.openFriendList).toHaveBeenCalledTimes(1);

      const land = holdNextRead();
      mockShown = [];
      setUsers({
        [ME]: {friends: uids(THEM, ...mine)},
        [THEM]: shared.length > 0 ? {friends: uids(...shared)} : {},
      });
      rerender(list());
      await settle();

      expect(Profile.openFriendList).toHaveBeenCalledTimes(2);
      expect(screen.getByTestId('loading')).toBeTruthy();

      setUsers({
        [ME]: {friends: uids(THEM, ...mine)},
        [THEM]: {friends: uids(ME, THEIRS, ...shared)},
      });
      rerender(list());
      land();
      await settle();

      expect(screen.queryByTestId('loading')).toBeNull();
      expect(screen.getByText(`Common Friends (${common})`)).toBeTruthy();
      expect(screen.getByText('Other Friends (2)')).toBeTruthy();
      expect(mockShown).not.toContain('Other Friends (0)');
      expect(mockShown).not.toContain(HAS_NO_FRIENDS);
      expect(Profile.openFriendList).toHaveBeenCalledTimes(2);
    },
  );

  it('does not wait for your own friends while offline', async () => {
    mockIsOffline = true;
    setUsers({[ME]: {}, [THEM]: {}}, true);
    render(list());
    await settle();

    expect(screen.queryByTestId('loading')).toBeNull();
    expect(screen.getByText(NO_COMMON_FRIENDS)).toBeTruthy();
  });

  it('keeps only the common friends when the friendship ends', async () => {
    const them = {friends: uids(ME, SHARED, THEIRS)};
    setUsers({[ME]: {friends: uids(THEM, SHARED)}, [THEM]: them});
    const {rerender} = render(list());
    await settle();
    expect(screen.getByTestId(`row-${THEIRS}`)).toBeTruthy();

    mockShown = [];
    setUsers({[ME]: {friends: uids(SHARED)}, [THEM]: them});
    rerender(list());
    await settle();

    expect(screen.getByText('Common Friends (1)')).toBeTruthy();
    expect(screen.queryByText(/Other Friends/)).toBeNull();
    expect(screen.queryByTestId(`row-${THEIRS}`)).toBeNull();
    expect(mockShown).not.toContain('loading');
    expect(Profile.openFriendList).toHaveBeenCalledTimes(1);
  });

  it('says so when a friendship ends and no friends are shared', async () => {
    const them = {friends: uids(ME, THEIRS)};
    setUsers({[ME]: {friends: uids(THEM, MINE)}, [THEM]: them});
    const {rerender} = render(list());
    await settle();
    expect(screen.getByText('Other Friends (2)')).toBeTruthy();

    mockShown = [];
    setUsers({[ME]: {friends: uids(MINE)}, [THEM]: them});
    rerender(list());
    await settle();

    expect(screen.getByText(NO_COMMON_FRIENDS)).toBeTruthy();
    expect(new Set(mockShown)).toEqual(new Set([NO_COMMON_FRIENDS]));
  });

  it('reads the list again when an ended friendship starts anew', async () => {
    const friend = {
      [ME]: {friends: uids(THEM, MINE)},
      [THEM]: {friends: uids(ME, THEIRS)},
    };
    setUsers(friend);
    const {rerender} = render(list());
    await settle();
    setUsers({[ME]: {friends: uids(MINE)}, [THEM]: {}});
    rerender(list());
    await settle();
    expect(Profile.openFriendList).toHaveBeenCalledTimes(1);

    setUsers(friend);
    rerender(list());
    await settle();

    expect(Profile.openFriendList).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Other Friends (2)')).toBeTruthy();
  });
});
