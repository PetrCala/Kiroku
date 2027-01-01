/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The friends row of a profile. Your own profile and a friend's show how many
 * friends they have, or how many you share. Anybody else's shows how many you
 * share, and without any the row isn't there.
 */
import {fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import type * as Localize from '@libs/Localize';
import Navigation from '@libs/Navigation/Navigation';
import ProfileScreen from '@screens/Profile/ProfileScreen';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {UserData} from '@src/types/onyx';

const ME = 'uid-me';
const THEM = 'uid-them';
const SHARED = 'uid-shared';
const MINE = 'uid-mine';
const THEIRS = 'uid-theirs';

type UserRecord = Pick<UserData, 'friends' | 'blocked'>;

let mockOnyx: Record<string, unknown> = {};
// Every text of every render, to catch one that shows for a single frame.
let mockRenderedTexts: unknown[] = [];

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
jest.mock('@react-navigation/native', () => ({useIsFocused: () => true}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn(), navigate: jest.fn()},
}));
jest.mock('@userActions/App', () => ({clearLastViewedCalendarDate: jest.fn()}));
jest.mock('@userActions/Profile', () => ({openFriendList: jest.fn()}));
jest.mock('@hooks/useFriendProfile', () => ({
  __esModule: true,
  default: (userID: string) => ({
    userData: (
      mockOnyx.userDataList as Record<string, UserRecord> | undefined
    )?.[userID],
    isLoading: false,
  }),
}));
jest.mock('@hooks/useFriendPreferences', () => ({
  __esModule: true,
  default: () => ({preferences: {}, isLoading: false}),
}));
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useDrinkingSessionsFetch', () => ({
  __esModule: true,
  default: () => ({data: {}, isLoading: false, isFetchingOlderMonths: false}),
}));
jest.mock('@hooks/useUserMonthlyStats', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useReadyAfterScreenTransition', () => ({
  __esModule: true,
  default: () => ({isReady: true, onEntryTransitionEnd: jest.fn()}),
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: false}),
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
jest.mock('@hooks/useStyleUtils', () => ({
  __esModule: true,
  default: () => ({getIconFillColor: () => '#000000'}),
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
jest.mock('@components/Social/ProfileOverview', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Items/MonthlyOverviewCard', () => ({
  __esModule: true,
  default: () => null,
  MonthlyOverviewCardSkeleton: () => null,
}));
jest.mock('@components/SessionsCalendar', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock(
  '@components/SessionsCalendar/SessionsCalendarCompactSkeleton',
  () => ({__esModule: true, default: () => null}),
);
jest.mock('@components/ManageFriendPopover', () => ({
  __esModule: true,
  default: () => null,
}));
// The row is above the person's sessions, which have a test of their own.
jest.mock('@components/SessionFeed/ProfileSessionFeed', () => ({
  __esModule: true,
  default: ({header}: {header: React.ReactNode}) => header,
}));
jest.mock('@components/Pressable', () => ({
  __esModule: true,
  PressableWithoutFeedback: () => null,
}));
jest.mock('@components/Social/FriendPrivacyStatus', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Social/FriendRequestAnswer', () => ({
  __esModule: true,
  default: () => null,
}));
const mockAddFriend = jest.fn<null, [string]>(() => null);
jest.mock('@components/Social/AddFriendButton', () => ({
  __esModule: true,
  default: ({userID}: {userID: string}) => mockAddFriend(userID),
}));
jest.mock('@components/FlexibleLoadingIndicator', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Icon', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Icon/KirokuIcons', () => ({}));
jest.mock('@components/Text', () => {
  const {Text} = require('react-native') as {
    Text: React.ComponentType<{children?: React.ReactNode}>;
  };
  return {
    __esModule: true,
    default: ({children}: {children?: React.ReactNode}) => {
      mockRenderedTexts.push(children);
      return <Text>{children}</Text>;
    },
  };
});
jest.mock('@components/Button', () => {
  const {Text} = require('react-native') as {
    Text: React.ComponentType<Record<string, unknown>>;
  };
  return {
    __esModule: true,
    default: ({text, onPress}: {text?: string; onPress?: () => void}) => (
      <Text onPress={onPress}>{text}</Text>
    ),
  };
});

function uids(...ids: string[]): UserData['friends'] {
  return Object.fromEntries(ids.map(id => [id, true]));
}

function setUsers(users: Record<string, UserRecord>) {
  mockOnyx = {
    ...mockOnyx,
    [ONYXKEYS.USER_DATA_LIST]: Object.fromEntries(
      Object.entries(users).map(([id, user]) => [
        id,
        {profile: {display_name: id}, ...user},
      ]),
    ),
  };
}

