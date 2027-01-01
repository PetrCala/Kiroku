/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what the device holds */

/**
 * The start button on Home and the menu that asks which day it was
 * (docs/home-day-menu.md, 1): what each row says, in both languages, and what
 * it opens. The phone is in Prague, and unless a test says otherwise it's
 * Monday 28 December 2026, 19:00.
 */
import {act, cleanup, render} from '@testing-library/react-native';
import React from 'react';
import Onyx from 'react-native-onyx';
import showAlert from '@components/Alert';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import type {PopoverMenuItem} from '@components/PopoverMenu';
import StartSessionButtonAndPopover from '@components/StartSessionButtonAndPopover';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import Navigation from '@libs/Navigation/Navigation';
import * as TimezoneUtils from '@libs/TimezoneUtils';
import * as DS from '@userActions/DrinkingSession';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {DrinkingSession, DrinkingSessionList} from '@src/types/onyx';
import type {SessionEntry} from '@src/types/onyx/SessionEntries';

jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));
jest.mock('@react-navigation/native', () => ({useIsFocused: () => true}));
jest.mock('@context/global/FirebaseContext', () => {
  const auth = {currentUser: {uid: 'me'}};
  return {__esModule: true, useFirebase: () => ({auth})};
});
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: 'me'}}),
}));
jest.mock('@userActions/App', () => ({
  setLoadingText: jest.fn(() => Promise.resolve()),
}));
jest.mock('@userActions/DrinkingSession', () => ({
  getNewSessionToEdit: jest.fn(async () => ({id: 'new'})),
  navigateToEditSessionScreen: jest.fn(async () => undefined),
  navigateToOngoingSessionScreen: jest.fn(),
  setIsCreatingNewSession: jest.fn(async () => undefined),
  startLiveDrinkingSession: jest.fn(async () => 'new'),
  updateLocalData: jest.fn(async () => undefined),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn()},
}));
jest.mock('@components/Alert', () => ({__esModule: true, default: jest.fn()}));
let mockLocale: 'en' | 'cs_cz' = 'en';
jest.mock('@hooks/useLocalize', () => {
  const {translate} = jest.requireActual<{
    translate: (locale: string, ...phrase: unknown[]) => string;
  }>('@libs/Localize');
  return {
    __esModule: true,
    default: () => ({
      translate: (...phrase: unknown[]) => translate(mockLocale, ...phrase),
      preferredLocale: mockLocale,
    }),
  };
});
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => ({
    createMenuPositionSidebar: () => ({}),
    popoverMenuItem: {paddingHorizontal: 0, paddingVertical: 0},
  }),
}));
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({windowHeight: 800, windowWidth: 375}),
}));
jest.mock('@hooks/useResponsiveLayout', () => ({
  __esModule: true,
  default: () => ({shouldUseNarrowLayout: true}),
}));
let mockIsLeaving = false;
jest.mock('@hooks/useIsLeavingSession', () => ({
  __esModule: true,
  useIsLeavingLiveSession: () => mockIsLeaving,
}));

type MenuProps = {
  isVisible: boolean;
  menuItems: PopoverMenuItem[];
  onItemSelected: () => void;
};
let mockMenu: MenuProps;
jest.mock('@components/PopoverMenu', () => ({
  __esModule: true,
  default: (props: MenuProps) => {
    mockMenu = props;
    return null;
  },
}));
type ButtonProps = {accessibilityLabel: string; onPress: () => void};
let mockButton: ButtonProps;
jest.mock('@components/FloatingActionButton', () => ({
  __esModule: true,
  default: (props: ButtonProps) => {
    mockButton = props;
    return null;
  },
}));
type SheetProps = {isVisible: boolean; date: string; canEdit: boolean};
let mockSheet: SheetProps | undefined;
jest.mock('@components/SessionsCalendar/DayDrillDownSheet', () => ({
  __esModule: true,
  default: (props: SheetProps) => {
    mockSheet = props;
    return null;
  },
}));

const ZONE = 'Europe/Prague';
const USER = {uid: 'me'};
const START_LABEL = 'Start a session (Floating action)';
const RUNNING_LABEL = 'Open the running session';
/** An instant by the clock in Prague, in winter. */
const at = (time: string) => Date.parse(`${time}:00+01:00`);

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

function running(start: string, lastDrink?: string): DrinkingSession {
  const entry = {key: 'beer', count: 1} as SessionEntry;
  return session('live', start, {
    ongoing: true,
    entries: lastDrink ? {e1: {...entry, ts: at(lastDrink)}} : {},
  });
}

const settle = () =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(50);
  });

