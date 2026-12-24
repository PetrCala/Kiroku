/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- one test stores what an older version did */

/**
 * Home and a profile that are still open when a new month begins. The month
 * card and the compact calendar were on the current month, so they stay on it.
 */
import {act, cleanup, render, screen} from '@testing-library/react-native';
import React from 'react';
import type {DateData} from 'react-native-calendars';
import Onyx from 'react-native-onyx';
import {getPreviousMonth} from '@libs/DataHandling';
import HomeScreen from '@screens/HomeScreen';
import ProfileScreen from '@screens/Profile/ProfileScreen';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DateString} from '@src/types/onyx/OnyxCommon';
import * as App from '@userActions/App';

const ME = 'me';
const DECEMBER = '2026-12';
const JANUARY = '2027-01';
const EVENING = new Date(2026, 11, 30, 20);
const AFTER_MIDNIGHT = new Date(2027, 0, 1, 0, 0, 1);

type CalendarProps = {
  visibleDate: DateData;
  onDateChange: (date: DateData) => void;
};

let mockIsFocused = true;

/** What the calendar was drawn with, first to last. */
const mockDrawn: CalendarProps[] = [];

function mockNothing() {
  return {__esModule: true, default: () => null};
}
function mockPassThrough() {
  return {
    __esModule: true,
    default: ({children}: {children: React.ReactNode}) => children,
  };
}
function mockValue(value: unknown) {
  return {__esModule: true, default: () => value};
}

jest.mock('@components/SessionsCalendar', () => {
  const {memo} = jest.requireActual<typeof React>('react');
  return {
    __esModule: true,
    default: memo((props: CalendarProps) => {
      mockDrawn.push(props);
      return null;
    }),
  };
});
// The card says which month its numbers are of.
jest.mock('@hooks/useHomeStats', () => ({
  __esModule: true,
  default: ({dateString}: DateData) => dateString.slice(0, 7),
}));
jest.mock('@hooks/useUserMonthlyStats', () => ({
  __esModule: true,
  default: ({visibleDate}: CalendarProps) => visibleDate.dateString.slice(0, 7),
}));
jest.mock('@components/Items/MonthlyOverviewCard', () => {
  const {Text} = jest.requireActual<{Text: React.ElementType}>('react-native');
  return {
    __esModule: true,
    default: ({stats}: {stats: string}) => <Text testID="card">{stats}</Text>,
    MonthlyOverviewCardSkeleton: () => null,
  };
});

jest.mock('@react-navigation/native', () => ({
  __esModule: true,
  useIsFocused: () => mockIsFocused,
  useFocusEffect: () => undefined,
}));
jest.mock('@context/global/FirebaseContext', () => {
  const auth = {currentUser: {uid: 'me'}};
  return {__esModule: true, useFirebase: () => ({auth})};
});
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  __esModule: true,
  getFirebaseAuth: () => ({currentUser: {uid: 'me'}}),
}));
jest.mock('@libs/API', () => ({
  __esModule: true,
  makeRequestWithSideEffects: jest.fn(),
  write: jest.fn(),
}));
jest.mock('@libs/Navigation/Navigation', () => mockNothing());
jest.mock('@navigation/Navigation', () => mockNothing());
jest.mock('@userActions/DrinkingSession', () => ({
  syncLocalLiveSessionData: () => undefined,
}));
jest.mock('@userActions/Profile', () => ({}));
jest.mock('@userActions/Session', () => ({
  setHasCheckedAutoLogin: () => undefined,
}));
jest.mock('@userActions/Timing', () => ({
  __esModule: true,
  default: {end: () => undefined},
}));
jest.mock('@userActions/User', () => ({syncUserStatus: () => undefined}));

