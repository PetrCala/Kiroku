/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly, the way the server's updates do */

/**
 * A calendar that is still open when a new day begins, with the real grid for
 * the compact one of Home and the profile. Its host doesn't draw again at
 * midnight, and nothing is logged.
 */
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react-native';
import React, {Profiler} from 'react';
import Onyx from 'react-native-onyx';
import SessionsCalendar from '@components/SessionsCalendar';
import type {CalendarMonthData} from '@components/SessionsCalendar/deriveCalendarMonth';
import {dateToDateData} from '@libs/DataHandling';
import Navigation from '@libs/Navigation/Navigation';
import * as TimezoneUtils from '@libs/TimezoneUtils';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {
  DrinkingSession,
  DrinkingSessionList,
  Preferences,
} from '@src/types/onyx';
import type {DateString} from '@src/types/onyx/OnyxCommon';
import type {SelectedTimezone} from '@src/types/onyx/UserData';
import {navigateToEditSessionScreen} from '@userActions/DrinkingSession';

const ME = 'me';
const FRIEND = 'friend';

type MockProps = {children?: React.ReactNode};

/** Called when the app comes to the front or leaves it. */
const mockOnVisibilityChange = new Set<() => void>();
jest.mock('@libs/Visibility', () => ({
  __esModule: true,
  default: {
    onVisibilityChange: (callback: () => void) => {
      mockOnVisibilityChange.add(callback);
      return () => mockOnVisibilityChange.delete(callback);
    },
  },
}));
jest.mock('@react-navigation/native', () => ({
  __esModule: true,
  useIsFocused: () => true,
}));
jest.mock('@context/global/FirebaseContext', () => {
  const auth = {currentUser: {uid: 'me'}};
  return {__esModule: true, useFirebase: () => ({auth})};
});
jest.mock('@components/OnyxProvider', () => ({
  __esModule: true,
  useUserData: () => undefined,
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn(), goBack: jest.fn()},
}));
jest.mock('@userActions/App', () => ({}));
jest.mock('@userActions/DrinkingSession', () => ({
  navigateToEditSessionScreen: jest.fn(async () => undefined),
}));
const mockStartEditSessionForDate = jest.fn();
jest.mock('@hooks/useStartEditSessionForDate', () => ({
  __esModule: true,
  default: () => mockStartEditSessionForDate,
}));
jest.mock('@hooks/useResolvedPalette', () => {
  const palette = {
    green: '#00ff00',
    yellow: '#ffff00',
    orange: '#ff8800',
    red: '#ff0000',
    black: '#000000',
  };
  return {__esModule: true, default: () => palette};
});
jest.mock('@hooks/useLocalize', () => {
  const translate = (key: string) => key;
  return {__esModule: true, default: () => ({translate})};
});
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: false}),
}));
jest.mock('@hooks/useThemePreference', () => ({
  __esModule: true,
  default: () => 'dark',
}));
jest.mock('react-native-gesture-handler', () => {
  const pan = {
    activeOffsetX: () => pan,
    failOffsetY: () => pan,
    onEnd: () => pan,
  };
  return {
    Gesture: {Pan: () => pan},
    GestureDetector: ({children}: MockProps) => children,
  };
});
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  runOnJS: (callback: unknown) => callback,
}));
jest.mock('@components/Pressable', () => ({
  __esModule: true,
  PressableWithFeedback: jest.requireActual<{Pressable: React.ElementType}>(
    'react-native',
  ).Pressable,
}));
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/Icon/KirokuIcons', () => ({__esModule: true}));
// The header only says which way it lets the person go.
jest.mock('@components/PeriodHeader', () => {
  const {Text} = jest.requireActual<{Text: React.ElementType}>('react-native');
  type HeaderProps = {
    label: string;
    canGoNext: boolean;
    sideSlot: React.ReactNode;
  };
  return {
    __esModule: true,
    default: ({label, canGoNext, sideSlot}: HeaderProps) => (
      <Text testID="header">
        {[label, canGoNext && 'next', !!sideSlot && 'revert']
          .filter(Boolean)
          .join(' ')}
      </Text>
    ),
  };
});
/** The months that the enlarged calendar has now. */
let mockEnlargedMonths: CalendarMonthData[] = [];
jest.mock('@components/SessionsCalendar/SessionsCalendarWeekListView', () => ({
  __esModule: true,
  default: ({calendarMonths}: {calendarMonths: CalendarMonthData[]}) => {
    mockEnlargedMonths = calendarMonths;
    return null;
  },
}));
jest.mock('@components/SessionsCalendar/DayOverviewListView', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/SessionsCalendar/DayDrillDownSheet', () => ({
  __esModule: true,
  default: () => null,
}));

