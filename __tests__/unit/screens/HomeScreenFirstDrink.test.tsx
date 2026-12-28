/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) and flag names are dictated by their modules */

/**
 * What Home shows an account with no sessions: the first drinks with
 * `FIRST_RUN_SETUP` on, the welcome text with it off, and neither a list nor a
 * second way to start while a session is live.
 */
import React from 'react';
import {render, screen} from '@testing-library/react-native';
import HomeScreen from '@screens/HomeScreen';
import ONYXKEYS from '@src/ONYXKEYS';

let mockIsEnabled = true;
jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);
jest.mock('@hooks/useFeatureFlag', () => ({
  __esModule: true,
  default: (flag: string) => flag === 'FIRST_RUN_SETUP' && mockIsEnabled,
}));
jest.mock('@hooks/useExperimentExposure', () => ({
  __esModule: true,
  default: jest.fn(),
}));

let mockIsLive = false;
let mockIsLeaving = false;
jest.mock('react-native-onyx', () => ({
  __esModule: true,
  default: {
    connect: jest.fn(),
    connectWithoutView: jest.fn(),
    set: jest.fn(),
    merge: jest.fn(),
  },
  useOnyx: (key: string) => [
    key === 'ongoingSessionData' ? mockIsLive : undefined,
    {status: 'loaded'},
  ],
}));
jest.mock('@hooks/useIsLeavingSession', () => ({
  useIsLeavingLiveSession: () => mockIsLeaving,
}));

let mockSessions: Record<string, unknown> | undefined = {};
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => mockSessions,
}));
let mockIsOffline = false;
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: mockIsOffline}),
}));
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => ({profile: {display_name: 'jane'}}),
}));
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => ({theme: 'dark'}),
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'uid-A'}}}),
}));
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: jest.fn(),
  useIsFocused: () => true,
}));
jest.mock('@hooks/useBottomTabBarHeight', () => ({
  __esModule: true,
  default: () => 0,
}));
jest.mock('@hooks/useDrinkingSessionsFetch', () => ({
  __esModule: true,
  default: () => ({isFetchingOlderMonths: false}),
}));
jest.mock('@hooks/useHomeStats', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useLastSession', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useScrollToTopOnTabPress', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));

jest.mock('@navigation/Navigation', () => ({__esModule: true, default: {}}));
jest.mock('@userActions/User', () => ({syncUserStatus: jest.fn()}));
jest.mock('@userActions/DrinkingSession', () => ({
  syncLocalLiveSessionData: jest.fn(),
}));
jest.mock('@userActions/App', () => ({}));
jest.mock('@userActions/Session', () => ({setHasCheckedAutoLogin: jest.fn()}));
jest.mock('@userActions/Timing', () => ({
  __esModule: true,
  default: {end: jest.fn()},
}));

