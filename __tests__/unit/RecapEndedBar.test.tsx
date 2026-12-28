/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/** The bar on Home after the morning recap was saved: when it's there, and for how long. */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React, {Profiler, useSyncExternalStore} from 'react';
import {AccessibilityInfo, StyleSheet} from 'react-native';
import type {TextStyle} from 'react-native';
import RecapEndedBar from '@components/RecapEndedBar';
import getPlatform from '@libs/getPlatform';
import Navigation from '@libs/Navigation/Navigation';
import * as HomeLook from '@libs/Plus/homeLook';
import {clearRecapEndedNight} from '@userActions/MorningRecap';
import CONST from '@src/CONST';
import cs from '@src/languages/cs_cz';
import en from '@src/languages/en';
import NAVIGATORS from '@src/NAVIGATORS';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import SCREENS from '@src/SCREENS';
import type {
  DrinkingSession,
  HeldSessionDelete,
  RecapEndedNight,
} from '@src/types/onyx';
import {SAMPLE_NIGHTS} from '../utils/morningRecapNights';

const mockUserID = 'me';
const mockUseSyncExternalStore = useSyncExternalStore;
let mockOnyx: Record<string, unknown> = {};
const mockOnyxListeners = new Set<() => void>();
jest.mock('react-native-onyx', () => ({
  ...jest.requireActual<Record<string, unknown>>('react-native-onyx'),
  __esModule: true,
  useOnyx: (key: string) => [
    mockUseSyncExternalStore(
      listener => {
        mockOnyxListeners.add(listener);
        return () => mockOnyxListeners.delete(listener);
      },
      () => mockOnyx[key],
    ),
    {status: 'loaded'},
  ],
}));

let mockTopRoute: {
  name: string;
  params?: Record<string, unknown>;
};
const mockRouteListeners = new Set<() => void>();
jest.mock('@libs/Navigation/navigationRef', () => ({
  __esModule: true,
  default: {
    isReady: () => true,
    getRootState: () => ({routes: [mockTopRoute]}),
    addListener: (_type: string, listener: () => void) => {
      mockRouteListeners.add(listener);
      return () => mockRouteListeners.delete(listener);
    },
  },
}));
// Asked for as the modules load already.
jest.mock('@libs/getPlatform', () => ({
  __esModule: true,
  default: jest.fn(() => 'web'),
}));
jest.mock('@context/global/FirebaseContext', () => ({
  __esModule: true,
  useFirebase: () => ({auth: {currentUser: {uid: mockUserID}}}),
}));
jest.mock('@hooks/useSafeAreaInsets', () => ({
  __esModule: true,
  default: () => ({top: 59, bottom: 34, left: 0, right: 0}),
}));
jest.mock('@hooks/useOwnDayStartHour', () => ({
  __esModule: true,
  default: () => 0,
}));
jest.mock('@hooks/useThemeStyles', () => {
  const {defaultStyles} = jest.requireActual<{defaultStyles: unknown}>(
    '@styles/index',
  );
  return {__esModule: true, default: () => defaultStyles};
});
jest.mock('@hooks/useLocalize', () => {
  const {default: translate} = jest.requireActual<{
    default: (key: string) => string;
  }>('../utils/translateEn');
  return {
    __esModule: true,
    default: () => ({translate, preferredLocale: 'en'}),
  };
});
jest.mock('@components/Text', () => {
  const {Text} = jest.requireActual<{Text: React.ComponentType}>(
    'react-native',
  );
  return {__esModule: true, default: Text};
});
jest.mock('@components/Pressable', () => {
  const {Pressable} = jest.requireActual<{
    Pressable: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {__esModule: true, PressableWithFeedback: Pressable};
});
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn(), goBack: jest.fn()},
}));
jest.mock('@userActions/DrinkingSession', () => ({__esModule: true}));
jest.mock('@userActions/MorningRecap', () => ({
  __esModule: true,
  clearRecapEndedNight: jest.fn(),
}));
jest.mock('@userActions/SessionDelete', () => ({
  __esModule: true,
  isHeldByThisRun: ({runID}: HeldSessionDelete) => runID === 'this-run',
}));

const {night, sessionId} = SAMPLE_NIGHTS.fiveDrinks;
const {MORNING_RECAP_ENDED, CACHED_DRINKING_SESSIONS, HELD_SESSION_DELETE} =
  ONYXKEYS;
const {ENDED_BAR_TIME, ENDED_BAR_TIME_EXTENDED, ENDED_BAR_MAX_AGE} =
  CONST.MORNING_RECAP;
// 25 December 2026, 23:35 UTC: 00:35 in Prague.
const END = Date.UTC(2026, 11, 25, 23, 35);
const SESSION: DrinkingSession = {...night, ongoing: false, end_time: END};
const HELD: HeldSessionDelete = {
  userID: mockUserID,
  sessionId: 'another',
  sessionName: 'Sunday',
  runID: 'this-run',
};

