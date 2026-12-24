/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import {setLocationProblem} from '@libs/Nearby/locationProblem';
import requestPermission from '@libs/Permissions/requestPermission';
import NearbyFriendsScreen from '@screens/Settings/Privacy/NearbyFriendsScreen';
import * as Nearby from '@userActions/Nearby';

type Standing = {
  isAvailable: boolean;
  isReady: boolean;
  isOn: boolean;
  isOnElsewhere: boolean;
  friendIDs: string[];
  pickedFriendIDs: string[];
  takesPart: boolean;
};

let mockStanding: Standing;
let mockAccess = 'precise';
let mockIsOffline = false;
let mockPlatform = 'iOS';

jest.mock('@hooks/useNearbyFriends', () => ({
  __esModule: true,
  default: () => mockStanding,
}));
jest.mock('@hooks/useLocationAccess', () => ({
  __esModule: true,
  default: () => ({
    access: mockAccess,
    refresh: () => Promise.resolve(mockAccess),
  }),
}));
jest.mock('@hooks/useFriendsData', () => ({
  __esModule: true,
  default: () => ({
    profileList: {
      kuba: {display_name: 'Kuba'},
      eva: {display_name: 'Eva'},
    },
  }),
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: mockIsOffline}),
}));
jest.mock('@libs/getPlatform', () => ({
  __esModule: true,
  default: () => mockPlatform,
}));
jest.mock('@libs/Permissions/requestPermission', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@userActions/Nearby', () => ({
  turnOffNearby: jest.fn(() => Promise.resolve()),
  turnOffNearbyFriend: jest.fn(() => Promise.resolve()),
  turnOnNearby: jest.fn(),
  turnOnNearbyFriends: jest.fn(),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn(), navigate: jest.fn()},
}));

type Mocks = {default: Record<string, () => unknown>};
// Declared as a function: the mocks run before any `const` here is set.
function mockUi(name: string) {
  return jest.requireActual<Mocks>('../../utils/nearbyMocks').default[name]();
}
jest.mock('@hooks/useLocalize', () => mockUi('localize'));
jest.mock('@hooks/useThemeStyles', () => mockUi('styles'));
jest.mock('@components/Button', () => mockUi('button'));
jest.mock('@components/Text', () => mockUi('text'));
jest.mock('@components/Switch', () => mockUi('switch'));
jest.mock('@components/ScreenWrapper', () => mockUi('frame'));
jest.mock('@components/ScrollView', () => mockUi('frame'));
jest.mock('@components/Section', () => mockUi('frame'));
jest.mock('@components/HeaderWithBackButton', () => mockUi('nothing'));
jest.mock('@components/ProfileImage', () => mockUi('nothing'));
jest.mock('@screens/ErrorScreen/NotFoundScreen', () => mockUi('nothing'));

const mockRequestPermission = jest.mocked(requestPermission);
const mockTurnOn = jest.mocked(Nearby.turnOnNearby);
const mockTurnOnFriends = jest.mocked(Nearby.turnOnNearbyFriends);

const mainSwitch = () => screen.getByLabelText('nearbyFriends.title');
const friendSwitch = (displayName: string) =>
  screen.getByLabelText(
    `nearbyFriends.settings.friendSwitchA11y:{"displayName":"${displayName}"}`,
  );
const press = (element: ReturnType<typeof mainSwitch>) =>
  act(async () => {
    fireEvent.press(element);
    for (let i = 0; i < 10; i++) {
      // eslint-disable-next-line no-await-in-loop
      await Promise.resolve();
    }
  });

beforeEach(() => {
  jest.clearAllMocks();
  act(() => setLocationProblem(undefined));
  mockStanding = {
    isAvailable: true,
    isReady: true,
    isOn: false,
    isOnElsewhere: false,
    friendIDs: ['kuba', 'eva'],
    pickedFriendIDs: [],
    takesPart: false,
  };
  mockAccess = 'precise';
  mockIsOffline = false;
  mockPlatform = 'iOS';
  mockRequestPermission.mockResolvedValue(true);
  mockTurnOn.mockResolvedValue(undefined);
  mockTurnOnFriends.mockResolvedValue(undefined);
});

it('is not there with the feature off', () => {
  mockStanding.isAvailable = false;
  render(<NearbyFriendsScreen />);
  expect(screen.queryByLabelText('nearbyFriends.title')).toBeNull();
});

