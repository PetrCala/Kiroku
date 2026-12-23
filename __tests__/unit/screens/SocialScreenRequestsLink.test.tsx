/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Friend requests used to be a tab of the Friends screen, and a tapped
 * friend-request notification still opens `social?tab=friendRequests`. The
 * screen has no tabs now, so it opens the requests screen for that param and
 * clears it.
 */
import {render} from '@testing-library/react-native';
import React from 'react';
import Navigation from '@libs/Navigation/Navigation';
import SocialScreen from '@screens/Social/SocialScreen';
import ROUTES from '@src/ROUTES';

jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn()},
}));
jest.mock('@screens/Social/FriendListScreen', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/ScreenWrapper', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/HeaderWithBackButton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Icon', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Icon/KirokuIcons', () => ({
  __esModule: true,
  AddUser: 'AddUser',
}));
jest.mock('@components/Pressable', () => ({
  __esModule: true,
  PressableWithFeedback: () => null,
}));
jest.mock('@components/Text', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/OfflineIndicator', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@hooks/useBottomTabBarHeight', () => ({
  __esModule: true,
  default: () => 0,
}));
const mockRefreshGroupList = jest.fn();
jest.mock('@hooks/useGroupListRefresh', () => ({
  __esModule: true,
  default: () => mockRefreshGroupList,
}));
// On focus, which here is when it's rendered.
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (effect: () => void) => effect(),
}));
jest.mock('@hooks/useFriendsOpenOnArrival', () => ({
  __esModule: true,
  default: () => undefined,
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useTheme', () => ({
  __esModule: true,
  default: () => ({}),
}));

const mockedNavigate = jest.mocked(Navigation.navigate);

type ScreenProps = React.ComponentProps<typeof SocialScreen>;

function renderScreen(tab?: string) {
  const setParams = jest.fn();
  const props = {
    route: {params: tab ? {tab} : undefined},
    navigation: {setParams},
  } as unknown as ScreenProps;
  // eslint-disable-next-line react/jsx-props-no-spreading
  render(<SocialScreen {...props} />);
  return {setParams};
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('SocialScreen tab param', () => {
  it('opens the requests screen for a friend-request link and clears the param', () => {
    const {setParams} = renderScreen('friendRequests');

    expect(mockedNavigate).toHaveBeenCalledWith(ROUTES.SOCIAL_FRIEND_REQUESTS);
    expect(setParams).toHaveBeenCalledWith({tab: undefined});
  });

  it('clears a friend-list param without opening anything', () => {
    const {setParams} = renderScreen('friendList');

    expect(mockedNavigate).not.toHaveBeenCalled();
    expect(setParams).toHaveBeenCalledWith({tab: undefined});
  });

  it('does nothing on a plain open', () => {
    const {setParams} = renderScreen();

    expect(mockedNavigate).not.toHaveBeenCalled();
    expect(setParams).not.toHaveBeenCalled();
  });
});

describe('SocialScreen on focus', () => {
  it('asks for fresh groups and invites', () => {
    renderScreen();
    expect(mockRefreshGroupList).toHaveBeenCalledTimes(1);
  });
});