type Setup = {
  now?: string;
  /** `null` while they haven't loaded */
  sessions?: DrinkingSessionList | null;
  live?: DrinkingSession;
  isOn?: boolean;
  dayStartHour?: 6;
  /** The session that was just deleted, while that can be undone */
  deleted?: string;
};

async function show({
  now = '2026-12-28T19:00',
  sessions = {},
  live,
  isOn = true,
  dayStartHour,
  deleted,
}: Setup = {}): Promise<void> {
  DSUtils.setLocalSessionCache(ONYXKEYS.ONGOING_SESSION_DATA, live);
  await Onyx.multiSet({
    [ONYXKEYS.CONFIG]: {
      feature_flags: {HOME_DAY_MENU: isOn, DAY_BOUNDARY: !!dayStartHour},
    },
    [ONYXKEYS.PREFERENCES]: {day_start_hour: dayStartHour},
    ...(sessions && {
      [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {
        me: {...sessions, ...(live && {live})},
      },
    }),
    ...(live && {[ONYXKEYS.ONGOING_SESSION_DATA]: live}),
    ...(deleted && {
      [ONYXKEYS.HELD_SESSION_DELETE]: {
        userID: 'me',
        sessionId: deleted,
        sessionName: 'Sunday',
        runID: 'now',
      },
    }),
  });
  // Only now: Onyx writes on real timers.
  jest.useFakeTimers({
    now: at(now),
    // What an async `act` waits on.
    doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate'],
  });
  render(<StartSessionButtonAndPopover />);
  await settle();
}

async function press(): Promise<void> {
  act(() => mockButton.onPress());
  await settle();
}

/** Opens the menu and picks a row, the way `PopoverMenu` does: closed first. */
async function pick(text: string): Promise<void> {
  await press();
  expect(mockMenu.isVisible).toBe(true);
  act(() => mockMenu.onItemSelected());
  expect(mockMenu.isVisible).toBe(false);
  await act(async () => {
    mockMenu.menuItems.find(item => item.text === text)?.onSelected?.();
  });
  await settle();
}

const rows = () =>
  mockMenu.menuItems.map(({text, description}) => [text, description]);
/** The line under a row. */
const line = (text: string) =>
  mockMenu.menuItems.find(item => item.text === text)?.description;
const midnight = (day: string) => new Date(at(`${day}T00:00`));

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  jest.clearAllMocks();
  jest.spyOn(TimezoneUtils, 'getDeviceTimezone').mockReturnValue(ZONE);
  mockLocale = 'en';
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

describe('nothing running', () => {
  it('asks which day it was, with the dates written out', async () => {
    await show();
    expect(mockButton.accessibilityLabel).toBe(START_LABEL);
    expect(mockMenu.isVisible).toBe(false);
    await press();
    expect(mockMenu.isVisible).toBe(true);
    expect(mockMenu.menuItems.map(({label}) => label)).toEqual([
      'When was it?',
      undefined,
      undefined,
    ]);
    expect(rows()).toEqual([
      ['Today', 'Monday, Dec 28. Add drinks as you go'],
      ['Yesterday', 'Sunday, Dec 27. Add what you had'],
      ['Another day', 'Pick the date, then add what you had'],
    ]);
    expect(mockMenu.menuItems.map(({icon}) => icon)).toEqual([
      KirokuIcons.Stopwatch,
      KirokuIcons.History,
      KirokuIcons.Calendar,
    ]);
  });

  it('asks it in Czech', async () => {
    mockLocale = 'cs_cz';
    await show();
    expect(mockMenu.menuItems[0].label).toBe('Kdy to bylo?');
    expect(rows()).toEqual([
      ['Dnes', 'Pondělí 28. 12. Přidávejte průběžně'],
      ['Včera', 'Neděle 27. 12. Doplňte drinky'],
      ['Jiný den', 'Vyberte datum a doplňte drinky'],
    ]);
  });

  it('starts a live session for today', async () => {
    await show();
    await pick('Today');
    expect(DS.startLiveDrinkingSession).toHaveBeenCalledWith(
      USER,
      expect.anything(),
      'plus_today',
    );
    expect(DS.navigateToOngoingSessionScreen).toHaveBeenCalledTimes(1);
  });

  it('opens the drinks of yesterday with nothing asked in between', async () => {
    await show();
    await pick('Yesterday');
    expect(DS.getNewSessionToEdit).toHaveBeenCalledTimes(1);
    expect(DS.getNewSessionToEdit).toHaveBeenCalledWith(
      USER,
      midnight('2026-12-27'),
      expect.anything(),
      'plus_yesterday',
    );
    expect(DS.navigateToEditSessionScreen).toHaveBeenCalledWith('new');
    expect(Navigation.navigate).not.toHaveBeenCalled();
  });

  it('opens the date screen for another day, on today', async () => {
    await show();
    await pick('Another day');
    expect(DS.getNewSessionToEdit).toHaveBeenCalledWith(
      USER,
      midnight('2026-12-28'),
      expect.anything(),
      'plus_other_day',
    );
    expect(Navigation.navigate).toHaveBeenCalledWith(
      ROUTES.DRINKING_SESSION_SESSION_DATE_SCREEN.getRoute('new', ROUTES.HOME),
    );
  });
});

describe('yesterday with sessions', () => {
  const late = session('late', '2026-12-27T21:00');
  const lunch = session('lunch', '2026-12-27T13:00');

  it('opens the one it has, and says so', async () => {
    await show({sessions: {late}});
    expect(line('Yesterday')).toBe('Sunday, Dec 27. Add to what you logged');
    await pick('Yesterday');
    expect(DS.navigateToEditSessionScreen).toHaveBeenCalledWith('late', late);
    expect(DS.getNewSessionToEdit).not.toHaveBeenCalled();
  });

  it('says so in Czech', async () => {
    mockLocale = 'cs_cz';
    await show({sessions: {late}});
    expect(line('Včera')).toBe('Neděle 27. 12. Doplňte, co máte zapsané');
  });

  it('opens the list of several', async () => {
    await show({sessions: {late, lunch}});
    expect(mockSheet).toBeUndefined();
    await pick('Yesterday');
    expect(mockSheet).toMatchObject({
      isVisible: true,
      date: '2026-12-27',
      canEdit: true,
    });
    expect(DS.navigateToEditSessionScreen).not.toHaveBeenCalled();
    expect(DS.getNewSessionToEdit).not.toHaveBeenCalled();
  });

  it('has nothing of one deleted a moment ago', async () => {
    await show({sessions: {late}, deleted: 'late'});
    expect(line('Yesterday')).toBe('Sunday, Dec 27. Add what you had');
    await pick('Yesterday');
    expect(DS.getNewSessionToEdit).toHaveBeenCalledTimes(1);
    expect(DS.navigateToEditSessionScreen).toHaveBeenCalledWith('new');
  });

  it('counts the one the user is leaving', async () => {
    mockIsLeaving = true;
    await show({live: running('2026-12-27T19:00', '2026-12-27T23:40')});
    expect(line('Yesterday')).toBe('Sunday, Dec 27. Add to what you logged');
  });

  it('doesn’t count a session of another day', async () => {
    await show({sessions: {old: session('old', '2026-12-26T21:00')}});
    expect(line('Yesterday')).toBe('Sunday, Dec 27. Add what you had');
  });
});

describe('a session running', () => {
  it('is opened straight away, without a menu', async () => {
    await show({live: running('2026-12-28T17:00', '2026-12-28T18:30')});
    expect(mockButton.accessibilityLabel).toBe(RUNNING_LABEL);
    await press();
    expect(mockMenu.isVisible).toBe(false);
    expect(DS.navigateToOngoingSessionScreen).toHaveBeenCalledTimes(1);
    expect(DS.startLiveDrinkingSession).not.toHaveBeenCalled();
  });

  it('is opened before the sessions have loaded too', async () => {
    await show({sessions: null, live: running('2026-12-28T17:00')});
    await press();
    expect(DS.navigateToOngoingSessionScreen).toHaveBeenCalledTimes(1);
    expect(showAlert).not.toHaveBeenCalled();
  });

  it('goes by the clock at the press, not by the last render', async () => {
    await show({
      now: '2026-12-28T05:50',
      live: running('2026-12-27T19:00', '2026-12-27T23:40'),
    });
    expect(mockButton.accessibilityLabel).toBe(RUNNING_LABEL);
    // Nothing rendered since: no timer ran while the phone slept.
    jest.setSystemTime(at('2026-12-28T09:00'));
    act(() => mockButton.onPress());
    expect(mockMenu.isVisible).toBe(true);
    expect(line('Today')).toBe('First end the session from Dec 27');
    expect(DS.navigateToOngoingSessionScreen).not.toHaveBeenCalled();
  });

  it('is offered by Today when it turns up in the open menu', async () => {
    await show();
    await press();
    const live = running('2026-12-28T18:50', '2026-12-28T18:55');
    act(() => {
      // Not awaited: the write ends on a timer, and those are faked.
      Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, live).catch(() => {});
    });
    await settle();
    expect(line('Today')).toBe('Open the running session');
  });

  it('doesn’t count while the user is leaving it', async () => {
    mockIsLeaving = true;
    await show({live: running('2026-12-28T17:00', '2026-12-28T18:30')});
    expect(mockButton.accessibilityLabel).toBe(START_LABEL);
    expect(line('Today')).toBe('Monday, Dec 28. Add drinks as you go');
    await pick('Today');
    expect(DS.startLiveDrinkingSession).toHaveBeenCalledTimes(1);
  });
});