it('shows no switch until it is known whether it is on here', () => {
  mockStanding.isReady = false;
  const {rerender} = render(<NearbyFriendsScreen />);
  expect(screen.queryByLabelText('nearbyFriends.title')).toBeNull();
  mockStanding = {...mockStanding, isReady: true, isOn: true};
  rerender(<NearbyFriendsScreen />);
  expect(mainSwitch()).toHaveTextContent('on');
});

it('is named once below the header, by the switch', () => {
  render(<NearbyFriendsScreen />);
  expect(screen.getAllByText('nearbyFriends.title')).toHaveLength(1);
});

describe('the switch', () => {
  it('asks for the permission first, without an alert of its own', async () => {
    mockAccess = 'none';
    render(<NearbyFriendsScreen />);
    await press(mainSwitch());
    expect(mockRequestPermission).toHaveBeenCalledWith('location', {
      shouldAlertOnDenial: false,
    });
    expect(mockTurnOn).toHaveBeenCalledTimes(1);
  });

  it('does not ask for what it has', async () => {
    render(<NearbyFriendsScreen />);
    await press(mainSwitch());
    expect(mockRequestPermission).not.toHaveBeenCalled();
    expect(mockTurnOn).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['nothing', 'none', 'iOS', 'permissionOff'],
    ['only the approximate location', 'approximate', 'Android', 'preciseOff'],
    ['nothing, in a browser', 'none', 'Web', 'allowInBrowser'],
  ])(
    'stays off when the system gives %s, and says why',
    async (_name, access, platform, line) => {
      mockAccess = access;
      mockPlatform = platform;
      mockRequestPermission.mockResolvedValue(false);
      render(<NearbyFriendsScreen />);
      expect(screen.queryByTestId('nearby-settings-location')).toBeNull();
      await press(mainSwitch());
      expect(mockTurnOn).not.toHaveBeenCalled();
      expect(mainSwitch()).toHaveTextContent('off');
      expect(screen.getByText(`nearbyFriends.settings.${line}`)).toBeTruthy();
      expect(!!screen.queryByText('nearbyFriends.settings.openSettings')).toBe(
        platform !== 'Web',
      );
    },
  );

  it('says when the change was not saved', async () => {
    mockTurnOn.mockRejectedValue(new Error('500'));
    render(<NearbyFriendsScreen />);
    await press(mainSwitch());
    expect(screen.getByTestId('nearby-settings-error')).toBeTruthy();
    expect(mainSwitch()).toHaveTextContent('off');
  });

  it('turns off at once, offline too', async () => {
    mockStanding.isOn = true;
    mockIsOffline = true;
    render(<NearbyFriendsScreen />);
    await press(mainSwitch());
    expect(Nearby.turnOffNearby).toHaveBeenCalledTimes(1);
  });

  it('cannot be turned on without a connection', async () => {
    mockIsOffline = true;
    render(<NearbyFriendsScreen />);
    await press(mainSwitch());
    expect(mockTurnOn).not.toHaveBeenCalled();
    expect(screen.getByText('common.thisFeatureRequiresInternet')).toBeTruthy();
  });

  it('is off here while it is on elsewhere, and moves with a tap', async () => {
    mockStanding.isOnElsewhere = true;
    render(<NearbyFriendsScreen />);
    expect(mainSwitch()).toHaveTextContent('off');
    expect(
      screen.getByText('nearbyFriends.settings.onOtherDevice'),
    ).toBeTruthy();
    // Turning it on here says yes to the same thing.
    expect(
      screen.getByText('nearbyFriends.settings.switchDescription'),
    ).toBeTruthy();
    await press(mainSwitch());
    expect(mockTurnOn).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['there is no position', 'none', 'noPosition', false],
    ['the position is too vague', 'rough', 'preciseOff', true],
  ] as const)(
    'says so while it is on and %s',
    (_name, problem, line, hasButton) => {
      mockStanding.isOn = true;
      mockStanding.takesPart = true;
      render(<NearbyFriendsScreen />);
      expect(screen.queryByTestId('nearby-settings-location')).toBeNull();
      act(() => setLocationProblem(problem));
      expect(screen.getByText(`nearbyFriends.settings.${line}`)).toBeTruthy();
      expect(!!screen.queryByText('nearbyFriends.settings.openSettings')).toBe(
        hasButton,
      );
    },
  );

  it('says nothing about a position it has stopped looking for', () => {
    mockStanding.isOn = true;
    act(() => setLocationProblem('none'));
    render(<NearbyFriendsScreen />);
    expect(screen.queryByTestId('nearby-settings-location')).toBeNull();
  });

  it('says so while it is on and the permission is gone', () => {
    mockStanding.isOn = true;
    mockAccess = 'none';
    render(<NearbyFriendsScreen />);
    expect(
      screen.getByText('nearbyFriends.settings.permissionOff'),
    ).toBeTruthy();
  });
});

