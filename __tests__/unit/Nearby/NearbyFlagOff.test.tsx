/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * With the flag off nothing of nearby friends shows anywhere, whatever the
 * server and the phone still hold. Everything here is set up so that each piece
 * shows with the flag on, and only the flag changes.
 */
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
} from '@testing-library/react-native';
import React from 'react';
import ManageFriendPopover from '@components/ManageFriendPopover';
import NearbyBanner from '@components/Nearby/NearbyBanner';
import NearbyCard from '@components/Nearby/NearbyCard';
import NearbyHomeLine from '@components/Nearby/NearbyHomeLine';
import useWaitingNearbyFriends from '@hooks/useWaitingNotifications/useWaitingNearbyFriends';
import * as MatchesStore from '@libs/Nearby/matchesStore';
import NearbyMatchScreen from '@screens/Nearby/NearbyMatchScreen';
import PrivacyScreen from '@screens/Settings/Privacy/PrivacyScreen';
import * as Nearby from '@userActions/Nearby';
import ONYXKEYS from '@src/ONYXKEYS';

let mockIsFlagOn = false;
jest.mock('@hooks/useFeatureFlag', () => ({
  __esModule: true,
  default: (flag: string) => (flag === 'NEARBY_FRIENDS' ? mockIsFlagOn : true),
}));

let mockOnyx: Record<string, unknown> = {};
jest.mock('react-native-onyx', () => ({
  __esModule: true,
  default: {connect: jest.fn(), connectWithoutView: jest.fn()},
  useOnyx: (key: string) => [mockOnyx[key], {status: 'loaded'}],
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'petr'}}}),
}));
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => ({
    nearby_enabled: true,
    nearby_device: 'hash-of-phone',
    nearby_friends: {kuba: true},
  }),
}));
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => ({friends: {kuba: true}}),
}));
jest.mock('@hooks/useCurrentUserDataVisibility', () => ({
  __esModule: true,
  default: () => undefined,
}));
jest.mock('@libs/Nearby/deviceHash', () => ({
  getDeviceHash: () => 'hash-of-phone',
  loadDeviceHash: jest.fn(),
  subscribeToDeviceHash: () => () => {},
}));
jest.mock('@hooks/useLocationAccess', () => ({
  __esModule: true,
  default: () => ({access: 'precise'}),
}));
jest.mock('@hooks/useMissingProfiles', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useOpenSharedSession', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useSharedSessionToLeave', () => ({
  __esModule: true,
  default: () => undefined,
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: false}),
}));
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({windowHeight: 800}),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn(), goBack: jest.fn(), getActiveRoute: () => '/x'},
}));
jest.mock('@userActions/Block', () => ({}));
jest.mock('@userActions/Friends', () => ({}));
jest.mock('@userActions/FriendSuggestions', () => ({
  readFriendSuggestions: jest.fn(),
}));
jest.mock('@userActions/Nearby', () => ({turnOffNearbyFriend: jest.fn()}));
jest.mock('@userActions/Preferences', () => ({}));
jest.mock('@userActions/Privacy', () => ({}));
jest.mock('@userActions/SessionLocations', () => ({
  forgetPurgeConfirmation: jest.fn(),
}));
jest.mock('@userActions/SharedSession', () => ({}));
jest.mock('@userActions/SessionJoin', () => ({}));
jest.mock('@userActions/SharedSessionJoin', () => ({}));
jest.mock('@libs/Permissions/checkPermission', () => ({
  __esModule: true,
  default: () => Promise.resolve(false),
}));
jest.mock('@libs/Permissions/requestPermission', () => ({
  __esModule: true,
  default: jest.fn(),
}));

type Mocks = {default: Record<string, () => unknown>};
// Declared as a function: the mocks run before any `const` here is set.
function mockUi(name: string) {
  return jest.requireActual<Mocks>('../../utils/nearbyMocks').default[name]();
}
jest.mock('@hooks/useLocalize', () => mockUi('localize'));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  // Some of them are worked out from a number.
  default: () => new Proxy({}, {get: () => () => ({})}),
}));
jest.mock('@hooks/useTheme', () => mockUi('theme'));
jest.mock('@components/Alert', () => mockUi('nothing'));
jest.mock('@components/Button', () => mockUi('button'));
jest.mock('@components/ConfirmModal', () => mockUi('nothing'));
jest.mock('@components/ErrorMessageRow', () => mockUi('nothing'));
jest.mock('@components/HeaderWithBackButton', () => mockUi('nothing'));
jest.mock('@components/Icon', () => mockUi('nothing'));
jest.mock('@components/Icon/KirokuIcons', () => ({}));
jest.mock('@components/MenuItem', () => mockUi('frame'));
jest.mock('@components/OfflineWithFeedback', () => mockUi('frame'));
jest.mock('@components/Pressable', () => mockUi('pressable'));
jest.mock('@components/ProfileImage', () => mockUi('nothing'));
jest.mock('@components/PushNotifications/ForegroundBanner', () =>
  mockUi('banner'),
);
jest.mock('@components/ScreenWrapper', () => mockUi('frame'));
jest.mock('@components/ScrollView', () => mockUi('frame'));
jest.mock('@components/Section', () => mockUi('frame'));
jest.mock('@components/SessionVisibilityChoice', () => mockUi('nothing'));
jest.mock('@components/SessionJoin/JoinSessionHeader', () => mockUi('frame'));
jest.mock('@components/SessionJoin/JoinSessionLayout', () => mockUi('frame'));
jest.mock('@components/Switch', () => mockUi('switch'));
jest.mock('@components/Text', () => mockUi('text'));
jest.mock('@screens/ErrorScreen/NotFoundScreen', () => mockUi('nothing'));
jest.mock('@components/PopoverMenu', () => {
  const {Text} = jest.requireActual<{
    Text: React.ComponentType<{
      children?: React.ReactNode;
      onPress?: () => void;
    }>;
  }>('react-native');
  type Item = {text: string; onSelected?: () => void};
  return {
    __esModule: true,
    default: ({menuItems}: {menuItems: Item[]}) =>
      menuItems.map(({text, onSelected}) => (
        <Text key={text} onPress={onSelected}>
          {text}
        </Text>
      )),
  };
});