describe('a session left over', () => {
  const sunday = running('2026-12-27T19:00', '2026-12-27T23:40');

  it('brings the menu back, and says what has to happen first', async () => {
    await show({live: sunday});
    expect(mockButton.accessibilityLabel).toBe(START_LABEL);
    await press();
    expect(mockMenu.isVisible).toBe(true);
    expect(rows()).toEqual([
      ['Today', 'First end the session from Dec 27'],
      ['Yesterday', 'Still running, last drink: 23:40'],
      ['Another day', 'Pick the date, then add what you had'],
    ]);
  });

  it('says it in Czech', async () => {
    mockLocale = 'cs_cz';
    await show({live: sunday});
    expect(line('Dnes')).toBe('Nejdřív ukončete relaci z 27. 12.');
    expect(line('Včera')).toBe('Ještě běží, poslední drink: 23:40');
  });

  it('has a line for one without a drink', async () => {
    await show({live: running('2026-12-27T19:00')});
    expect(line('Yesterday')).toBe('Still running, no drinks yet');
  });

  it.each(['Today', 'Yesterday'])('is opened by %s', async row => {
    await show({
      live: sunday,
      sessions: {lunch: session('lunch', '2026-12-27T13:00')},
    });
    await pick(row);
    expect(DS.navigateToOngoingSessionScreen).toHaveBeenCalledTimes(1);
    expect(DS.startLiveDrinkingSession).not.toHaveBeenCalled();
    expect(DS.navigateToEditSessionScreen).not.toHaveBeenCalled();
    expect(mockSheet).toBeUndefined();
  });

  it('leaves yesterday alone when it’s from another day', async () => {
    await show({live: running('2026-12-25T19:00', '2026-12-25T23:00')});
    expect(line('Today')).toBe('First end the session from Dec 25');
    expect(line('Yesterday')).toBe('Sunday, Dec 27. Add what you had');
    await pick('Yesterday');
    expect(DS.getNewSessionToEdit).toHaveBeenCalledTimes(1);
    expect(DS.navigateToOngoingSessionScreen).not.toHaveBeenCalled();
  });
});