/** Stands in for a part of Home that this test only has to find, or not. */
function mockPart(testID?: string) {
  const {View} = require('react-native') as {
    View: React.ComponentType<{testID: string}>;
  };
  return {
    __esModule: true,
    default: () => (testID ? <View testID={testID} /> : null),
  };
}
type ParentProps = {children?: React.ReactNode};
function mockParent() {
  return {__esModule: true, default: ({children}: ParentProps) => children};
}
jest.mock('@components/ScreenWrapper', () => mockParent());
jest.mock('@components/ScrollView', () => mockParent());
jest.mock('@components/FirstDrinkList', () => mockPart('first-drinks'));
jest.mock('@components/LiveSessionCard', () => mockPart('live-card'));
jest.mock('@components/StartSessionButtonAndPopover', () =>
  mockPart('plus-button'),
);
jest.mock('@components/NoSessionsInfo', () => {
  const {Text} = require('react-native') as {
    Text: React.ComponentType<ParentProps>;
  };
  return {
    __esModule: true,
    default: ({title}: {title?: string}) => <Text>{title ?? 'welcome'}</Text>,
  };
});
jest.mock('@components/SessionsCalendar', () => mockPart('calendar'));
jest.mock('@components/Button', () => mockPart());
jest.mock('@components/Text', () => mockPart());
jest.mock('@components/ProfileImage', () => mockPart());
jest.mock('@components/SupporterBadge', () => ({
  SupporterBadgeForUser: () => null,
}));
jest.mock('@components/NotificationCenter/NotificationBell', () => mockPart());
jest.mock('@components/OfflineIndicator', () => mockPart());
jest.mock('@components/Items/MonthlyOverviewCard', () => ({
  ...mockPart(),
  MonthlyOverviewCardSkeleton: () => null,
}));
jest.mock('@components/Info/HomeBanner', () => ({
  ...mockPart(),
  HomeBannerSkeleton: () => null,
}));
jest.mock('@components/SessionsCalendar/SessionsCalendarCompactSkeleton', () =>
  mockPart('calendar-skeleton'),
);
jest.mock('@components/TipJarPromptCard', () => mockPart());
jest.mock('@components/PlusAds/HomeTouchArea', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/PlusAds/PlusHomeCard', () => mockPart());
jest.mock('@components/FullscreenLoadingIndicator', () => mockPart());
jest.mock('@components/SessionInvitesCard', () => mockPart());
jest.mock('@components/Nearby/NearbyCard', () => mockPart());
jest.mock('@components/Nearby/NearbyHomeLine', () => mockPart());
jest.mock('@components/LateDrinksCard', () => mockPart());
jest.mock('@components/FriendSuggestions/FriendSuggestionsSection', () =>
  mockPart(),
);
jest.mock('@components/SessionFeed', () => mockPart());
jest.mock('@components/FeedIntro', () => mockPart());
jest.mock('@screens/HomeScreenSkeleton', () => mockPart());

function show() {
  const Screen = HomeScreen as unknown as React.ComponentType;
  render(<Screen />);
}

beforeEach(() => {
  mockIsEnabled = true;
  mockIsLive = false;
  mockIsLeaving = false;
  mockSessions = {};
  mockIsOffline = false;
});

it('reads the live session under the key the mock answers', () => {
  expect(ONYXKEYS.ONGOING_SESSION_DATA).toBe('ongoingSessionData');
});

it('offers the first drinks, and keeps the plus button', () => {
  show();
  expect(screen.getByTestId('first-drinks')).toBeTruthy();
  expect(screen.getByTestId('plus-button')).toBeTruthy();
  expect(screen.queryByText('welcome')).toBeNull();
});

it('keeps the welcome text while the flag is off', () => {
  mockIsEnabled = false;
  show();
  expect(screen.getByText('welcome')).toBeTruthy();
  expect(screen.queryByTestId('first-drinks')).toBeNull();
});

it('shows only the live card while a session is live', () => {
  mockIsLive = true;
  show();
  expect(screen.getByTestId('live-card')).toBeTruthy();
  expect(screen.queryByTestId('first-drinks')).toBeNull();
  expect(screen.queryByText('welcome')).toBeNull();
});

it('offers them again once the user is leaving the live session', () => {
  mockIsLive = true;
  mockIsLeaving = true;
  show();
  expect(screen.queryByTestId('live-card')).toBeNull();
  expect(screen.getByTestId('first-drinks')).toBeTruthy();
});

it.each([
  ['are still loading', false, 'calendar-skeleton'],
  ['can’t be loaded offline', true, undefined],
])(
  'offers nothing when the sessions %s',
  (_case, isOffline, expectedTestID) => {
    mockSessions = undefined;
    mockIsOffline = isOffline;
    show();
    expect(screen.queryByTestId('first-drinks')).toBeNull();
    if (expectedTestID) {
      expect(screen.getByTestId(expectedTestID)).toBeTruthy();
    } else {
      expect(screen.getByText('homeScreen.offlineNoData.title')).toBeTruthy();
    }
  },
);

it('offers nothing to somebody who has sessions', () => {
  mockSessions = {s1: {id: 's1', start_time: 1, end_time: 2}};
  show();
  expect(screen.getByTestId('calendar')).toBeTruthy();
  expect(screen.queryByTestId('first-drinks')).toBeNull();
});
