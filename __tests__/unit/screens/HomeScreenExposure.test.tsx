/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds the global config directly, the way app open delivers it */

/**
 * Home is where the session feed's two groups first differ, and where the
 * experiment that changes nothing is counted (docs/experiments.md §2.4). So does
 * Kiroku Plus once it's tried out: its ads, or the tip jar's card. All of them
 * have to be counted in both groups: one that's missing, or only counted where
 * the new thing is drawn, spoils the result and shows nowhere else.
 */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import Onyx from 'react-native-onyx';
import * as FeatureFlags from '@libs/FeatureFlags';
import * as HomeLook from '@libs/Plus/homeLook';
import HomeScreen from '@screens/HomeScreen';
import ONYXKEYS from '@src/ONYXKEYS';
import type Experiment from '@src/types/onyx/Experiment';

jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);
// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

const ACCOUNT = 'AbCdEfGhIjKlMnOpQrStUvWxYz01';

const mockLogOnce = jest.fn<void, [string, string, unknown]>();
jest.mock('@libs/ProductEvents/EventBuffer', () => ({
  isOn: () => true,
  subscribe: () => () => undefined,
  logOnce: (...args: [string, string, unknown]) => mockLogOnce(...args),
}));

const mockSessionFeed = jest.fn(() => null);
jest.mock('@components/SessionFeed', () => ({
  __esModule: true,
  default: () => mockSessionFeed(),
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
jest.mock('@components/FriendSuggestions/FriendSuggestionsSection', () =>
  mockNothing(),
);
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
  useFirebase: () => ({
    auth: {currentUser: {uid: 'AbCdEfGhIjKlMnOpQrStUvWxYz01'}},
  }),
}));
let mockIsInFront = true;
const mockNavigation = {
  isFocused: () => mockIsInFront,
  addListener: () => () => undefined,
};
jest.mock('@react-navigation/native', () => ({
  useIsFocused: () => mockIsInFront,
  useNavigation: () => mockNavigation,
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

jest.mock('@hooks/useBottomTabBarHeight', () => ({
  __esModule: true,
  default: () => 0,
}));
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => mockNothing());
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => undefined,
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

type ScreenProps = React.ComponentProps<typeof HomeScreen>;

function experiment(id: string, treatment: number): Experiment {
  return {
    id,
    status: 'running',
    treatment,
    min_version: '1.0.0',
    started_at: 1_800_000_000_000,
    planned_end_at: 1_802_000_000_000,
    steps: [{at: 1_800_000_000_000, treatment}],
  };
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(() => {
  mockIsInFront = true;
  mockLogOnce.mockClear();
  mockSessionFeed.mockClear();
});

afterEach(() => {
  act(() => FeatureFlags.setAccountID(null));
});

/**
 * Home for an account, with the feed and the check at these shares. Kiroku Plus
 * is only tried out when it's given one.
 */
async function renderHome(
  feed: number,
  check: number,
  plus?: Record<string, Experiment>,
) {
  FeatureFlags.setAccountID(ACCOUNT);
  await Onyx.set(ONYXKEYS.CONFIG, {
    app_settings: {},
    maintenance: {maintenance_mode: false},
    feature_flags: {EXPERIMENTS: true},
    experiments: {
      SESSION_FEED: experiment('feed_1', feed),
      AA_CHECK: experiment('check_1', check),
      ...plus,
    },
  });
  const getHome = () => {
    const props = {
      route: {params: undefined},
      navigation: {},
    } as unknown as ScreenProps;
    // eslint-disable-next-line react/jsx-props-no-spreading
    return <HomeScreen {...props} />;
  };
  const {rerender} = render(getHome());
  await act(async () => {});
  return {rerender: () => rerender(getHome())};
}

// Home stays mounted under every other tab, with nobody looking at it.
it('counts nobody until Home is in front', async () => {
  mockIsInFront = false;
  const {rerender} = await renderHome(100, 100);
  rerender();
  expect(mockSessionFeed).toHaveBeenCalled();
  expect(mockLogOnce).not.toHaveBeenCalled();

  mockIsInFront = true;
  rerender();
  expect(mockLogOnce).toHaveBeenCalledTimes(2);
});

it.each([
  {feed: 100, check: 0, isFeedDrawn: true},
  {feed: 0, check: 100, isFeedDrawn: false},
])(
  'Home counts both experiments with the feed at $feed',
  async ({feed, check, isFeedDrawn}) => {
    await renderHome(feed, check);

    expect(mockSessionFeed.mock.calls.length > 0).toBe(isFeedDrawn);
    const logged = mockLogOnce.mock.calls.map(([, name, what]) => [name, what]);
    expect(logged).toEqual([
      [
        'experiment_exposed',
        {
          flag: 'SESSION_FEED',
          experiment: 'feed_1',
          group: feed ? 'treatment' : 'control',
        },
      ],
      [
        'experiment_exposed',
        {
          flag: 'AA_CHECK',
          experiment: 'check_1',
          group: check ? 'treatment' : 'control',
        },
      ],
    ]);
  },
);

it.each([
  {flag: 'KIROKU_PLUS', plus: 100, group: 'treatment'},
  {flag: 'KIROKU_PLUS', plus: 0, group: 'control'},
  {flag: 'KIROKU_PLUS_B', plus: 100, group: 'treatment'},
  {flag: 'KIROKU_PLUS_B', plus: 0, group: 'control'},
])('Home counts $flag in the $group group', async ({flag, plus, group}) => {
  await renderHome(0, 0, {[flag]: experiment('plus_1', plus)});
  expect(mockLogOnce).toHaveBeenCalledWith(
    expect.anything(),
    'experiment_exposed',
    {flag, experiment: 'plus_1', group},
  );
});

// So that no page of ours opens over somebody who has begun to do something.
it('hears of every touch on Home, and takes none', async () => {
  const touchHome = jest.spyOn(HomeLook, 'touchHome');
  await renderHome(100, 100);
  expect(fireEvent(screen.root, 'startShouldSetResponderCapture')).toBe(false);
  expect(touchHome).toHaveBeenCalledTimes(1);
});
