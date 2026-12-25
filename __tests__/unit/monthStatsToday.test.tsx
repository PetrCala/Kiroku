/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly, the way the server's updates do */

/**
 * The month card on Home and on a profile in an app that stays open for days:
 * what's logged after the card came up counts, and the day moves on.
 */
import {act, render, screen} from '@testing-library/react-native';
import React, {Profiler} from 'react';
import type {DateData} from 'react-native-calendars';
import Onyx from 'react-native-onyx';
import MonthlyOverviewCard from '@components/Items/MonthlyOverviewCard';
import useCachedDrinkingSessions from '@hooks/useCachedDrinkingSessions';
import useHomeStats from '@hooks/useHomeStats';
import useUserMonthlyStats from '@hooks/useUserMonthlyStats';
import {dateToDateData} from '@libs/DataHandling';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession, Preferences} from '@src/types/onyx';

const ME = 'me';

/** The app comes up in the afternoon of 24 December. */
const LAUNCH = new Date(2026, 11, 24, 15);
const DECEMBER = dateToDateData(LAUNCH);

const PREFERENCES = {
  first_day_of_week: 'Monday',
  units_to_colors: {yellow: 5, orange: 10},
  drinks_to_units: {beer: 1},
} as unknown as Preferences;

/** Called when the app comes to the front or leaves it. */
const mockOnVisibilityChange = new Set<() => void>();
jest.mock('@libs/Visibility', () => ({
  __esModule: true,
  default: {
    isVisible: () => true,
    hasFocus: () => true,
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
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    preferredLocale: 'en',
    translate: (...args: unknown[]) =>
      jest
        .requireActual<{
          translate: (...all: unknown[]) => string;
        }>('@libs/Localize')
        .translate('en', ...args),
  }),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn()},
}));
jest.mock('@components/Pressable', () => ({
  __esModule: true,
  PressableWithFeedback: jest.requireActual<{View: React.ElementType}>(
    'react-native',
  ).View,
}));
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/Icon/KirokuIcons', () => ({__esModule: true}));
// The weeks' bars, which neither place shows.
jest.mock('@components/Charts/PeriodBarList', () => ({
  __esModule: true,
  PeriodBarList: () => null,
}));

type CardProps = {month?: DateData};

function HomeCard({month = DECEMBER}: CardProps) {
  const stats = useHomeStats(month);
  return <MonthlyOverviewCard stats={stats} showWeeklyUnits={false} />;
}

function ProfileCard({month = DECEMBER}: CardProps) {
  const [sessionsByUser] = useCachedDrinkingSessions();
  const stats = useUserMonthlyStats({
    userID: ME,
    visibleDate: month,
    drinkingSessionData: sessionsByUser?.[ME],
    preferences: PREFERENCES,
    isLoading: false,
  });
  return <MonthlyOverviewCard stats={stats} showWeeklyUnits={false} />;
}

function beers(
  count: number,
  start: Date,
  more?: Partial<DrinkingSession>,
): Partial<DrinkingSession> {
  const startTime = start.getTime();
  return {
    start_time: startTime,
    timezone: Intl.DateTimeFormat().resolvedOptions()
      .timeZone as DrinkingSession['timezone'],
    drinks: {[startTime]: {beer: count}},
    ...more,
  };
}

/** Moves the clock and lets every timer due by then run. */
const pass = (ms: number) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
const passUntil = (time: Date) => pass(time.getTime() - Date.now());

/** A session comes in, from this device or another one. */
async function add(id: string, session: Partial<DrinkingSession>) {
  // Not awaited: Onyx needs a timer to finish, and the clock stands still.
  Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
    [ME]: {[id]: session},
  });
  await pass(1500);
}

/** The card's texts from the first number on, without the labels. */
function expectCard({
  units,
  sessions,
  dry,
}: {
  units: string;
  sessions: string;
  dry: string;
}) {
  const texts = screen
    .getAllByText(/./)
    .map(({props}) => [props.children as unknown].flat().join(''));
  const after = (label: string) => texts[texts.indexOf(label) + 1];
  expect({
    units: after('Units'),
    sessions: after('Sessions'),
    dry: `${after('Alcohol-free')}${texts[texts.indexOf('Alcohol-free') + 2]}`,
  }).toEqual({units, sessions, dry});
}

/** Whether the card says its month is still going on. */
const isToDate = () => screen.queryAllByText(/to date/).length > 0;

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  await Onyx.clear();
  await Onyx.multiSet({
    [ONYXKEYS.PREFERENCES]: PREFERENCES,
    [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {
      [ME]: {
        december: beers(3, new Date(2026, 11, 5, 20)),
        sameChunk: beers(5, new Date(2026, 10, 24, 20)),
        dayAfter: beers(100, new Date(2026, 10, 25, 20)),
      },
    },
  });
  jest.useFakeTimers({
    now: LAUNCH,
    // What an async `act` waits on.
    doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate'],
  });
});

afterEach(() => {
  jest.useRealTimers();
});