describe('in a browser that will not say whether location is allowed', () => {
  const line = () => screen.queryByTestId('nearby-settings-location');
  const allow = () => screen.getByTestId('nearby-settings-allow-location');

  beforeEach(() => {
    mockPlatform = 'Web';
    mockAccess = 'unknown';
    mockStanding.isOn = true;
  });

  it('has a button that asks again, and is done after a yes', async () => {
    mockRequestPermission.mockImplementation(() => {
      mockAccess = 'precise';
      return Promise.resolve(true);
    });
    render(<NearbyFriendsScreen />);
    expect(screen.getByText('nearbyFriends.settings.allowAgain')).toBeTruthy();
    expect(
      screen.queryByText('nearbyFriends.settings.openSettings'),
    ).toBeNull();
    // Nobody is asked before the button is pressed.
    expect(mockRequestPermission).not.toHaveBeenCalled();
    await press(allow());
    expect(mockRequestPermission).toHaveBeenCalledWith('location', {
      shouldAlertOnDenial: false,
    });
    // The real hook hears of the answer and renders again by itself.
    screen.rerender(<NearbyFriendsScreen />);
    expect(line()).toBeNull();
    expect(mainSwitch()).toHaveTextContent('on');
    expect(mockTurnOn).not.toHaveBeenCalled();
  });

  it('says where to allow it after a no', async () => {
    mockRequestPermission.mockImplementation(() => {
      mockAccess = 'none';
      return Promise.resolve(false);
    });
    render(<NearbyFriendsScreen />);
    await press(allow());
    expect(
      screen.getByText('nearbyFriends.settings.allowInBrowser'),
    ).toBeTruthy();
    expect(screen.queryByTestId('nearby-settings-allow-location')).toBeNull();
  });

  it('says when no position came, and can ask once more', async () => {
    mockRequestPermission.mockResolvedValue(false);
    render(<NearbyFriendsScreen />);
    await press(allow());
    expect(
      screen.getByText(
        'privacyScreen.trackLocationDuringSessions.permissionBlocked',
      ),
    ).toBeTruthy();
    await press(allow());
    expect(mockRequestPermission).toHaveBeenCalledTimes(2);
  });

  it('says nothing about it while the switch is off', () => {
    mockStanding.isOn = false;
    render(<NearbyFriendsScreen />);
    expect(line()).toBeNull();
  });
});

describe('the friends', () => {
  it('are off and out of reach until it is on here', async () => {
    mockStanding.pickedFriendIDs = ['kuba'];
    render(<NearbyFriendsScreen />);
    expect(friendSwitch('Kuba')).toHaveTextContent('off');
    await press(friendSwitch('Eva'));
    expect(mockTurnOnFriends).not.toHaveBeenCalled();
    expect(screen.queryByTestId('nearby-settings-all')).toBeNull();
  });

  it('are picked one by one', async () => {
    mockStanding.isOn = true;
    mockStanding.pickedFriendIDs = ['kuba'];
    render(<NearbyFriendsScreen />);
    expect(friendSwitch('Kuba')).toHaveTextContent('on');
    await press(friendSwitch('Eva'));
    expect(mockTurnOnFriends).toHaveBeenCalledWith(['eva']);
    await press(friendSwitch('Kuba'));
    expect(Nearby.turnOffNearbyFriend).toHaveBeenCalledWith('kuba');
  });

  it('are all picked with one button, except those who are already', async () => {
    mockStanding.isOn = true;
    mockStanding.pickedFriendIDs = ['kuba'];
    render(<NearbyFriendsScreen />);
    await press(screen.getByTestId('nearby-settings-all'));
    expect(mockTurnOnFriends).toHaveBeenCalledWith(['eva']);
  });

  it('can be turned off offline, but not on', async () => {
    mockStanding.isOn = true;
    mockStanding.pickedFriendIDs = ['kuba'];
    mockIsOffline = true;
    render(<NearbyFriendsScreen />);
    await press(friendSwitch('Eva'));
    expect(mockTurnOnFriends).not.toHaveBeenCalled();
    await press(friendSwitch('Kuba'));
    expect(Nearby.turnOffNearbyFriend).toHaveBeenCalledWith('kuba');
  });
});
