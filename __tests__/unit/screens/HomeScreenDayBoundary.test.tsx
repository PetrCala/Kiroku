/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds the live session directly */

/**
 * What Home tells the popup about the start of the day (docs/day-boundary.md),
 * and that there is nothing of it with the flag off. When it opens is in
 * `isDayBoundaryIntroDue.test`, and the popup itself in `DayBoundaryIntro.test`.
 */
import {act, cleanup, render} from '@testing-library/react-native';
import React from 'react';
import Onyx from 'react-native-onyx';
import type DayBoundaryIntro from '@components/DayBoundary/DayBoundaryIntro';
import HomeScreen from '@screens/HomeScreen';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession} from '@src/types/onyx';

jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

type IntroProps = React.ComponentProps<typeof DayBoundaryIntro>;
const mockIntro = jest.fn<null, [IntroProps]>(() => null);
jest.mock('@components/DayBoundary/DayBoundaryIntro', () => ({
  __esModule: true,
  default: (props: IntroProps) => mockIntro(props),
}));

function mockNothing() {
  return {__esModule: true, default: () => null};
}
function mockPassThrough() {
  return {
    __esModule: true,
    default: ({children}: {children: React.ReactNode}) => children,
  };
}
jest.mock('@components/ScreenWrapper', () => mockPassThrough());
jest.mock('@components/ScrollView', () => mockPassThrough());
jest.mock('@components/Button', () => mockNothing());
jest.mock('@components/FeedIntro', () => mockNothing());
jest.mock('@components/FullscreenLoadingIndicator', () => mockNothing());
jest.mock('@components/Info/HomeBanner', () => ({
  __esModule: true,
  default: () => null,
  HomeBannerSkeleton: () => null,
}));
jest.mock('@components/Items/MonthlyOverviewCard', () => ({
  __esModule: true,
  default: () => null,
  MonthlyOverviewCardSkeleton: () => null,
}));
jest.mock('@components/LateDrinksCard', () => mockNothing());
jest.mock('@components/LiveSessionCard', () => mockNothing());
jest.mock('@components/NoSessionsInfo', () => mockNothing());
jest.mock('@components/NotificationCenter/NotificationBell', () =>
  mockNothing(),
);
jest.mock('@components/OfflineIndicator', () => mockNothing());
jest.mock('@components/ProfileImage', () => mockNothing());
jest.mock('@components/FriendSuggestions/FriendSuggestionsSection', () =>
  mockNothing(),
);
jest.mock('@components/SessionFeed', () => mockNothing());
jest.mock('@components/SessionInvitesCard', () => mockNothing());
jest.mock('@components/SessionsCalendar', () => mockNothing());
jest.mock('@components/SessionsCalendar/SessionsCalendarCompactSkeleton', () =>
  mockNothing(),
);
jest.mock('@components/StartSessionButtonAndPopover', () => mockNothing());
jest.mock('@components/SupporterBadge', () => ({
  SupporterBadgeForUser: () => null,
}));
jest.mock('@components/Text', () => mockNothing());
jest.mock('@components/TipJarPromptCard', () => mockNothing());
jest.mock('@screens/HomeScreenSkeleton', () => mockNothing());

jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'me'}}}),
}));
let mockIsFocused = true;
jest.mock('@react-navigation/native', () => ({
  useIsFocused: () => mockIsFocused,
  useFocusEffect: () => undefined,
}));
jest.mock('@navigation/Navigation', () => mockNothing());
jest.mock('@userActions/App', () => ({}));
jest.mock('@userActions/DrinkingSession', () => ({
  syncLocalLiveSessionData: () => undefined,
}));
jest.mock('@userActions/Session', () => ({
  setHasCheckedAutoLogin: () => undefined,
}));
jest.mock('@userActions/Timing', () => ({
  __esModule: true,
  default: {end: () => undefined},
}));
jest.mock('@userActions/User', () => ({syncUserStatus: () => undefined}));

let mockFlags: Record<string, boolean> = {};
let mockPreferences: Record<string, unknown> | undefined;
let mockSessions: Record<string, unknown> | undefined;
let mockUserData: {profile?: {display_name: string}} = {};
jest.mock('@hooks/useFeatureFlag', () => ({
  __esModule: true,
  default: (flag: string) => !!mockFlags[flag],
}));
jest.mock('@hooks/useExperimentExposure', () => mockNothing());
jest.mock('@hooks/useBottomTabBarHeight', () => ({
  __esModule: true,
  default: () => 0,
}));
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => mockUserData,
}));
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => mockSessions,
}));
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => mockPreferences,
}));
jest.mock('@hooks/useDrinkingSessionsFetch', () => ({
  __esModule: true,
  default: () => ({isFetchingOlderMonths: false}),
}));
jest.mock('@hooks/useHomeStats', () => mockNothing());
jest.mock('@hooks/useIsLeavingSession', () => ({
  useIsLeavingLiveSession: () => false,
}));
jest.mock('@hooks/useLastSession', () => mockNothing());
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: false}),
}));
jest.mock('@hooks/useScrollToTopOnTabPress', () => mockNothing());
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => ({}),
}));

/** What the popup was last told, or undefined when it isn't there. */
async function renderHome(
  liveSession?: Partial<DrinkingSession>,
  loadingText?: string,
) {
  cleanup();
  await Onyx.clear();
  if (liveSession) {
    await Onyx.merge(ONYXKEYS.ONGOING_SESSION_DATA, liveSession);
  }
  if (loadingText) {
    await Onyx.set(ONYXKEYS.APP_LOADING_TEXT, loadingText);
  }
  const props = {
    route: {params: undefined},
    navigation: {},
  } as unknown as React.ComponentProps<typeof HomeScreen>;
  // eslint-disable-next-line react/jsx-props-no-spreading
  render(<HomeScreen {...props} />);
  await act(async () => {});
  return mockIntro.mock.lastCall?.at(0);
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(() => {
  jest.clearAllMocks();
  mockFlags = {DAY_BOUNDARY: true, SESSION_FEED: true};
  mockPreferences = {feed_intro_seen_at: 1000};
  mockSessions = {s1: {start_time: 1000}};
  mockIsFocused = true;
  mockUserData = {profile: {display_name: 'Me'}};
});

it('has nothing of it with the flag off', async () => {
  mockFlags = {SESSION_FEED: true};
  expect(await renderHome()).toBeUndefined();
  expect(mockIntro).not.toHaveBeenCalled();
});

it('gives it the user’s own data and a free Home', async () => {
  expect(await renderHome()).toEqual({
    userID: 'me',
    preferences: mockPreferences,
    sessions: mockSessions,
    isHomeFocused: true,
    isHomeReady: true,
    isSessionOngoing: false,
    isFeedIntroDue: false,
  });
});

it('is not ready before the first session or without data', async () => {
  mockSessions = {};
  expect((await renderHome())?.isHomeReady).toBe(false);
  mockSessions = undefined;
  expect((await renderHome())?.isHomeReady).toBe(false);
});

it('is not ready under the loading overlay or without a profile', async () => {
  expect((await renderHome(undefined, 'Saving'))?.isHomeReady).toBe(false);
  mockUserData = {};
  expect((await renderHome())?.isHomeReady).toBe(false);
});

it('says when something else comes first', async () => {
  expect((await renderHome({ongoing: true}))?.isSessionOngoing).toBe(true);

  mockIsFocused = false;
  expect((await renderHome())?.isHomeFocused).toBe(false);

  mockPreferences = {};
  expect((await renderHome())?.isFeedIntroDue).toBe(true);
});