function profile(userID: string) {
  const props = {route: {params: {userID}}} as unknown as React.ComponentProps<
    typeof ProfileScreen
  >;
  // eslint-disable-next-line react/jsx-props-no-spreading
  return <ProfileScreen {...props} />;
}

function expectRow(label: string, count: number, button: string) {
  expect(screen.getByText(label)).toBeTruthy();
  expect(screen.getByText(String(count))).toBeTruthy();
  expect(screen.getByText(button)).toBeTruthy();
}

function expectNoRow() {
  expect(screen.queryByText(/friends/i)).toBeNull();
}

describe('ProfileScreen friends row', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockOnyx = {};
    mockRenderedTexts = [];
  });

  it('counts all your friends on your own profile', () => {
    setUsers({[ME]: {friends: uids(SHARED, MINE)}});
    render(profile(ME));

    expectRow('Friends:', 2, 'See all friends');
    fireEvent.press(screen.getByText('See all friends'));
    expect(Navigation.navigate).toHaveBeenCalledWith(ROUTES.SOCIAL);
  });

  it('says you have no friends on your own profile when there are none', () => {
    setUsers({[ME]: {}});
    render(profile(ME));

    expectRow('Friends:', 0, 'See all friends');
  });

  // Whom else it leaves out is in `ProfileScreenFriendRequest.test`.
  it('has "Add friend" for others, never for you', () => {
    setUsers({[ME]: {}, [THEM]: {}});
    render(profile(ME));
    expect(mockAddFriend).not.toHaveBeenCalled();
    render(profile(THEM));
    expect(mockAddFriend).toHaveBeenCalledWith(THEM);
  });

  it('counts the common friends on the profile of a friend', () => {
    setUsers({
      [ME]: {friends: uids(THEM, SHARED, MINE)},
      [THEM]: {friends: uids(ME, SHARED, THEIRS)},
    });
    render(profile(THEM));

    expectRow('Common friends:', 1, 'See all friends');
  });

  it('counts all friends of a friend you share none with', () => {
    setUsers({
      [ME]: {friends: uids(THEM, MINE)},
      [THEM]: {friends: uids(ME, THEIRS)},
    });
    render(profile(THEM));

    expectRow('Friends:', 2, 'See all friends');
  });

  it('counts the common friends of somebody who is not a friend', () => {
    setUsers({
      [ME]: {friends: uids(SHARED, MINE)},
      [THEM]: {friends: uids(SHARED)},
    });
    render(profile(THEM));

    expectRow('Common friends:', 1, 'See common friends');
    fireEvent.press(screen.getByText('See common friends'));
    expect(Navigation.navigate).toHaveBeenCalledWith(
      ROUTES.PROFILE_FRIENDS_FRIENDS.getRoute(THEM),
    );
  });

  it('leaves the row out for somebody you share no friends with', () => {
    setUsers({[ME]: {friends: uids(MINE)}, [THEM]: {}});
    render(profile(THEM));

    expectNoRow();
    expect(screen.queryByText('0')).toBeNull();
  });

  it('leaves the row out until your own friends load, then shows it once', () => {
    const them = {friends: uids(ME, SHARED, THEIRS)};
    setUsers({[ME]: {}, [THEM]: them});
    const {rerender} = render(profile(THEM));
    expectNoRow();

    setUsers({[ME]: {friends: uids(THEM, SHARED)}, [THEM]: them});
    rerender(profile(THEM));

    expectRow('Common friends:', 1, 'See all friends');
    expect(mockRenderedTexts).not.toContain('Friends:');
  });

  it('leaves the row out while the list of a new friend has not loaded', () => {
    setUsers({[ME]: {friends: uids(THEM)}, [THEM]: {}});
    render(profile(THEM));

    expectNoRow();
  });

  it('follows a friendship that ends while the profile is open', () => {
    const them = {friends: uids(ME, THEIRS)};
    setUsers({[ME]: {friends: uids(THEM, MINE)}, [THEM]: them});
    const {rerender} = render(profile(THEM));
    expectRow('Friends:', 2, 'See all friends');

    setUsers({[ME]: {friends: uids(MINE)}, [THEM]: them});
    rerender(profile(THEM));

    expectNoRow();
  });

  it('shows no friends of somebody you blocked', () => {
    setUsers({
      [ME]: {friends: uids(SHARED), blocked: uids(THEM)},
      [THEM]: {friends: uids(SHARED)},
    });
    render(profile(THEM));

    expectNoRow();
    expect(screen.getByText("Couldn't load this profile")).toBeTruthy();
  });
});