function setOnyx(key: string, value: unknown) {
  act(() => {
    mockOnyx = {...mockOnyx, [key]: value};
    mockOnyxListeners.forEach(listener => listener());
  });
}
const setSession = (session: DrinkingSession | undefined) =>
  setOnyx(CACHED_DRINKING_SESSIONS, {
    [mockUserID]: session ? {[sessionId]: session} : {},
  });
const save = (changes: Partial<RecapEndedNight> = {}) =>
  setOnyx(MORNING_RECAP_ENDED, {
    sessionId,
    end_time: END,
    isAbout: true,
    saved_at: Date.now(),
    ...changes,
  });

const setPlatform = (platform: ReturnType<typeof getPlatform>) =>
  jest.mocked(getPlatform).mockReturnValue(platform);

const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms));
const goHome = () => act(() => HomeLook.enterHome());
const leaveHome = () => act(() => HomeLook.leaveHome());

const bar = () => screen.queryByTestId('recap-ended-bar');
const edit = () => screen.getByTestId('recap-ended-edit');
const hasNote = () => !!mockOnyx[MORNING_RECAP_ENDED];

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  setPlatform(CONST.PLATFORM.WEB);
  mockTopRoute = {name: NAVIGATORS.BOTTOM_TAB_NAVIGATOR};
  mockOnyx = {};
  HomeLook.leaveHome();
  jest.mocked(clearRecapEndedNight).mockImplementation(() => {
    mockOnyx = {...mockOnyx, [MORNING_RECAP_ENDED]: undefined};
    mockOnyxListeners.forEach(listener => listener());
  });
  setSession(SESSION);
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe('what it says', () => {
  it('names the night and its end, and opens it', () => {
    render(<RecapEndedBar />);
    goHome();
    save();
    expect(screen.getByText('Friday evening')).toBeTruthy();
    expect(screen.getByText('ended about 00:35')).toBeTruthy();
    // One sentence for a screen reader.
    expect(
      screen.getByLabelText('Friday evening ended about 00:35'),
    ).toBeTruthy();
    fireEvent.press(edit());
    expect(Navigation.navigate).toHaveBeenCalledTimes(1);
    expect(Navigation.navigate).toHaveBeenCalledWith(
      ROUTES.DRINKING_SESSION_SUMMARY.getRoute(sessionId),
    );
    expect(hasNote()).toBe(false);
    expect(bar()).toBeNull();
  });

  it('goes by the name they gave it, and the clock where it was', () => {
    render(<RecapEndedBar />);
    setSession({...SESSION, name: 'Kuba at 30', timezone: 'Asia/Tokyo'});
    goHome();
    save({isAbout: false});
    expect(screen.getByLabelText('Kuba at 30 ended at 08:35')).toBeTruthy();
  });

  it('in both languages', () => {
    const say = (
      {morningRecap}: Pick<typeof en, 'morningRecap'>,
      isAbout: boolean,
    ) => morningRecap.justEnded({time: '00:35', isAbout});
    expect(say(en, true)).toBe('ended about 00:35');
    expect(say(en, false)).toBe('ended at 00:35');
    expect(cs.morningRecap?.justEnded?.({time: '00:35', isAbout: true})).toBe(
      'asi do 00:35',
    );
    expect(cs.morningRecap?.justEnded?.({time: '00:35', isAbout: false})).toBe(
      'do 00:35',
    );
  });

  it('cuts a long name, not the time, and Edit is big enough to hit', () => {
    render(<RecapEndedBar />);
    goHome();
    save();
    const getStyle = (text: string) => {
      const {style, numberOfLines} = screen.getByText(text).props as {
        style: TextStyle;
        numberOfLines: number;
      };
      return {...StyleSheet.flatten(style), numberOfLines};
    };
    expect(getStyle('Friday evening')).toMatchObject({
      flexShrink: 1,
      numberOfLines: 1,
    });
    expect(getStyle('ended about 00:35')).toMatchObject({
      flexShrink: 0,
      numberOfLines: 1,
    });
    expect(
      StyleSheet.flatten((edit().props as {style: TextStyle}).style),
    ).toMatchObject({minWidth: 44, minHeight: 44});
  });

  it('is read out on iOS, which has no live regions', () => {
    const announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => {});
    render(<RecapEndedBar />);
    goHome();
    save();
    expect(announce).not.toHaveBeenCalled();
    screen.unmount();

    setPlatform(CONST.PLATFORM.IOS);
    render(<RecapEndedBar />);
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith('Friday evening ended about 00:35');
  });
});