const MatchScreen = NearbyMatchScreen as unknown as React.ComponentType<{
  route: {params: {friendID: string}};
  navigation: unknown;
}>;

/** Render something and let what it looks up on mounting settle. */
async function show(element: React.ReactElement): Promise<void> {
  render(element);
  await act(async () => {
    await Promise.resolve();
  });
}

const isShown = () => screen.queryAllByText(/nearby/i).length > 0;

beforeEach(() => {
  const now = Date.now();
  mockOnyx = {
    [ONYXKEYS.DEVICE_ID]: 'phone',
    [ONYXKEYS.ONGOING_SESSION_DATA]: {
      id: 'session-1',
      ongoing: true,
      start_time: now,
    },
    [ONYXKEYS.USER_DATA_LIST]: {kuba: {profile: {display_name: 'Kuba'}}},
  };
  // A new one each time, or the banner would have said it already.
  MatchesStore.clearMatches();
  MatchesStore.setMatches({
    kuba: {at: now, expires_at: now + 60 * 60 * 1000, action: 'invite'},
  });
});

it.each<[string, () => React.ReactElement, string]>([
  [
    'the friend menu',
    () => (
      <ManageFriendPopover
        isVisible
        onClose={() => {}}
        friendId="kuba"
        isFriend
      />
    ),
    'profileScreen.unfriend',
  ],
  [
    'Privacy settings',
    () => <PrivacyScreen />,
    'privacyScreen.trackLocationDuringSessions.label',
  ],
])(
  '%s has it with the flag on, and only then',
  async (_name, getElement, alwaysThere) => {
    mockIsFlagOn = false;
    await show(getElement());
    expect(screen.getByText(alwaysThere)).toBeTruthy();
    expect(isShown()).toBe(false);
    screen.unmount();

    mockIsFlagOn = true;
    await show(getElement());
    expect(isShown()).toBe(true);
  },
);

it.each<[string, () => React.ReactElement]>([
  ['the card on Home', () => <NearbyCard />],
  ['the line on Home', () => <NearbyHomeLine />],
  ['the banner', () => <NearbyBanner />],
  [
    'the screen of a match',
    () => (
      <MatchScreen
        route={{params: {friendID: 'kuba'}}}
        navigation={{isFocused: () => true}}
      />
    ),
  ],
])('%s is there with the flag on, and only then', async (_name, getElement) => {
  mockIsFlagOn = false;
  await show(getElement());
  expect(screen.toJSON()).toBeNull();
  screen.unmount();

  mockIsFlagOn = true;
  await show(getElement());
  expect(isShown()).toBe(true);
});

it('has no row behind the bell with the flag off', () => {
  mockIsFlagOn = true;
  const {result, rerender} = renderHook(() => useWaitingNearbyFriends());
  expect(result.current).toHaveLength(1);
  mockIsFlagOn = false;
  rerender({});
  expect(result.current).toHaveLength(0);
});

// With all of it mocked here already: the one other way to switch a friend off.
it('switches the friend off from their menu', async () => {
  mockIsFlagOn = true;
  await show(
    <ManageFriendPopover
      isVisible
      onClose={() => {}}
      friendId="kuba"
      isFriend
    />,
  );
  fireEvent.press(screen.getByText('nearbyFriends.menu.turnOff'));
  expect(Nearby.turnOffNearbyFriend).toHaveBeenCalledWith('kuba');
});

it("isn't in the menu of somebody who isn't a friend", async () => {
  mockIsFlagOn = true;
  await show(
    <ManageFriendPopover
      isVisible
      onClose={() => {}}
      friendId="kuba"
      isFriend={false}
    />,
  );
  expect(screen.getByText('profileScreen.blockUser')).toBeTruthy();
  expect(isShown()).toBe(false);
});
