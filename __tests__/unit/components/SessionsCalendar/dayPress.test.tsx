/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what the device holds */

/**
 * What a tap on a day opens (docs/home-day-menu.md, 2), and what holding it
 * does. The phone is in Prague and it's Monday 28 December 2026, 19:00. The
 * grid is replaced: it only hands over which day was touched.
 */
import {act, cleanup, render} from '@testing-library/react-native';
import React from 'react';
import Onyx from 'react-native-onyx';
import SessionsCalendar from '@components/SessionsCalendar';
import {dateToDateData} from '@libs/DataHandling';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import Navigation from '@libs/Navigation/Navigation';
import * as TimezoneUtils from '@libs/TimezoneUtils';
import * as DS from '@userActions/DrinkingSession';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {
  DrinkingSession,
  DrinkingSessionList,
  Preferences,
} from '@src/types/onyx';
import type {DateString} from '@src/types/onyx/OnyxCommon';

jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));
jest.mock('@react-navigation/native', () => ({useIsFocused: () => true}));
jest.mock('@context/global/FirebaseContext', () => {
  const auth = {currentUser: {uid: 'me'}};
  return {__esModule: true, useFirebase: () => ({auth})};
});
jest.mock('@components/OnyxProvider', () => ({
  __esModule: true,
  useUserData: () => undefined,
}));
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: 'me'}}),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn(), goBack: jest.fn()},
}));
jest.mock('@userActions/App', () => ({}));
jest.mock('@userActions/DrinkingSession', () => ({
  navigateToEditSessionScreen: jest.fn(async () => undefined),
  navigateToOngoingSessionScreen: jest.fn(),
  updateLocalData: jest.fn(async () => undefined),
}));
const mockStart = jest.fn();
jest.mock('@hooks/useStartEditSessionForDate', () => ({
  __esModule: true,
  default: () => mockStart,
}));
jest.mock('@hooks/useOlderFriendSessions', () => ({
  __esModule: true,
  default: () => ({isSearching: false, hasReachedStart: false}),
}));
let mockIsLeaving = false;
jest.mock('@hooks/useIsLeavingSession', () => ({
  __esModule: true,
  useIsLeavingLiveSession: () => mockIsLeaving,
}));
jest.mock('@hooks/useLocalize', () => {
  const translate = (key: string) => key;
  return {__esModule: true, default: () => ({translate})};
});

type Day = {dateString: string};
type GridProps = {
  onDayPress: (day: Day) => void;
  onDayLongPress?: (day: Day) => void;
};
let mockGrid: GridProps;
/** Stands in for either grid. */
function mockGridModule() {
  return {
    __esModule: true,
    default: (props: GridProps) => {
      mockGrid = props;
      return null;
    },
  };
}
jest.mock('@components/SessionsCalendar/SessionsCalendarView', () =>
  mockGridModule(),
);
jest.mock('@components/SessionsCalendar/SessionsCalendarWeekListView', () =>
  mockGridModule(),
);
jest.mock('@components/SessionsCalendar/DayOverviewListView', () => ({
  __esModule: true,
  default: () => null,
}));
type SheetProps = {isVisible: boolean; date: string | null};
let mockSheet: SheetProps | undefined;
jest.mock('@components/SessionsCalendar/DayDrillDownSheet', () => ({
  __esModule: true,
  default: (props: SheetProps) => {
    mockSheet = props;
    return null;
  },
}));

const ME = 'me';
const FRIEND = 'friend';
const ZONE = 'Europe/Prague';
const TODAY = '2026-12-28';
const EMPTY = '2026-12-20';
/** An instant by the clock in Prague, in winter. */
const at = (time: string) => Date.parse(`${time}:00+01:00`);
const PREFERENCES = {
  first_day_of_week: 'Monday',
  units_to_colors: {yellow: 5, orange: 10},
  drinks_to_units: {beer: 1},
} as unknown as Preferences;

function session(
  id: string,
  start: string,
  overrides: Partial<DrinkingSession> = {},
): DrinkingSession {
  return {
    id,
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    type: CONST.SESSION.TYPES.LIVE,
    timezone: ZONE,
    start_time: at(start),
    end_time: at(start),
    ...overrides,
  };
}
const ONE = session('one', '2026-12-10T20:00');
const LUNCH = session('lunch', '2026-12-12T13:00');
const PARTY = session('party', '2026-12-12T20:00');
const SESSIONS: DrinkingSessionList = {one: ONE, lunch: LUNCH, party: PARTY};
const RUNNING = session('live', `${TODAY}T18:00`, {ongoing: true});