describe('how long it stays', () => {
  it('counts from when Home is in front', () => {
    render(<RecapEndedBar />);
    save();
    wait(20 * 1000);
    expect(bar()).toBeNull();
    goHome();
    wait(ENDED_BAR_TIME - 1);
    expect(bar()).toBeTruthy();
    wait(1);
    expect(bar()).toBeNull();
    expect(hasNote()).toBe(false);
  });

  it.each<[string, string, string]>([
    ['the focus', 'focus', 'blur'],
    ['the pointer', 'pointerMove', 'pointerLeave'],
  ])('gives longer with %s on it', (_name, onto, off) => {
    render(<RecapEndedBar />);
    goHome();
    save();
    const target = () => (onto === 'focus' ? edit() : bar());
    wait(ENDED_BAR_TIME - 1);
    fireEvent(target() ?? edit(), onto);
    wait(ENDED_BAR_TIME_EXTENDED - 1);
    expect(bar()).toBeTruthy();
    fireEvent(target() ?? edit(), off);
    wait(ENDED_BAR_TIME - 1);
    expect(bar()).toBeTruthy();
    wait(1);
    expect(hasNote()).toBe(false);
  });

  it('gives longer with a screen reader, which the web never tells', async () => {
    const isOn = jest
      .spyOn(AccessibilityInfo, 'isScreenReaderEnabled')
      .mockResolvedValue(true);
    render(<RecapEndedBar />);
    goHome();
    save();
    await act(async () => {});
    expect(isOn).not.toHaveBeenCalled();
    screen.unmount();

    setPlatform(CONST.PLATFORM.ANDROID);
    render(<RecapEndedBar />);
    await act(async () => {});
    wait(ENDED_BAR_TIME_EXTENDED - 1);
    expect(bar()).toBeTruthy();
    wait(1);
    expect(hasNote()).toBe(false);
  });

  it('goes when Home is left, and does not come back', () => {
    render(<RecapEndedBar />);
    goHome();
    save();
    expect(bar()).toBeTruthy();
    leaveHome();
    expect(hasNote()).toBe(false);
    goHome();
    expect(bar()).toBeNull();
  });
});

describe('when it stays away', () => {
  it.each<[string, number, boolean]>([
    ['as old as it may be', ENDED_BAR_MAX_AGE, true],
    ['older than that', ENDED_BAR_MAX_AGE + 1, false],
    ['from the future', -1, false],
  ])('for a note %s: shown is %s', (_name, age, isShown) => {
    render(<RecapEndedBar />);
    save({saved_at: Date.now() - age});
    // Home decides, and it hasn't been there yet.
    expect(hasNote()).toBe(true);
    goHome();
    expect(!!bar()).toBe(isShown);
    expect(hasNote()).toBe(isShown);
  });

  it('lets the bar for a deleted session go first, and then has all its time', () => {
    render(<RecapEndedBar />);
    setOnyx(HELD_SESSION_DELETE, HELD);
    goHome();
    save();
    wait(ENDED_BAR_TIME + 1000);
    expect(bar()).toBeNull();
    expect(hasNote()).toBe(true);
    setOnyx(HELD_SESSION_DELETE, undefined);
    wait(ENDED_BAR_TIME - 1);
    expect(bar()).toBeTruthy();
    wait(1);
    expect(hasNote()).toBe(false);
  });

  it('does not wait for a delete of an earlier run, which has no bar', () => {
    render(<RecapEndedBar />);
    setOnyx(HELD_SESSION_DELETE, {...HELD, runID: 'another-run'});
    goHome();
    save();
    expect(bar()).toBeTruthy();
  });

  it('goes with its session', () => {
    render(<RecapEndedBar />);
    goHome();
    save();
    expect(bar()).toBeTruthy();
    setOnyx(HELD_SESSION_DELETE, {...HELD, sessionId});
    expect(bar()).toBeNull();
    expect(hasNote()).toBe(false);

    setOnyx(HELD_SESSION_DELETE, undefined);
    save();
    expect(bar()).toBeTruthy();
    setSession(undefined);
    expect(bar()).toBeNull();
    expect(hasNote()).toBe(false);
  });

  it('waits for sessions that are not loaded', () => {
    render(<RecapEndedBar />);
    setOnyx(CACHED_DRINKING_SESSIONS, undefined);
    goHome();
    save();
    expect(bar()).toBeNull();
    expect(hasNote()).toBe(true);
    setSession(SESSION);
    expect(bar()).toBeTruthy();
  });

  it('keeps out of the screens drinks are logged on', () => {
    render(<RecapEndedBar />);
    goHome();
    save();
    mockTopRoute = {
      name: NAVIGATORS.RIGHT_MODAL_NAVIGATOR,
      params: {screen: SCREENS.RIGHT_MODAL.DRINKING_SESSION},
    };
    act(() => mockRouteListeners.forEach(listener => listener()));
    expect(bar()).toBeNull();
  });
});

describe('without a note', () => {
  it('is only a region for a screen reader to watch', () => {
    render(<RecapEndedBar />);
    goHome();
    expect(screen.toJSON()).toMatchObject({
      props: {accessibilityLiveRegion: 'polite'},
      children: null,
    });
  });

  it('renders for no drink, and for no coming and going', () => {
    const onRender = jest.fn();
    render(
      <Profiler id="bar" onRender={onRender}>
        <RecapEndedBar />
      </Profiler>,
    );
    onRender.mockClear();
    goHome();
    setSession({...SESSION, ongoing: true, entries: {}});
    setOnyx(ONYXKEYS.ONGOING_SESSION_DATA, night);
    leaveHome();
    expect(onRender).not.toHaveBeenCalled();
  });
});