const mockUser = {profile: {display_name: 'Me'}, earliest_session_at: 1};
const mockPreferences = {};
const mockSessions = {s1: {}};
jest.mock('@hooks/useBottomTabBarHeight', () => mockValue(0));
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => mockUser,
}));
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => mockSessions,
}));
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => mockPreferences,
}));
jest.mock('@hooks/useDrinkingSessionsFetch', () =>
  mockValue({isFetchingOlderMonths: false, isLoading: false}),
);
jest.mock('@hooks/useExperimentExposure', () => mockNothing());
jest.mock('@hooks/useFeatureFlag', () => mockValue(false));
jest.mock('@hooks/useFriendPreferences', () => ({
  __esModule: true,
  default: () => ({preferences: mockPreferences, isLoading: false}),
}));
jest.mock('@hooks/useFriendProfile', () => ({
  __esModule: true,
  default: () => ({userData: mockUser, isLoading: false}),
}));
jest.mock('@hooks/useIsLeavingSession', () => ({
  useIsLeavingLiveSession: () => false,
}));
jest.mock('@hooks/useLastSession', () => mockNothing());
jest.mock('@hooks/useLocalize', () => {
  const translate = (key: string) => key;
  return {__esModule: true, default: () => ({translate})};
});
jest.mock('@hooks/useNetwork', () => mockValue({isOffline: false}));
jest.mock('@hooks/useReadyAfterScreenTransition', () =>
  mockValue({isReady: true, onEntryTransitionEnd: () => undefined}),
);

jest.mock('@components/ScreenWrapper', () => mockPassThrough());
jest.mock('@components/ScrollView', () => mockPassThrough());
jest.mock('@components/Button', () => mockNothing());
jest.mock('@components/FeedIntro', () => mockNothing());
jest.mock('@components/FlexibleLoadingIndicator', () => mockNothing());
jest.mock('@components/FullscreenLoadingIndicator', () => mockNothing());
jest.mock('@components/HeaderWithBackButton', () => mockNothing());
jest.mock('@components/Icon', () => mockNothing());
jest.mock('@components/Icon/KirokuIcons', () => ({__esModule: true}));
jest.mock('@components/Info/HomeBanner', () => ({
  __esModule: true,
  default: () => null,
  HomeBannerSkeleton: () => null,
}));
jest.mock('@components/LiveSessionCard', () => mockNothing());
jest.mock('@components/ManageFriendPopover', () => mockNothing());
jest.mock('@components/NoSessionsInfo', () => mockNothing());
jest.mock('@components/NotificationCenter/NotificationBell', () =>
  mockNothing(),
);
jest.mock('@components/OfflineIndicator', () => mockNothing());
jest.mock('@components/ProfileImage', () => mockNothing());
jest.mock('@components/SessionFeed', () => mockNothing());
jest.mock('@components/SessionInvitesCard', () => mockNothing());
jest.mock('@components/SessionsCalendar/SessionsCalendarCompactSkeleton', () =>
  mockNothing(),
);
jest.mock('@components/Social/FriendPrivacyStatus', () => mockNothing());
jest.mock('@components/Social/FriendRequestAnswer', () => mockNothing());
jest.mock('@components/Social/ProfileOverview', () => mockNothing());
jest.mock('@components/StartSessionButtonAndPopover', () => mockNothing());
jest.mock('@components/SupporterBadge', () => ({
  SupporterBadgeForUser: () => null,
}));
jest.mock('@components/Text', () => mockNothing());
jest.mock('@components/TipJarPromptCard', () => mockNothing());
jest.mock('@screens/HomeScreenSkeleton', () => mockNothing());

const routeProps = {route: {params: {userID: ME}}, navigation: {}};

function Home() {
  const props = routeProps as unknown as React.ComponentProps<
    typeof HomeScreen
  >;
  // eslint-disable-next-line react/jsx-props-no-spreading
  return <HomeScreen {...props} />;
}

function OwnProfile() {
  const props = routeProps as unknown as React.ComponentProps<
    typeof ProfileScreen
  >;
  // eslint-disable-next-line react/jsx-props-no-spreading
  return <ProfileScreen {...props} />;
}

/** Moves the clock and lets every timer due by then run. */
const pass = (ms: number) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
const passUntil = (time: Date) => pass(time.getTime() - Date.now());

const calendar = () => mockDrawn[mockDrawn.length - 1];

/** The month that the card and the calendar are both on. */
function month(): string {
  const shown = calendar().visibleDate.dateString.slice(0, 7);
  expect(screen.getByTestId('card').props.children).toBe(shown);
  return shown;
}

/** The person scrolls an enlarged calendar or a day overview to this day. */
async function scrollTo(day: string) {
  App.setLastViewedCalendarDate(ME, day as DateString);
  await pass(100);
}

async function pageBack() {
  act(() => calendar().onDateChange(getPreviousMonth(calendar().visibleDate)));
  await pass(100);
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  await Onyx.clear();
  mockIsFocused = true;
  mockDrawn.length = 0;
  jest.useFakeTimers({
    now: EVENING,
    // What an async `act` waits on.
    doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate'],
  });
});

