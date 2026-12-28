/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds the live session directly */

/**
 * When Home has a place for "People you may know", with the feed and without it
 * (docs/friend-suggestions.md, 4). What's drawn there is in
 * `FriendSuggestionsSection.test` and `SessionFeed.test`.
 */
import {act, render} from '@testing-library/react-native';
import React from 'react';
import Onyx from 'react-native-onyx';
import HomeScreen from '@screens/HomeScreen';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession} from '@src/types/onyx';

jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

type Place = {userID: string; isAllowed: boolean};
const mockFeed = jest.fn<null, [Place]>(() => null);
const mockSection = jest.fn<null, [Place]>(() => null);
jest.mock('@components/SessionFeed', () => ({
  __esModule: true,
  default: ({
    userID,
    areSuggestionsAllowed,
  }: {
    userID: string;
    areSuggestionsAllowed: boolean;
  }) => mockFeed({userID, isAllowed: areSuggestionsAllowed}),
}));
jest.mock('@components/FriendSuggestions/FriendSuggestionsSection', () => ({
  __esModule: true,
  default: ({userID, isAllowed}: Place) => mockSection({userID, isAllowed}),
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
jest.mock('@components/FirstDrinkList', () => mockNothing());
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
jest.mock('@components/Nearby/NearbyCard', () => mockNothing());
jest.mock('@components/Nearby/NearbyHomeLine', () => mockNothing());
jest.mock('@components/NoSessionsInfo', () => mockNothing());
jest.mock('@components/NotificationCenter/NotificationBell', () =>
  mockNothing(),
);
jest.mock('@components/OfflineIndicator', () => mockNothing());
jest.mock('@components/PlusAds/HomeTouchArea', () => mockPassThrough());
jest.mock('@components/PlusAds/PlusHomeCard', () => mockNothing());
jest.mock('@components/ProfileImage', () => mockNothing());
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
jest.mock('@react-navigation/native', () => ({
  useIsFocused: () => true,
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
  default: () => ({profile: {display_name: 'Me'}}),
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

const FEED_SEEN = {feed_intro_seen_at: 1000};
const NOT_SEEN = {};

/** Where Home puts the row, and whether it may be there. */
async function renderHome(liveSession?: Partial<DrinkingSession>) {
  await Onyx.clear();
  if (liveSession) {
    await Onyx.merge(ONYXKEYS.ONGOING_SESSION_DATA, liveSession);
  }
  const props = {
    route: {params: undefined},
    navigation: {},
  } as unknown as React.ComponentProps<typeof HomeScreen>;
  // eslint-disable-next-line react/jsx-props-no-spreading
  render(<HomeScreen {...props} />);
  await act(async () => {});
  return {
    feed: mockFeed.mock.lastCall?.at(0),
    section: mockSection.mock.lastCall?.at(0),
  };
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(() => {
  jest.clearAllMocks();
  mockFlags = {FRIEND_SUGGESTIONS: true, SESSION_FEED: true};
  mockPreferences = FEED_SEEN;
  mockSessions = {s1: {start_time: 1000}};
});

it('gives the feed the row, and only the feed', async () => {
  expect(await renderHome()).toEqual({
    feed: {userID: 'me', isAllowed: true},
    section: undefined,
  });
});

it('puts the row under the calendar without the feed', async () => {
  mockFlags = {FRIEND_SUGGESTIONS: true};
  mockPreferences = NOT_SEEN;
  expect(await renderHome()).toEqual({
    feed: undefined,
    section: {userID: 'me', isAllowed: true},
  });
});

describe.each([{SESSION_FEED: true}, {SESSION_FEED: false}])(
  'with %p there is no place for it',
  feedFlag => {
    beforeEach(() => {
      mockFlags = {FRIEND_SUGGESTIONS: true, ...feedFlag};
    });
    const expectNoPlace = async (liveSession?: Partial<DrinkingSession>) => {
      const {feed, section} = await renderHome(liveSession);
      expect((feed ?? section)?.isAllowed).toBe(false);
    };

    it('with the flag off', async () => {
      mockFlags = {...feedFlag};
      await expectNoPlace();
    });

    it('while a session is live', () => expectNoPlace({ongoing: true}));

    it('before the first session', () => {
      mockSessions = {};
      return expectNoPlace();
    });

    it('while Home is loading', () => {
      mockSessions = undefined;
      return expectNoPlace();
    });
  },
);

it('waits for the feed’s one-time screen', async () => {
  mockPreferences = NOT_SEEN;
  expect((await renderHome()).section?.isAllowed).toBe(false);
});
