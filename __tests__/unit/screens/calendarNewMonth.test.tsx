/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- one test stores what an older version did */

/**
 * The month that Home and a profile are on: the one of the card, of the compact
 * calendar and of its name. When a new month begins while they're open on the
 * current one, they stay on the current one.
 */
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react-native';
import {format} from 'date-fns';
import React from 'react';
import type {DateData} from 'react-native-calendars';
import Onyx from 'react-native-onyx';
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
const mockNavigation = {
  isFocused: () => mockIsFocused,
  addListener: () => () => undefined,
};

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
  const {default: SessionsCalendar} = jest.requireActual<{
    default: React.ComponentType<CalendarProps>;
  }>('@components/SessionsCalendar');
  return {
    __esModule: true,
    default: memo((props: CalendarProps) => {
      mockDrawn.push(props);
      // eslint-disable-next-line react/jsx-props-no-spreading
      return <SessionsCalendar {...props} />;
    }),
  };
});
jest.mock('@components/PeriodHeader', () => {
  const {Pressable, Text} = jest.requireActual<{
    Pressable: React.ElementType;
    Text: React.ElementType;
  }>('react-native');
  type HeaderProps = {
    label: string;
    onPrevious: () => void;
    onNext: () => void;
  };
  return {
    __esModule: true,
    default: ({label, onPrevious, onNext}: HeaderProps) => (
      <>
        <Text testID="name">{label}</Text>
        <Pressable
          accessibilityRole="button"
          testID="previous"
          onPress={onPrevious}
        />
        <Pressable accessibilityRole="button" testID="next" onPress={onNext} />
      </>
    ),
  };
});
jest.mock('react-native-gesture-handler', () => {
  const pan = {
    activeOffsetX: () => pan,
    failOffsetY: () => pan,
    onEnd: () => pan,
  };
  return {
    Gesture: {Pan: () => pan},
    GestureDetector: ({children}: {children: React.ReactNode}) => children,
  };
});
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  runOnJS: (callback: unknown) => callback,
}));
jest.mock('@components/SkeletonHandover', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/Pressable', () => ({
  __esModule: true,
  PressableWithFeedback: () => null,
}));
jest.mock('@components/SessionsCalendar/DayDrillDownSheet', () =>
  mockNothing(),
);
jest.mock('@components/SessionsCalendar/DayOverviewListView', () =>
  mockNothing(),
);
jest.mock('@components/SessionsCalendar/SessionsCalendarWeekListView', () =>
  mockNothing(),
);
jest.mock('@hooks/useResolvedPalette', () => mockValue({green: '#00ff00'}));
jest.mock('@hooks/useStartEditSessionForDate', () => mockNothing());
jest.mock('@hooks/useThemePreference', () => mockValue('dark'));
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
  useNavigation: () => mockNavigation,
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
const mockPreferences = {units_to_colors: {yellow: 5, orange: 10}};
const mockSessions = {s1: {start_time: 1}};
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
jest.mock('@hooks/useScrollToTopOnTabPress', () => mockNothing());

jest.mock('@components/ScreenWrapper', () => mockPassThrough());
jest.mock('@components/ScrollView', () => mockPassThrough());
jest.mock('@components/Button', () => mockNothing());
jest.mock('@components/FriendSuggestions/FriendSuggestionsSection', () =>
  mockNothing(),
);
jest.mock('@components/Social/AddFriendButton', () => mockNothing());
jest.mock('@components/FeedIntro', () => mockNothing());
// The profile's list of sessions, which the feed flag is off for here.
jest.mock('@components/SessionFeed/ProfileSessionFeed', () => mockNothing());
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
jest.mock('@components/LateDrinksCard', () => mockNothing());
jest.mock('@components/LiveSessionCard', () => mockNothing());
jest.mock('@components/ManageFriendPopover', () => mockNothing());
jest.mock('@components/Nearby/NearbyCard', () => mockNothing());
jest.mock('@components/Nearby/NearbyHomeLine', () => mockNothing());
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

/** The month that the card and the calendar are both on, and that is named. */
function month(): string {
  const {dateString, year, month: number} = calendar().visibleDate;
  const shown = dateString.slice(0, 7);
  expect(screen.getByTestId('card').props.children).toBe(shown);
  expect(screen.getByTestId('name').props.children).toBe(
    format(new Date(year, number - 1), 'MMM yyyy'),
  );
  return shown;
}

/** The person scrolls an enlarged calendar or a day overview to this day. */
async function scrollTo(day: string) {
  App.setLastViewedCalendarDate(ME, day as DateString);
  await pass(100);
}

async function page(to: 'previous' | 'next') {
  fireEvent.press(screen.getByTestId(to));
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
    await page('previous');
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
    await page('previous');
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
    await page('previous');
    expect(month()).toBe(DECEMBER);
  });

  it('goes to a day that was stored without saying it was current', async () => {
    const {setFocused} = await open();
    await page('previous');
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

describe.each([
  {place: 'Home', Place: Home},
  {place: 'a profile', Place: OwnProfile},
])('the name of the month on $place', ({Place}) => {
  const originalZone = process.env.TZ;
  afterEach(() => {
    process.env.TZ = originalZone;
  });

  const name = () => screen.getByTestId('name').props.children as string;

  describe.each(['America/Los_Angeles', 'Europe/Prague', 'Pacific/Kiritimati'])(
    'in %s',
    zone => {
      it.each([1, 15, 31])('is right on day %d', async day => {
        process.env.TZ = zone;
        jest.setSystemTime(new Date(2026, 11, day, 20));
        render(<Place />);
        await pass(100);
        expect(name()).toBe('Dec 2026');
        await page('previous');
        expect(name()).toBe('Nov 2026');
        await page('previous');
        expect(name()).toBe('Oct 2026');
        await page('next');
        expect(name()).toBe('Nov 2026');
        await page('next');
        expect(name()).toBe('Dec 2026');
      });

      it.each(['2026-11-01', '2026-11-15', '2026-11-30'])(
        'is right after %s was looked at',
        async day => {
          process.env.TZ = zone;
          jest.setSystemTime(new Date(2026, 11, 15, 20));
          render(<Place />);
          await scrollTo(day);
          expect(name()).toBe('Nov 2026');
          await page('next');
          expect(name()).toBe('Dec 2026');
          await page('previous');
          expect(name()).toBe('Nov 2026');
        },
      );
    },
  );
});