afterEach(() => {
  // Not done by itself with more test files in one process, and what's still
  // open would draw along with the next test.
  cleanup();
  jest.useRealTimers();
});

describe.each([
  {place: 'Home', Place: Home},
  {place: 'a profile', Place: OwnProfile},
])('$place, open when a new month begins', ({Place}) => {
  async function open() {
    const {rerender} = render(<Place />);
    await pass(100);
    expect(month()).toBe(DECEMBER);
    return {
      /** Another screen comes over this one, or goes away again. */
      setFocused: (isFocused: boolean) => {
        mockIsFocused = isFocused;
        rerender(<Place />);
      },
    };
  }

  it('moves on to it', async () => {
    await open();
    await passUntil(new Date(2026, 11, 31, 23, 59, 59));
    expect(month()).toBe(DECEMBER);
    mockDrawn.length = 0;
    await passUntil(AFTER_MIDNIGHT);
    expect(month()).toBe(JANUARY);
    // Once, and not the old month again after it.
    expect(mockDrawn).toHaveLength(1);
  });

  it('moves on behind another screen, and draws it only in front', async () => {
    const {setFocused} = await open();
    setFocused(false);
    mockDrawn.length = 0;
    await passUntil(AFTER_MIDNIGHT);
    expect(mockDrawn).toHaveLength(0);
    setFocused(true);
    await pass(100);
    expect(month()).toBe(JANUARY);
    expect(mockDrawn).toHaveLength(1);
  });

  it('moves on from a day of the old month that was last looked at', async () => {
    const {setFocused} = await open();
    setFocused(false);
    await scrollTo('2026-12-12');
    setFocused(true);
    expect(month()).toBe(DECEMBER);
    mockDrawn.length = 0;
    await passUntil(AFTER_MIDNIGHT);
    expect(month()).toBe(JANUARY);
    expect(mockDrawn).toHaveLength(1);
  });

  it('moves on when that day was scrolled to behind it, before midnight', async () => {
    const {setFocused} = await open();
    await pageBack();
    setFocused(false);
    await scrollTo('2026-12-12');
    await passUntil(AFTER_MIDNIGHT);
    mockDrawn.length = 0;
    setFocused(true);
    await pass(100);
    expect(month()).toBe(JANUARY);
    expect(mockDrawn).toHaveLength(1);
  });

  it('stays on an older month that was paged to', async () => {
    await open();
    await pageBack();
    expect(month()).toBe('2026-11');
    await passUntil(AFTER_MIDNIGHT);
    expect(month()).toBe('2026-11');
  });

  it('stays on an older month that was scrolled to', async () => {
    const {setFocused} = await open();
    setFocused(false);
    await scrollTo('2026-10-12');
    await passUntil(AFTER_MIDNIGHT);
    setFocused(true);
    expect(month()).toBe('2026-10');
  });

  it('goes back to the old month with the person, and stays there', async () => {
    const {setFocused} = await open();
    setFocused(false);
    await scrollTo('2026-12-12');
    await passUntil(AFTER_MIDNIGHT);
    // The very day that was looked at before midnight.
    await scrollTo('2026-12-12');
    setFocused(true);
    expect(month()).toBe(DECEMBER);
    await passUntil(new Date(2027, 1, 1, 0, 0, 1));
    expect(month()).toBe(DECEMBER);
  });

  it('shows the new month after its first day was looked at', async () => {
    const {setFocused} = await open();
    await passUntil(AFTER_MIDNIGHT);
    setFocused(false);
    await scrollTo('2027-01-01');
    setFocused(true);
    expect(month()).toBe(JANUARY);
    await pageBack();
    expect(month()).toBe(DECEMBER);
  });

  it('goes to a day that was stored without saying it was current', async () => {
    const {setFocused} = await open();
    await pageBack();
    setFocused(false);
    Onyx.merge(ONYXKEYS.NVP_LAST_VIEWED_CALENDAR_DATE, {
      [ME]: '2026-12-12' as DateString,
    });
    await pass(100);
    setFocused(true);
    expect(month()).toBe(DECEMBER);
  });

  it('draws nothing again on a new day of the same month', async () => {
    await open();
    mockDrawn.length = 0;
    await passUntil(new Date(2026, 11, 31, 0, 0, 1));
    expect(mockDrawn).toHaveLength(0);
  });
});