const PREFERENCES = {
  first_day_of_week: 'Monday',
  units_to_colors: {yellow: 5, orange: 10},
  drinks_to_units: {beer: 1},
} as unknown as Preferences;

const LOGGED_AT = new Date(2026, 11, 5, 20).getTime();
const SESSIONS = {
  s1: {
    id: 's1',
    start_time: LOGGED_AT,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    drinks: {[LOGGED_AT]: {beer: 3}},
  },
} as unknown as DrinkingSessionList;

const onRender = jest.fn();

/** Moves the clock and lets every timer due by then run. */
const pass = (ms: number) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
const passUntil = (time: Date) => pass(time.getTime() - Date.now());

async function open(
  userID: string,
  now: Date,
  mode: 'compact' | 'fullscreen' = 'compact',
  sessions: DrinkingSessionList = SESSIONS,
) {
  jest.useFakeTimers({
    now,
    // What an async `act` waits on.
    doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate'],
  });
  render(
    <Profiler id="calendar" onRender={onRender}>
      <SessionsCalendar
        userID={userID}
        mode={mode}
        visibleDate={dateToDateData(now)}
        onDateChange={() => undefined}
        drinkingSessionData={sessions}
        preferences={PREFERENCES}
      />
    </Profiler>,
  );
  // The calendar stores how far back it goes a moment later, and draws again.
  await pass(1000);
  await pass(1000);
  await pass(1000);
}

const cell = (day: string) => screen.getByTestId(`calendar-day-${day}`);

/** What a day's cell is painted with, its ring for today left out. */
const paint = (day: string) => {
  const [tile] = cell(day).children;
  return typeof tile === 'string' ? tile : JSON.stringify(tile.props.style);
};
const hasRing = (day: string) =>
  cell(day).findAll(({props}) => props.pointerEvents === 'none').length > 0;
/** Whether a tap on the day opens it. */
const isTapped = (userID: string, day: string) => {
  jest.mocked(Navigation.navigate).mockClear();
  fireEvent.press(cell(day));
  const [route] = jest.mocked(Navigation.navigate).mock.calls[0] ?? [];
  return route === ROUTES.DAY_OVERVIEW.getRoute(userID, day as DateString);
};

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  await Onyx.clear();
  await Onyx.set(ONYXKEYS.USER_DATA_LIST, {
    [ME]: {earliest_session_at: LOGGED_AT},
  });
});