const onDayDrillDown = jest.fn();

const settle = () =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(1000);
  });

type Setup = {
  isOn?: boolean;
  userID?: string;
  mode?: 'compact' | 'fullscreen';
  /** `null` while they haven't loaded */
  sessions?: DrinkingSessionList | null;
  live?: DrinkingSession;
  /** `null` when it isn't known */
  loadedFrom?: number | null;
  /** `null` when it isn't known */
  firstSessionAt?: number | null;
};

async function open({
  isOn = true,
  userID = ME,
  mode = 'compact',
  sessions = SESSIONS,
  live,
  loadedFrom = Date.parse('2026-09-01'),
  firstSessionAt = at('2026-02-10T20:00'),
}: Setup = {}): Promise<void> {
  DSUtils.setLocalSessionCache(ONYXKEYS.ONGOING_SESSION_DATA, live);
  await Onyx.multiSet({
    [ONYXKEYS.CONFIG]: {feature_flags: {HOME_DAY_MENU: isOn}},
    ...(loadedFrom !== null && {
      [ONYXKEYS.SESSIONS_LOADED_FROM]: {[userID]: loadedFrom},
    }),
    ...(firstSessionAt !== null && {
      [ONYXKEYS.USER_DATA_LIST]: {[ME]: {earliest_session_at: firstSessionAt}},
    }),
    ...(live && {[ONYXKEYS.ONGOING_SESSION_DATA]: live}),
  });
  // Only now: Onyx writes on real timers.
  jest.useFakeTimers({
    now: at(`${TODAY}T19:00`),
    // What an async `act` waits on.
    doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate'],
  });
  render(
    <SessionsCalendar
      userID={userID}
      mode={mode}
      visibleDate={dateToDateData(new Date())}
      onDateChange={() => undefined}
      drinkingSessionData={sessions ?? undefined}
      preferences={PREFERENCES}
      onDayDrillDown={onDayDrillDown}
    />,
  );
  await settle();
}

const tap = (dateString: string) =>
  act(() => mockGrid.onDayPress({dateString}));
const hold = (dateString: string) =>
  act(() => mockGrid.onDayLongPress?.({dateString}));

/** Whether the tap did what it did before: the list, scrolled to the day. */
function expectList(day: string, userID = ME) {
  expect(mockStart).not.toHaveBeenCalled();
  expect(Navigation.navigate).toHaveBeenCalledTimes(1);
  expect(Navigation.navigate).toHaveBeenCalledWith(
    ROUTES.DAY_OVERVIEW.getRoute(userID, day as DateString),
  );
}
function expectNewEntry(day: string, word: string) {
  expect(mockStart.mock.calls).toEqual([[day, word]]);
  expect(Navigation.navigate).not.toHaveBeenCalled();
  expect(onDayDrillDown).not.toHaveBeenCalled();
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  jest.clearAllMocks();
  jest.spyOn(TimezoneUtils, 'getDeviceTimezone').mockReturnValue(ZONE);
  mockIsLeaving = false;
  mockSheet = undefined;
  DSUtils.clearOngoingSessionCache();
  await Onyx.clear();
});