describe.each([
  {place: 'Home', Month: HomeCard},
  {place: 'a profile', Month: ProfileCard},
])('the month card on $place', ({Month}) => {
  const onRender = jest.fn();

  async function openCard(month?: DateData) {
    render(
      <Profiler id="month" onRender={onRender}>
        <Month month={month} />
      </Profiler>,
    );
    await pass(1500);
  }

  async function open() {
    await openCard();
    expectCard({units: '3', sessions: '1', dry: '23/24'});
  }

  it('counts a live session that starts after the app came up', async () => {
    await open();
    await passUntil(new Date(2026, 11, 24, 19));
    await add('live', beers(2, new Date(), {ongoing: true}));
    expectCard({units: '5', sessions: '2', dry: '22/24'});
  });

  it('counts a past night that is dated today', async () => {
    await open();
    await passUntil(new Date(2026, 11, 24, 17));
    const now = Date.now();
    await add('night', beers(4, new Date(now), {end_time: now}));
    expectCard({units: '7', sessions: '2', dry: '22/24'});
  });

  it("counts a session on tomorrow's date at once", async () => {
    // 25 December on Kiritimati already, and the 24th from Los Angeles to
    // Auckland.
    jest.setSystemTime(new Date('2026-12-24T10:30:00Z'));
    await openCard();
    expectCard({units: '3', sessions: '1', dry: '23/24'});
    await add(
      'later',
      beers(2, new Date('2026-12-24T10:15:00Z'), {
        timezone: 'Pacific/Kiritimati' as DrinkingSession['timezone'],
      }),
    );
    expectCard({units: '5', sessions: '2', dry: '23/25'});
  });

  describe('on 31 December, with a session on 1 January already', () => {
    beforeEach(() => {
      // From Los Angeles to Auckland, and past midnight on Kiritimati.
      jest.setSystemTime(new Date('2026-12-31T10:30:00Z'));
    });
    const addJanuary = () =>
      add(
        'january',
        beers(2, new Date('2026-12-31T10:15:00Z'), {
          timezone: 'Pacific/Kiritimati' as DrinkingSession['timezone'],
        }),
      );

    it('still has December as the current month', async () => {
      await openCard();
      expectCard({units: '3', sessions: '1', dry: '30/31'});
      expect(isToDate()).toBe(true);
      await addJanuary();
      expectCard({units: '3', sessions: '1', dry: '30/31'});
      expect(isToDate()).toBe(true);
    });

    it('has that session in January', async () => {
      await openCard(dateToDateData(new Date(2027, 0, 1)));
      expectCard({units: '0', sessions: '0', dry: '0/0'});
      await addJanuary();
      expectCard({units: '2', sessions: '1', dry: '0/1'});
      expect(isToDate()).toBe(true);
    });
  });

  it("puts a session in the month of its own day, not of this device's", async () => {
    await open();
    // Still 30 November in Pago Pago, on 1 December from Los Angeles to
    // Auckland.
    await add(
      'before',
      beers(50, new Date('2026-12-01T10:30:00Z'), {
        timezone: 'Pacific/Pago_Pago' as DrinkingSession['timezone'],
      }),
    );
    expectCard({units: '3', sessions: '1', dry: '23/24'});
  });

  it('passes over a session without a start', async () => {
    await open();
    await add('echo', {drinks: {1: {beer: 9}}, ongoing: false});
    expectCard({units: '3', sessions: '1', dry: '23/24'});
  });

  it('moves on to the new day at midnight, every midnight', async () => {
    await open();
    await passUntil(new Date(2026, 11, 24, 23, 59, 59));
    expectCard({units: '3', sessions: '1', dry: '23/24'});
    await passUntil(new Date(2026, 11, 25, 0, 0, 1));
    expectCard({units: '3', sessions: '1', dry: '24/25'});
    await passUntil(new Date(2026, 11, 26, 0, 0, 1));
    expectCard({units: '3', sessions: '1', dry: '25/26'});
  });

  it('moves on when the app comes back after a night', async () => {
    await open();
    // Timers don't run while the phone sleeps.
    jest.setSystemTime(new Date(2026, 11, 25, 9));
    expectCard({units: '3', sessions: '1', dry: '23/24'});
    act(() => mockOnVisibilityChange.forEach(onChange => onChange()));
    expectCard({units: '3', sessions: '1', dry: '24/25'});
    await passUntil(new Date(2026, 11, 26, 0, 0, 1));
    expectCard({units: '3', sessions: '1', dry: '25/26'});
  });

  it('compares with the month before up to the same day', async () => {
    await open();
    // Five on 24 November, and not the hundred of the 25th.
    expect(screen.getByText('▼ 2')).toBeTruthy();
    await passUntil(new Date(2026, 11, 25, 0, 0, 1));
    expect(screen.getByText('▼ 102')).toBeTruthy();
  });

  it("doesn't draw again while the day stays the same", async () => {
    await open();
    onRender.mockClear();
    await passUntil(new Date(2026, 11, 24, 23, 59, 59));
    act(() => mockOnVisibilityChange.forEach(onChange => onChange()));
    expect(onRender).not.toHaveBeenCalled();
    await pass(2000);
    expect(onRender).toHaveBeenCalledTimes(1);
  });
});

describe('the month card on Home, with a session running', () => {
  it("reaches to the day it's on where it takes place", async () => {
    jest.setSystemTime(new Date('2026-12-24T10:30:00Z'));
    render(<HomeCard />);
    await pass(1500);
    expectCard({units: '3', sessions: '1', dry: '23/24'});
    // Only here so far: the server's copy comes later.
    Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, {
      ...beers(2, new Date('2026-12-24T10:15:00Z'), {
        id: 'live',
        ongoing: true,
        timezone: 'Pacific/Kiritimati' as DrinkingSession['timezone'],
      }),
    });
    await pass(1500);
    expectCard({units: '5', sessions: '1', dry: '24/25'});
  });
});