afterEach(() => {
  // Not done by itself with more test files in one process, and what's still
  // open would draw along with the next test.
  cleanup();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe.each([
  {whose: 'your own', userID: ME},
  {whose: "a friend's", userID: FRIEND},
])('$whose calendar, open when a new day begins', ({userID}) => {
  it('has the new day as today and the old one as yesterday', async () => {
    await open(userID, new Date(2026, 11, 24, 15));
    expect(isTapped(userID, '2026-12-24')).toBe(true);
    expect(hasRing('2026-12-24')).toBe(true);
    expect(isTapped(userID, '2026-12-25')).toBe(false);
    expect(paint('2026-12-25')).not.toBe(paint('2026-12-24'));

    await passUntil(new Date(2026, 11, 25, 0, 0, 1));
    expect(isTapped(userID, '2026-12-25')).toBe(true);
    expect(hasRing('2026-12-25')).toBe(true);
    // Both are days without a drink.
    expect(paint('2026-12-25')).toBe(paint('2026-12-24'));
    expect(isTapped(userID, '2026-12-24')).toBe(true);
    expect(hasRing('2026-12-24')).toBe(false);
    expect(isTapped(userID, '2026-12-26')).toBe(false);
  });

  it('does so every midnight, and after a night in a pocket', async () => {
    await open(userID, new Date(2026, 11, 24, 15));
    await passUntil(new Date(2026, 11, 26, 0, 0, 1));
    expect(hasRing('2026-12-26')).toBe(true);
    expect(isTapped(userID, '2026-12-25')).toBe(true);
    expect(paint('2026-12-25')).toBe(paint('2026-12-26'));

    // Timers don't run while the phone sleeps.
    jest.setSystemTime(new Date(2026, 11, 28, 9));
    act(() => mockOnVisibilityChange.forEach(onChange => onChange()));
    expect(hasRing('2026-12-28')).toBe(true);
    ['2026-12-26', '2026-12-27', '2026-12-28'].forEach(day => {
      expect(isTapped(userID, day)).toBe(true);
      expect(paint(day)).toBe(paint('2026-12-25'));
    });
  });

  // `Date` has 25 December on every machine these tests run on, as it can on a
  // phone that has flown since the app was started.
  it.each<[SelectedTimezone, string]>([
    ['Pacific/Pago_Pago', '2026-12-24'],
    ['Pacific/Kiritimati', '2026-12-26'],
  ])('goes by the day in %s when the phone is there', async (zone, today) => {
    jest.spyOn(TimezoneUtils, 'getDeviceTimezone').mockReturnValue(zone);
    await open(userID, new Date('2026-12-25T10:30:00Z'));
    const days = ['2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27'];
    expect(days.filter(hasRing)).toEqual([today]);
    expect(days.filter(day => isTapped(userID, day))).toEqual(
      days.filter(day => day <= today),
    );
  });

  it('opens tomorrow once a session is on it where it takes place', async () => {
    // 24 December from Los Angeles to Auckland, the 25th on Kiritimati.
    const startTime = Date.parse('2026-12-24T10:15:00Z');
    await open(userID, new Date('2026-12-24T10:30:00Z'), 'compact', {
      ...SESSIONS,
      s2: {
        id: 's2',
        start_time: startTime,
        timezone: 'Pacific/Kiritimati',
        drinks: {[startTime]: {beer: 1}},
      } as unknown as DrinkingSession,
    });
    expect(hasRing('2026-12-24')).toBe(true);
    expect(isTapped(userID, '2026-12-25')).toBe(true);
    expect(isTapped(userID, '2026-12-26')).toBe(false);
  });

  it('lets go of the old month when it ends', async () => {
    await open(userID, new Date(2026, 11, 31, 15));
    expect(screen.getByTestId('header').props.children).toBe('Dec 2026');
    await passUntil(new Date(2027, 0, 1, 0, 0, 1));
    // Home and the profile move on by themselves. Whoever stays can go on.
    expect(screen.getByTestId('header').props.children).toBe(
      'Dec 2026 next revert',
    );
    expect(isTapped(userID, '2026-12-31')).toBe(true);
    expect(hasRing('2026-12-31')).toBe(false);
    expect(paint('2026-12-31')).toBe(paint('2026-12-30'));
  });

  it('has the new day enlarged too', async () => {
    const lastTwoMonths = () =>
      mockEnlargedMonths
        .slice(-2)
        .map(({monthKey, dayData}) => `${monthKey}: ${dayData.size} days`);
    await open(userID, new Date(2026, 11, 30, 15), 'fullscreen');
    expect(lastTwoMonths().at(-1)).toBe('2026-12: 30 days');
    await passUntil(new Date(2026, 11, 31, 0, 0, 1));
    expect(lastTwoMonths().at(-1)).toBe('2026-12: 31 days');
    await passUntil(new Date(2027, 0, 1, 0, 0, 1));
    expect(lastTwoMonths()).toEqual(['2026-12: 31 days', '2027-01: 1 days']);
  });

  it('draws nothing again while the day stays the same', async () => {
    await open(userID, new Date(2026, 11, 24, 15));
    onRender.mockClear();
    await passUntil(new Date(2026, 11, 24, 23, 59, 59));
    act(() => mockOnVisibilityChange.forEach(onChange => onChange()));
    expect(onRender).not.toHaveBeenCalled();
  });
});

describe('a long press on your own calendar', () => {
  beforeEach(() => mockStartEditSessionForDate.mockClear());

  it('adds a session on the very day that was pressed', async () => {
    await open(ME, new Date(2026, 11, 24, 15));
    fireEvent(cell('2026-12-23'), 'longPress');
    expect(mockStartEditSessionForDate.mock.calls).toEqual([
      ['2026-12-23', 'calendar_hold'],
    ]);
  });

  it('opens the one session of a day that has it', async () => {
    await open(ME, new Date(2026, 11, 24, 15));
    fireEvent(cell('2026-12-05'), 'longPress');
    expect(navigateToEditSessionScreen).toHaveBeenCalledWith('s1', SESSIONS.s1);
    expect(mockStartEditSessionForDate).not.toHaveBeenCalled();
  });
});