afterEach(() => {
  cleanup();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('a tap on your own calendar', () => {
  it.each(['compact', 'fullscreen'] as const)(
    'adds to an empty day, %s',
    async mode => {
      await open({mode});
      tap(EMPTY);
      expectNewEntry(EMPTY, 'calendar_tap');
    },
  );

  it('adds to an empty today', async () => {
    await open();
    tap(TODAY);
    expectNewEntry(TODAY, 'calendar_tap');
  });

  it('adds to the calendar of somebody without any session', async () => {
    await open({sessions: {}, firstSessionAt: null});
    tap(EMPTY);
    expectNewEntry(EMPTY, 'calendar_tap');
  });

  it('opens the list for a day with a session', async () => {
    await open();
    tap('2026-12-10');
    expectList('2026-12-10');
  });

  it('opens the list on today while a session is running', async () => {
    // Started elsewhere or a moment ago: only the live buffer has it.
    await open({live: RUNNING});
    tap(TODAY);
    expectList(TODAY);
  });

  it('opens the list before the sessions have loaded', async () => {
    await open({sessions: null});
    tap(EMPTY);
    expectList(EMPTY);
  });

  it('opens the list for a day the device hasn’t read', async () => {
    await open();
    tap('2026-06-15');
    expectList('2026-06-15');
  });

  it('opens the list while nobody knows what the device holds', async () => {
    await open({loadedFrom: null});
    tap(EMPTY);
    expectList(EMPTY);
  });

  it('adds to a day before the first session, read or not', async () => {
    await open({loadedFrom: null});
    tap('2026-01-20');
    expectNewEntry('2026-01-20', 'calendar_tap');
  });

  it('opens the list for a day after today', async () => {
    await open();
    tap('2026-12-29');
    expectList('2026-12-29');
  });

  it('opens the day’s sheet in the large calendar as before', async () => {
    await open({mode: 'fullscreen'});
    tap('2026-12-10');
    expect(onDayDrillDown).toHaveBeenCalledWith('2026-12-10');
    expect(mockStart).not.toHaveBeenCalled();
  });

  it('opens the list for every day with the flag off', async () => {
    await open({isOn: false});
    tap(EMPTY);
    expectList(EMPTY);
  });
});

it('only ever opens the list on a friend’s calendar', async () => {
  await open({userID: FRIEND, sessions: {}});
  tap(EMPTY);
  expectList(EMPTY, FRIEND);
  expect(mockGrid.onDayLongPress).toBeUndefined();
});

describe.each([{isOn: true}, {isOn: false}])(
  'holding a day, flag on: $isOn',
  ({isOn}) => {
    it('adds to an empty one', async () => {
      await open({isOn});
      hold(EMPTY);
      expectNewEntry(EMPTY, 'calendar_hold');
    });

    it('opens the only session of a day', async () => {
      await open({isOn});
      hold('2026-12-10');
      expect(DS.navigateToEditSessionScreen).toHaveBeenCalledWith('one', ONE);
      expect(mockStart).not.toHaveBeenCalled();
    });

    it('opens the list of several', async () => {
      await open({isOn});
      hold('2026-12-12');
      expect(mockSheet).toMatchObject({isVisible: true, date: '2026-12-12'});
      expect(DS.navigateToEditSessionScreen).not.toHaveBeenCalled();
      expect(mockStart).not.toHaveBeenCalled();
    });
  },
);

describe('holding the day of the running session', () => {
  const sessions = {...SESSIONS, live: RUNNING};

  it('opens its live screen, never the edit flow', async () => {
    await open({sessions, live: RUNNING});
    hold(TODAY);
    await settle();
    expect(DS.navigateToOngoingSessionScreen).toHaveBeenCalledTimes(1);
    expect(DS.navigateToEditSessionScreen).not.toHaveBeenCalled();
  });

  it('opens its page while the user is leaving it', async () => {
    mockIsLeaving = true;
    await open({sessions, live: RUNNING});
    hold(TODAY);
    await settle();
    expect(Navigation.navigate).toHaveBeenCalledWith(
      ROUTES.DRINKING_SESSION_SUMMARY.getRoute('live'),
    );
    expect(DS.navigateToOngoingSessionScreen).not.toHaveBeenCalled();
  });

  it('does what it did with the flag off', async () => {
    await open({isOn: false, sessions, live: RUNNING});
    hold(TODAY);
    expect(DS.navigateToEditSessionScreen).toHaveBeenCalledWith(
      'live',
      RUNNING,
    );
  });

  it('knows only the stored sessions with the flag off, as before', async () => {
    await open({isOn: false, live: RUNNING});
    hold(TODAY);
    expectNewEntry(TODAY, 'calendar_hold');
  });
});

it('never puts another session in the place of the running one', async () => {
  // Flagged as running on the server, but nobody is logging into it.
  const orphan = session('orphan', '2026-12-10T20:00', {ongoing: true});
  await open({sessions: {orphan, live: RUNNING}, live: RUNNING});
  hold('2026-12-10');
  await settle();
  expect(DS.navigateToEditSessionScreen).toHaveBeenCalledWith('orphan', {
    ...orphan,
    ongoing: false,
  });
  expect(DS.updateLocalData).not.toHaveBeenCalled();
  expect(DS.navigateToOngoingSessionScreen).not.toHaveBeenCalled();
});