describe('which day is today', () => {
  it('is the new one after midnight', async () => {
    await show({now: '2026-12-29T01:00'});
    expect(line('Today')).toMatch(/^Tuesday, Dec 29\./);
    expect(line('Yesterday')).toMatch(/^Monday, Dec 28\./);
  });

  it('is still the old one for somebody whose day starts at six', async () => {
    await show({now: '2026-12-29T01:00', dayStartHour: 6});
    expect(line('Today')).toMatch(/^Monday, Dec 28\./);
    expect(line('Yesterday')).toMatch(/^Sunday, Dec 27\./);
  });
});

it.each(['Today', 'Yesterday', 'Another day'])(
  'makes no session for %s before the sessions have loaded',
  async row => {
    await show({sessions: null});
    await pick(row);
    expect(showAlert).toHaveBeenCalledWith(
      'Sessions not loaded',
      expect.any(String),
    );
    expect(DS.startLiveDrinkingSession).not.toHaveBeenCalled();
    expect(DS.getNewSessionToEdit).not.toHaveBeenCalled();
  },
);

describe('with the flag off', () => {
  it('asks Live or Edit, as before', async () => {
    await show({isOn: false});
    await press();
    expect(mockMenu.isVisible).toBe(true);
    expect(mockMenu.menuItems.map(({label}) => label)).toEqual([
      'Start a new session',
      undefined,
    ]);
    expect(mockMenu.menuItems.map(({text}) => text)).toEqual(['Live', 'Edit']);
  });

  it('offers a running session in the menu, as before', async () => {
    await show({isOn: false, live: running('2026-12-28T17:00')});
    expect(mockButton.accessibilityLabel).toBe(START_LABEL);
    await press();
    expect(mockMenu.isVisible).toBe(true);
    expect(mockMenu.menuItems.map(({label}) => label)).toEqual([
      'Ongoing sessions',
      'Start a new session',
    ]);
    expect(DS.navigateToOngoingSessionScreen).not.toHaveBeenCalled();
  });

  it('says which of the two was used', async () => {
    await show({isOn: false});
    await pick('Live');
    expect(jest.mocked(DS.startLiveDrinkingSession).mock.lastCall?.[2]).toBe(
      'plus_live',
    );
    await pick('Edit');
    expect(jest.mocked(DS.getNewSessionToEdit).mock.lastCall?.[3]).toBe(
      'plus_edit',
    );
  });
});
