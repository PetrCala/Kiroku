/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by their modules */

/**
 * Signing out empties `auth.currentUser` before Firebase tells anybody, so the
 * signed-in screens stay mounted for a moment with no user. A render in that
 * moment must not end on the crash screen.
 *
 * Onyx is the real one: it refuses some changes of a subscription's key, which
 * is one way such a render can crash.
 */
import {act, render, screen} from '@testing-library/react-native';
import React from 'react';
import Onyx from 'react-native-onyx';
import StatsContextProvider from '@components/StatsContextProvider';
import HomeScreen from '@screens/HomeScreen';
import ONYXKEYS from '@src/ONYXKEYS';
import waitForBatchedUpdates from '../utils/waitForBatchedUpdates';

// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

let mockCurrentUser: {uid: string} | null;
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: mockCurrentUser}}),
}));

jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: jest.fn(),
  useIsFocused: () => true,
}));
jest.mock('@navigation/Navigation', () => ({__esModule: true, default: {}}));
jest.mock('@userActions/User', () => ({syncUserStatus: jest.fn()}));
jest.mock('@userActions/DrinkingSession', () => ({
  syncLocalLiveSessionData: jest.fn(),
  openOwnDrinkingSessions: jest.fn(() => Promise.resolve()),
  openFriendDrinkingSessions: jest.fn(() => Promise.resolve()),
}));
jest.mock('@userActions/Calendar', () => ({
  setSessionsCalendarMonthsLoadedForUser: jest.fn(),
}));
jest.mock('@userActions/Statistics', () => ({__esModule: true, default: {}}));
jest.mock('@userActions/App', () => ({}));
jest.mock('@userActions/Session', () => ({setHasCheckedAutoLogin: jest.fn()}));
jest.mock('@userActions/Timing', () => ({
  __esModule: true,
  default: {end: jest.fn()},
}));

jest.mock('@hooks/useFeatureFlag', () => ({
  __esModule: true,
  default: () => false,
}));
jest.mock('@hooks/useExperimentExposure', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useIsLeavingSession', () => ({
  useIsLeavingLiveSession: () => false,
}));
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => undefined,
}));
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => undefined,
}));
jest.mock('@hooks/useHomeStats', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useLastSession', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: false}),
}));
jest.mock('@hooks/useBottomTabBarHeight', () => ({
  __esModule: true,
  default: () => 0,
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

/** Stands in for a part of Home that this test doesn't look at. */
function mockPart() {
  return {__esModule: true, default: () => null};
}
type ParentProps = {children?: React.ReactNode};
function mockParent() {
  return {__esModule: true, default: ({children}: ParentProps) => children};
}
jest.mock('@components/ScreenWrapper', () => mockParent());
jest.mock('@components/ScrollView', () => mockParent());
jest.mock('@components/PlusAds/HomeTouchArea', () => mockParent());
jest.mock('@components/StartSessionButtonAndPopover', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<{testID: string}>;
  };
  return {__esModule: true, default: () => <View testID="plus-button" />};
});
jest.mock('@components/SessionsCalendar', () => mockPart());
jest.mock('@components/SessionsCalendar/SessionsCalendarCompactSkeleton', () =>
  mockPart(),
);
jest.mock('@components/SessionFeed', () => mockPart());
jest.mock('@components/FeedIntro', () => mockPart());
jest.mock('@components/FirstDrinkList', () => mockPart());
jest.mock('@components/NoSessionsInfo', () => mockPart());
jest.mock('@components/LiveSessionCard', () => mockPart());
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
jest.mock('@components/TipJarPromptCard', () => mockPart());
jest.mock('@components/PlusAds/PlusHomeCard', () => mockPart());
jest.mock('@components/FullscreenLoadingIndicator', () => mockPart());
jest.mock('@components/SessionInvitesCard', () => mockPart());
jest.mock('@components/Nearby/NearbyCard', () => mockPart());
jest.mock('@components/Nearby/NearbyHomeLine', () => mockPart());
jest.mock('@components/LateDrinksCard', () => mockPart());
jest.mock('@components/FriendSuggestions/FriendSuggestionsSection', () =>
  mockPart(),
);
jest.mock('@screens/HomeScreenSkeleton', () => mockPart());

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

/** Renders while signed in, then once more after the login has gone. */
async function renderThroughSignOut(element: () => React.ReactElement) {
  mockCurrentUser = {uid: 'uid-A'};
  const view = render(element());
  await act(waitForBatchedUpdates);

  return async () => {
    mockCurrentUser = null;
    view.rerender(element());
    await act(waitForBatchedUpdates);
  };
}

it('shows nothing on Home once the user is gone', async () => {
  const Screen = HomeScreen as unknown as React.ComponentType;
  const signOut = await renderThroughSignOut(() => <Screen />);
  expect(screen.getByTestId('plus-button')).toBeTruthy();

  await signOut();

  expect(screen.queryByTestId('plus-button')).toBeNull();
});

it('keeps the statistics up once the user is gone', async () => {
  const signOut = await renderThroughSignOut(() => (
    <StatsContextProvider>{null}</StatsContextProvider>
  ));

  await expect(signOut()).resolves.toBeUndefined();
});
