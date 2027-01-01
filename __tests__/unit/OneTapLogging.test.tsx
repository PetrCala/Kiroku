/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * One-tap logging (docs/one-tap-logging.md) on the real session screen: the
 * window, the drink buttons, the line over them and the offer to undo, with
 * stand-ins for the session's writes.
 *
 * What this pins down is what a tap does. One tap is one drink at the serving
 * the button says, three are three, and a minus takes back exactly one, the
 * latest of its type.
 */
import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react-native';
import React, {useEffect, useState} from 'react';
import DrinkingSessionWindow from '@components/DrinkingSessionWindow';
import * as DS from '@userActions/DrinkingSession';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkButtonsLayout,
  DrinkingSession,
  DrinkingSessionList,
  DrinkKey,
  JoinedSession,
} from '@src/types/onyx';
import type {SessionEntry} from '@src/types/onyx/SessionEntries';

type AddParams = Partial<SessionEntry> & {drinkKey: DrinkKey; amount?: number};

// The session as the app's own cache has it: a write is in it at once, while
// the screen gets it with the next render.
const mockStore: {
  session: DrinkingSession;
  onChange?: () => void;
  added: number;
} = {session: {} as DrinkingSession, added: 0};

function mockWriteEntries(entries: Record<string, SessionEntry>) {
  mockStore.session = {...mockStore.session, entries};
  mockStore.onChange?.();
}

const mockPreferences = {
  drinks_to_units: {
    small_beer: 0.5,
    beer: 1,
    wine: 1,
    weak_shot: 0.5,
    strong_shot: 1,
    cocktail: 1.5,
    other: 1,
  },
};

jest.mock('@userActions/DrinkingSession', () => ({
  addSessionEntry: jest.fn(
    (_id: string, {drinkKey, amount, ts, volume_ml, abv}: AddParams) => {
      mockStore.added += 1;
      const entryId = `added-${mockStore.added}`;
      const at = ts ?? 1_700_100_000_000 + mockStore.added;
      mockWriteEntries({
        ...mockStore.session.entries,
        [entryId]: {
          ts: at,
          key: drinkKey,
          count: amount ?? 1,
          source: 'phone',
          author_uid: 'uid-A',
          target_uid: 'uid-A',
          created_at: at,
          ...(volume_ml === undefined ? {} : {volume_ml}),
          ...(abv === undefined ? {} : {abv}),
        },
      });
      return {entryId, ts: at};
    },
  ),
  editSessionEntry: jest.fn(
    (_id: string, entryId: string, patch: Partial<SessionEntry>) => {
      const entries = mockStore.session.entries ?? {};
      const entry = entries[entryId];
      if (entry) {
        mockWriteEntries({...entries, [entryId]: {...entry, ...patch}});
      }
    },
  ),
  removeSessionEntry: jest.fn((_id: string, entryId: string) =>
    mockWriteEntries(
      Object.fromEntries(
        Object.entries(mockStore.session.entries ?? {}).filter(
          ([id]) => id !== entryId,
        ),
      ),
    ),
  ),
  // The real rule, on the session as the cache has it.
  hasRoomForDrink: (_session: unknown, drinkKey: DrinkKey, amount: number) => {
    const units: Partial<Record<DrinkKey, number>> =
      mockPreferences.drinks_to_units;
    const taken = Object.values(mockStore.session.entries ?? {}).reduce(
      (sum, entry) => sum + (units[entry.key] ?? 0) * entry.count,
      0,
    );
    return taken + (units[drinkKey] ?? 0) * amount <= 99;
  },
}));
jest.mock('@libs/DrinkingSessionUtils', () => ({
  ...jest.requireActual<Record<string, unknown>>('@libs/DrinkingSessionUtils'),
  getDrinkingSessionData: () => mockStore.session,
}));

// Drinks whose removal waits for its undo: in the session, not on the screen.
let mockHeldIDs: string[] = [];
jest.mock('@hooks/useWithoutHeldDrinks', () => {
  const {useMemo} = require('react') as typeof React;
  type Copies = {session: DrinkingSession};
  function useMockWithoutHeldDrinks(_id: string, {session}: Copies) {
    return useMemo(
      () => ({
        session: {
          ...session,
          entries: Object.fromEntries(
            Object.entries(session.entries ?? {}).filter(
              ([id]) => !mockHeldIDs.includes(id),
            ),
          ),
        },
      }),
      [session],
    );
  }
  return {__esModule: true, default: useMockWithoutHeldDrinks};
});

let mockFlags: Record<string, boolean> = {};
jest.mock('@hooks/useFeatureFlag', () => ({
  __esModule: true,
  default: (flag: string) => !!mockFlags[flag],
}));
// The choice itself is `PreferencesDrinkButtons.test`'s.
let mockLayout: DrinkButtonsLayout;
jest.mock('@hooks/useDrinkButtonsLayout', () => ({
  __esModule: true,
  default: () => [mockLayout, jest.fn()],
}));
// The wheel's panel, only to see which of the two is on the screen.
jest.mock('@components/DrinkingSessionWindow/AddDrinkPanel', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<{testID?: string}>;
  };
  return {__esModule: true, default: () => <View testID="wheel-panel" />};
});

const mockAddJoinedRound = jest.fn();
jest.mock('@hooks/useAddJoinedRound', () => ({
  __esModule: true,
  default: () => mockAddJoinedRound,
}));
jest.mock('@hooks/useAddRound', () => ({
  __esModule: true,
  default: () => jest.fn(),
}));
let mockJoinedSession: JoinedSession | undefined;
jest.mock('@hooks/useJoinedSession', () => ({
  __esModule: true,
  default: () => mockJoinedSession,
}));
let mockSessions: DrinkingSessionList | undefined;
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => mockSessions,
}));
jest.mock('@hooks/useUsualDrinks', () => ({
  __esModule: true,
  default: () => undefined,
}));

jest.mock('@userActions/SharedSessionOps', () => ({
  dismissSessionOpRejection: jest.fn(),
}));
jest.mock('@userActions/SessionDelete', () => ({
  __esModule: true,
  holdSessionDelete: jest.fn(),
}));
jest.mock('@userActions/App', () => ({setLoadingText: jest.fn()}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'uid-A'}}}),
}));
jest.mock('@react-navigation/native', () => ({useIsFocused: () => true}));
jest.mock('@libs/Navigation/Navigation', () => ({navigate: jest.fn()}));
jest.mock('@libs/ErrorUtils', () => ({raiseAppError: jest.fn()}));
jest.mock('@libs/Log', () => ({warn: jest.fn(), info: jest.fn()}));
jest.mock('@libs/getPlatform', () => ({
  __esModule: true,
  default: () => 'web',
}));
jest.mock('@hooks/useShouldShowCaptureUI', () => ({
  __esModule: true,
  default: () => true,
}));
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => mockPreferences,
}));
jest.mock('@hooks/useSessionDescription', () => ({
  __esModule: true,
  default: () => ({name: 'Session', day: 'Dec 11', units: '3 units'}),
}));
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({windowHeight: 900, windowWidth: 400}),
}));
// Every style is its own name, so that a test can ask which are on a button.
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () =>
    new Proxy(
      {},
      {
        get: (_target, key) => {
          const style = () => ({});
          return Object.assign(style, {[String(key)]: true});
        },
      },
    ),
}));
jest.mock('@hooks/useStyleUtils', () => ({
  __esModule: true,
  default: () => ({
    getMinimumHeight: (minHeight: number) => ({minHeight}),
    getMaximumHeight: (maxHeight: number) => ({maxHeight}),
    getWidthAndHeightStyle: () => ({}),
  }),
}));
jest.mock('@hooks/useTheme', () => ({
  __esModule: true,
  default: () => ({text: '#000000', icon: '#000000', appBG: '#ffffff'}),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}));

// The parts of the screen that have nothing to do with logging.
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
// The shared session reads and the people control are not what this test is
// about; they reach the API stack and the avatar image.
jest.mock('@hooks/useOpenSharedSession', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useOpenJoinedSession', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@components/DrinkingSessionWindow/EveryoneTab', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/JoinedSession/LeaveJoinedSessionModal', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkingSessionWindow/LivePeopleButton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/ProfileImage', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Icon/KirokuIcons', () => ({__esModule: true}));
jest.mock('@components/BottomActionBar', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Button', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/ConfirmModal', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkTypesView', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/ElapsedTime', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/FillerView', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/HeaderWithBackButton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/OfflineIndicator', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/SessionDetailsWindow', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkingSessionWindow/SessionDetailsTab', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkingSessionWindow/SessionHeader', () => ({
  __esModule: true,
  default: () => null,
}));
// The tabs, as a button each.
jest.mock('@components/DrinkingSessionWindow/SessionTabs', () => {
  const {TouchableOpacity} = require('react-native') as {
    TouchableOpacity: React.ComponentType<Record<string, unknown>>;
  };
  return {
    __esModule: true,
    default: ({onTabPress}: {onTabPress: (tab: string) => void}) => (
      <>
        <TouchableOpacity
          accessibilityRole="button"
          testID="tab-add"
          onPress={() => onTabPress('add')}
        />
        <TouchableOpacity
          accessibilityRole="button"
          testID="tab-details"
          onPress={() => onTabPress('details')}
        />
      </>
    ),
  };
});
// The swipe between the tabs: the tabs inside it are what is under test.
// The tabs' position is a shared value, and worklets' native part can't start
// in a test.
jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);
jest.mock('@components/DrinkingSessionWindow/SessionTabPager', () => ({
  __esModule: true,
  default: ({
    activeTab,
    addPanel,
    detailsPanel,
  }: {
    activeTab: string;
    addPanel: React.ReactNode;
    detailsPanel: React.ReactNode;
  }) => (
    <>
      {addPanel}
      {activeTab === 'details' && detailsPanel}
    </>
  ),
}));

type TouchableProps = {
  onPress?: () => void;
  testID?: string;
  accessibilityLabel?: string;
  disabled?: boolean;
  children?: React.ReactNode;
};

jest.mock('@components/Pressable', () => {
  const {TouchableOpacity} = require('react-native') as {
    TouchableOpacity: React.ComponentType<
      TouchableProps & {accessibilityRole?: string}
    >;
  };
  return {
    __esModule: true,
    PressableWithFeedback: ({
      onPress,
      testID,
      accessibilityLabel,
      disabled,
      children,
    }: TouchableProps) => (
      <TouchableOpacity
        accessibilityRole="button"
        onPress={onPress}
        testID={testID}
        disabled={disabled}
        accessibilityLabel={accessibilityLabel}>
        {children}
      </TouchableOpacity>
    ),
  };
});
jest.mock('@components/DrinkingSessionWindow/SessionDrinksSheet', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<{testID?: string}>;
  };
  return {
    __esModule: true,
    default: ({isVisible}: {isVisible: boolean}) =>
      isVisible ? <View testID="all-drinks-sheet" /> : null,
  };
});
jest.mock('@components/DrinkingSessionWindow/SessionListRow', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkingSessionWindow/DrinkSheet', () => ({
  __esModule: true,
  default: () => null,
}));

const SESSION_ID = '-Nsession1';
const START = Date.UTC(2023, 10, 14, 20, 0, 0);
const MINUTE = 60_000;
const {DRINK_BUTTONS_MODE_MS, DRINK_BUTTONS_DOUBLE_TAP_MS} = CONST.SESSION;

function drinkEntry(overrides: Partial<SessionEntry> = {}): SessionEntry {
  return {
    ts: START,
    key: 'beer',
    count: 1,
    source: CONST.SESSION.ENTRY_SOURCE.PHONE,
    author_uid: 'uid-A',
    target_uid: 'uid-A',
    created_at: START,
    ...overrides,
  };
}

function Screen() {
  const [session, setSession] = useState(mockStore.session);

  useEffect(() => {
    mockStore.onChange = () => setSession(mockStore.session);
  }, []);

  return (
    <DrinkingSessionWindow
      onNavigateBack={() => {}}
      sessionId={SESSION_ID}
      session={session}
      onyxKey={ONYXKEYS.ONGOING_SESSION_DATA}
      type={CONST.SESSION.TYPES.LIVE}
    />
  );
}

function renderScreen(
  entries: Record<string, SessionEntry> = {},
  overrides: Partial<DrinkingSession> = {},
) {
  mockStore.session = {
    id: SESSION_ID,
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    start_time: START,
    end_time: START,
    blackout: false,
    note: '',
    ongoing: true,
    entries,
    ...overrides,
  };
  render(<Screen />);
}

const button = (drinkKey: DrinkKey) =>
  screen.getByTestId(`session-one-tap-${drinkKey}`);
const tapDrink = (drinkKey: DrinkKey) => fireEvent.press(button(drinkKey));
const countOn = (drinkKey: DrinkKey) => {
  const pill = screen.queryByTestId(`session-one-tap-count-${drinkKey}`);
  return pill ? Number(pill.props.children) : undefined;
};
const servingOn = (drinkKey: DrinkKey) =>
  screen.queryByTestId(`session-one-tap-serving-${drinkKey}`)?.props
    .children as string | undefined;
const isDisabled = (drinkKey: DrinkKey) =>
  !!screen.queryByRole('button', {
    name: button(drinkKey).props.accessibilityLabel as string,
    disabled: true,
  });
const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms));
const pressPill = (testID = 'session-take-back') => {
  // Later than the press before it, as by a person who reads what it did.
  wait(DRINK_BUTTONS_DOUBLE_TAP_MS);
  fireEvent.press(screen.getByTestId(testID));
};
const hint = () =>
  screen.queryByTestId('session-one-tap-hint')?.props.children as
    string | undefined;
const entryIds = () => Object.keys(mockStore.session.entries ?? {});

describe('one-tap logging', () => {
  // Inside the describe so these run before RNTL's top-level cleanup hook,
  // which would otherwise unmount under fake timers and hang.
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockFlags = {ONE_TAP_LOGGING: true};
    mockHeldIDs = [];
    mockPreferences.drinks_to_units.weak_shot = 0.5;
    mockLayout = CONST.SESSION.DRINK_BUTTONS_LAYOUTS.ROWS;
    mockStore.added = 0;
    mockStore.onChange = undefined;
    mockSessions = undefined;
    mockJoinedSession = undefined;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('with the flag off', () => {
    it('has the wheel, the last drink and the drinks by type', () => {
      mockFlags = {};
      renderScreen({a: drinkEntry(), b: drinkEntry({ts: START + MINUTE})});

      expect(screen.getByTestId('wheel-panel')).toBeTruthy();
      expect(screen.getByTestId('session-drink-strip')).toBeTruthy();
      expect(screen.getByTestId('session-tally-beer')).toBeTruthy();
      expect(screen.queryByTestId('session-one-tap-panel')).toBeNull();
      expect(screen.queryByTestId('session-take-back')).toBeNull();
    });
  });

  describe('the screen', () => {
    it('has a button for every drink in place of the wheel and the last drink', () => {
      renderScreen({a: drinkEntry()});

      expect(screen.queryByTestId('wheel-panel')).toBeNull();
      expect(screen.queryByTestId('session-drink-strip')).toBeNull();
      expect(screen.queryByTestId('session-tally-beer')).toBeNull();
      expect(
        within(screen.getByTestId('session-one-tap-rows'))
          .getAllByRole('button')
          .map(row => row.props.testID as string),
      ).toEqual([
        'session-one-tap-beer',
        'session-one-tap-wine',
        'session-one-tap-small_beer',
        'session-one-tap-strong_shot',
        'session-one-tap-cocktail',
        'session-one-tap-weak_shot',
        'session-one-tap-other',
      ]);
    });

    it('has the way to every drink from the first drink on', () => {
      renderScreen();
      expect(screen.queryByTestId('session-drinks-door')).toBeNull();

      tapDrink('beer');
      fireEvent.press(screen.getByTestId('session-drinks-door'));

      expect(screen.getByTestId('all-drinks-sheet')).toBeTruthy();
    });

    it('is tiles when that is the choice, with the same buttons', () => {
      mockLayout = CONST.SESSION.DRINK_BUTTONS_LAYOUTS.TILES;
      renderScreen({a: drinkEntry()});

      expect(screen.queryByTestId('session-one-tap-rows')).toBeNull();
      const tiles = screen.getByTestId('session-one-tap-tiles');
      expect(within(tiles).getAllByRole('button')).toHaveLength(6);
      expect(
        within(button('other')).getByText(
          'morningRecap.question.somethingElse',
        ),
      ).toBeTruthy();

      tapDrink('beer');
      expect(countOn('beer')).toBe(2);
    });
  });

  describe('adding', () => {
    it('logs one drink per tap, without a serving when it is the default', () => {
      renderScreen();

      tapDrink('wine');

      expect(DS.addSessionEntry).toHaveBeenCalledTimes(1);
      expect(DS.addSessionEntry).toHaveBeenCalledWith(
        SESSION_ID,
        expect.objectContaining({drinkKey: 'wine', amount: 1}),
      );
      expect(mockStore.session.entries?.['added-1']).not.toHaveProperty(
        'volume_ml',
      );
      expect(countOn('wine')).toBe(1);
      expect(screen.getByTestId('session-total-units').props.children).toBe(1);
    });

    it('logs three for three quick taps', () => {
      renderScreen();

      // All before the screen has rendered any of them.
      act(() => {
        tapDrink('beer');
        tapDrink('beer');
        tapDrink('beer');
      });

      expect(DS.addSessionEntry).toHaveBeenCalledTimes(3);
      expect(countOn('beer')).toBe(3);
    });

    it('takes the serving of the latest of the type, and says so', () => {
      renderScreen({
        a: drinkEntry({volume_ml: 300, abv: 0.04}),
        b: drinkEntry({ts: START + MINUTE, volume_ml: 400, abv: 0.05}),
      });

      expect(servingOn('beer')).toContain('"ml":400,"abv":5');
      expect(servingOn('wine')).toBeUndefined();

      tapDrink('beer');
      expect(DS.addSessionEntry).toHaveBeenCalledWith(
        SESSION_ID,
        expect.objectContaining({volume_ml: 400, abv: 0.05}),
      );
    });

    it('takes the serving of an earlier night when tonight has none', () => {
      mockSessions = {
        earlier: {
          id: 'earlier',
          schema_version: CONST.SESSION.SCHEMA_VERSION,
          start_time: START - 86_400_000,
          end_time: START - 80_000_000,
          entries: {
            x: drinkEntry({ts: START - 86_000_000, volume_ml: 330, abv: 0.07}),
          },
        } as unknown as DrinkingSession,
      };
      renderScreen();

      expect(servingOn('beer')).toContain('"ml":330,"abv":7');
      tapDrink('beer');
      expect(DS.addSessionEntry).toHaveBeenCalledWith(
        SESSION_ID,
        expect.objectContaining({volume_ml: 330, abv: 0.07}),
      );
    });

    it('counts drinks and not entries, and shows nothing at zero', () => {
      renderScreen({a: drinkEntry({count: 3}), b: drinkEntry()});

      expect(countOn('beer')).toBe(4);
      expect(countOn('wine')).toBeUndefined();
      expect(button('beer').props.accessibilityLabel).toContain(
        'oneTapLogging.addDrink:{"drinkKey":"beer","count":4}',
      );
    });

    it('stops at the limit, drink by drink', () => {
      renderScreen({a: drinkEntry({count: CONST.MAX_ALLOWED_UNITS - 1})});

      expect(isDisabled('beer')).toBe(false);
      expect(isDisabled('cocktail')).toBe(true);

      tapDrink('cocktail');
      expect(DS.addSessionEntry).not.toHaveBeenCalled();

      tapDrink('beer');
      expect(isDisabled('beer')).toBe(true);
      expect(isDisabled('small_beer')).toBe(true);
    });
  });

  describe('what takes up room', () => {
    it('is also a drink whose removal can still be undone', () => {
      mockHeldIDs = ['held'];
      renderScreen({
        many: drinkEntry({count: CONST.MAX_ALLOWED_UNITS - 1}),
        held: drinkEntry({key: 'wine'}),
      });

      expect(countOn('wine')).toBeUndefined();
      expect(isDisabled('beer')).toBe(true);
    });

    it('is also a drink that is only in the stored copy so far', () => {
      mockFlags = {
        ONE_TAP_LOGGING: true,
        JOINED_SESSIONS: true,
        SESSION_OPS: true,
        SESSIONS_V2_SCHEMA: true,
      };
      const entries = {
        many: drinkEntry({count: CONST.MAX_ALLOWED_UNITS - 1}),
      };
      mockSessions = {
        [SESSION_ID]: {
          id: SESSION_ID,
          schema_version: CONST.SESSION.SCHEMA_VERSION,
          start_time: START,
          end_time: START,
          entries: {...entries, poured: drinkEntry({poured_by: 'uid-B'})},
        } as unknown as DrinkingSession,
      };
      renderScreen(entries);

      expect(isDisabled('beer')).toBe(true);
    });

    it('is not asked of a type the user counts as nothing: it cannot be added', () => {
      mockPreferences.drinks_to_units.weak_shot = 0;
      renderScreen();

      expect(isDisabled('weak_shot')).toBe(true);
      expect(isDisabled('beer')).toBe(false);
    });
  });

  describe('the way to every drink', () => {
    it('gives way to the note about a drink from somebody else', () => {
      mockFlags = {
        ONE_TAP_LOGGING: true,
        JOINED_SESSIONS: true,
        SESSION_OPS: true,
        SESSIONS_V2_SCHEMA: true,
      };
      mockSessions = {};
      const entries = {own: drinkEntry()};
      renderScreen(entries);
      expect(screen.getByTestId('session-drinks-door')).toBeTruthy();

      act(() =>
        mockWriteEntries({
          ...entries,
          poured: drinkEntry({poured_by: 'uid-B'}),
        }),
      );
      expect(screen.getByTestId('poured-drink-note')).toBeTruthy();
      expect(screen.queryByTestId('session-drinks-door')).toBeNull();

      wait(CONST.JOINED_SESSION.POURED_NOTE_MS);
      expect(screen.queryByTestId('poured-drink-note')).toBeNull();
      expect(screen.getByTestId('session-drinks-door')).toBeTruthy();
    });
  });

  describe('taking back', () => {
    const EVENING = {
      late: drinkEntry({ts: START + 2 * MINUTE}),
      early: drinkEntry(),
      wine: drinkEntry({key: 'wine', ts: START + MINUTE}),
    };

    it('takes the latest of the type, and undo puts that one back', () => {
      renderScreen(EVENING);
      pressPill();
      expect(hint()).toBe('oneTapLogging.takeBackHint');
      expect(button('beer').props.accessibilityLabel).toBe(
        'oneTapLogging.removeDrink:{"drinkKey":"beer","count":2}',
      );

      tapDrink('beer');

      expect(entryIds().sort()).toEqual(['early', 'wine']);
      expect(DS.addSessionEntry).not.toHaveBeenCalled();
      // The offer has the place of the way to every drink.
      expect(screen.queryByTestId('session-drinks-door')).toBeNull();

      fireEvent.press(screen.getByTestId('session-undo'));
      expect(countOn('beer')).toBe(2);
      expect(mockStore.session.entries?.['added-1']?.ts).toBe(
        START + 2 * MINUTE,
      );
      expect(screen.getByTestId('session-drinks-door')).toBeTruthy();
    });

    it('takes two for two quick taps', () => {
      renderScreen(EVENING);
      pressPill();

      act(() => {
        tapDrink('beer');
        tapDrink('beer');
      });

      expect(entryIds()).toEqual(['wine']);
      expect(DS.removeSessionEntry).toHaveBeenCalledTimes(2);
    });

    it('does the same on the tiles', () => {
      mockLayout = CONST.SESSION.DRINK_BUTTONS_LAYOUTS.TILES;
      renderScreen({...EVENING, other: drinkEntry({key: 'other'})});
      pressPill();

      tapDrink('beer');
      tapDrink('other');

      expect(entryIds().sort()).toEqual(['early', 'wine']);
      expect(isDisabled('other')).toBe(true);
      expect(isDisabled('cocktail')).toBe(true);
      expect(DS.addSessionEntry).not.toHaveBeenCalled();
    });

    it('does not undo past the limit, and says so', () => {
      renderScreen({many: drinkEntry({count: CONST.MAX_ALLOWED_UNITS})});
      pressPill();
      tapDrink('beer');
      pressPill();
      tapDrink('wine');

      fireEvent.press(screen.getByTestId('session-undo'));

      expect(countOn('beer')).toBe(CONST.MAX_ALLOWED_UNITS - 1);
      expect(screen.getByTestId('session-total-units').props.children).toBe(
        CONST.MAX_ALLOWED_UNITS,
      );
      expect(
        screen.getByText(
          `morningRecap.question.full:{"maxUnits":${CONST.MAX_ALLOWED_UNITS}}`,
        ),
      ).toBeTruthy();
      expect(screen.queryByTestId('session-drinks-door')).toBeNull();
      wait(CONST.SESSION.UNDO_WINDOW_MS);
      expect(screen.getByTestId('session-drinks-door')).toBeTruthy();
    });

    it('has nothing to tap where there is no drink', () => {
      renderScreen(EVENING);
      expect(isDisabled('cocktail')).toBe(false);
      pressPill();

      expect(isDisabled('beer')).toBe(false);
      expect(isDisabled('cocktail')).toBe(true);
      tapDrink('cocktail');
      expect(DS.removeSessionEntry).not.toHaveBeenCalled();
      expect(DS.addSessionEntry).not.toHaveBeenCalled();
    });

    it('takes one off an entry of several, and undo gives that one back', () => {
      renderScreen({many: drinkEntry({count: 3})});
      pressPill();

      tapDrink('beer');
      expect(countOn('beer')).toBe(2);
      expect(DS.removeSessionEntry).not.toHaveBeenCalled();

      tapDrink('beer');
      expect(countOn('beer')).toBe(1);

      fireEvent.press(screen.getByTestId('session-undo'));
      expect(countOn('beer')).toBe(2);
      expect(entryIds()).toEqual(['many']);
    });

    it('gives the one back as a drink when its entry has gone meanwhile', () => {
      renderScreen({many: drinkEntry({count: 2})});
      pressPill();
      tapDrink('beer');
      act(() => mockWriteEntries({}));

      fireEvent.press(screen.getByTestId('session-undo'));

      expect(countOn('beer')).toBe(1);
      expect(DS.addSessionEntry).toHaveBeenCalledWith(
        SESSION_ID,
        expect.objectContaining({drinkKey: 'beer', amount: 1, ts: START}),
      );
    });

    it('ends on Done, and a tap adds again', () => {
      renderScreen(EVENING);
      pressPill();
      pressPill();

      expect(hint()).toBeUndefined();
      tapDrink('beer');
      expect(DS.addSessionEntry).toHaveBeenCalledTimes(1);
    });

    it('does not come and go with one double tap', () => {
      renderScreen(EVENING);
      pressPill();
      fireEvent.press(screen.getByTestId('session-take-back'));

      expect(hint()).toBe('oneTapLogging.takeBackHint');
    });

    it('ends after 8 quiet seconds, which a removal and an undo start over', () => {
      renderScreen(EVENING);
      pressPill();

      wait(DRINK_BUTTONS_MODE_MS - 1000);
      tapDrink('beer');
      wait(3000);
      fireEvent.press(screen.getByTestId('session-undo'));
      wait(DRINK_BUTTONS_MODE_MS - 1);
      expect(hint()).toBe('oneTapLogging.takeBackHint');

      wait(1);
      expect(hint()).toBeUndefined();

      // The finger was on its way to a minus.
      tapDrink('beer');
      expect(DS.addSessionEntry).toHaveBeenCalledTimes(1);
      wait(DRINK_BUTTONS_DOUBLE_TAP_MS);
      tapDrink('beer');
      expect(DS.addSessionEntry).toHaveBeenCalledTimes(2);
    });

    it('ends when another tab is opened', () => {
      renderScreen(EVENING);
      pressPill();
      fireEvent.press(screen.getByTestId('tab-details'));
      fireEvent.press(screen.getByTestId('tab-add'));

      expect(hint()).toBeUndefined();
    });
  });

  describe('a round', () => {
    const JOINED = {
      members: {
        'uid-A': {joined_at: START, status: 'active'},
        'uid-B': {joined_at: START, status: 'active'},
      },
    } as unknown as JoinedSession;

    beforeEach(() => {
      mockJoinedSession = JOINED;
      mockAddJoinedRound.mockReturnValue({
        entryId: 'round-drink',
        ts: START,
        targetIDs: ['uid-B'],
      });
    });

    it('is only offered with somebody else in the session', () => {
      mockJoinedSession = undefined;
      renderScreen();

      expect(screen.queryByTestId('session-one-tap-round')).toBeNull();
    });

    it('is logged by the next tap on a drink, once', () => {
      renderScreen({}, {joined_id: 'joined-1'});
      pressPill('session-one-tap-round');
      expect(hint()).toBe('oneTapLogging.roundHint');
      expect(screen.queryByTestId('session-take-back')).toBeNull();

      act(() => {
        tapDrink('beer');
        tapDrink('beer');
      });

      expect(mockAddJoinedRound).toHaveBeenCalledTimes(1);
      expect(mockAddJoinedRound).toHaveBeenCalledWith('beer', {});
      expect(DS.addSessionEntry).not.toHaveBeenCalled();
      expect(hint()).toBeUndefined();
      expect(screen.getByTestId('session-undo-toast')).toBeTruthy();

      wait(DRINK_BUTTONS_DOUBLE_TAP_MS);
      tapDrink('beer');
      expect(DS.addSessionEntry).toHaveBeenCalledTimes(1);
    });

    it('is over once the others have left, also when they come back', () => {
      renderScreen({}, {joined_id: 'joined-1'});
      pressPill('session-one-tap-round');

      mockJoinedSession = undefined;
      act(() => mockWriteEntries({}));
      expect(hint()).toBeUndefined();

      mockJoinedSession = JOINED;
      act(() => mockWriteEntries({}));
      expect(screen.getByTestId('session-one-tap-round')).toBeTruthy();
      expect(hint()).toBeUndefined();

      tapDrink('beer');
      expect(mockAddJoinedRound).not.toHaveBeenCalled();
      expect(DS.addSessionEntry).toHaveBeenCalledTimes(1);
    });

    it('is a drink for the user alone when the others have just left', () => {
      mockAddJoinedRound.mockReturnValue(undefined);
      renderScreen({}, {joined_id: 'joined-1'});
      pressPill('session-one-tap-round');

      tapDrink('beer');

      expect(mockAddJoinedRound).toHaveBeenCalledTimes(1);
      expect(DS.addSessionEntry).toHaveBeenCalledTimes(1);
      expect(countOn('beer')).toBe(1);
      expect(screen.queryByTestId('session-undo-toast')).toBeNull();
    });

    it('is read out with how many of the drink there are', () => {
      renderScreen({a: drinkEntry({count: 2})}, {joined_id: 'joined-1'});
      pressPill('session-one-tap-round');

      expect(button('beer').props.accessibilityLabel).toBe(
        'sharedSessionTable.roundButtonLabel:{"drink":"drinks.beer","count":2}, oneTapLogging.inSession:{"count":2}',
      );
      expect(button('wine').props.accessibilityLabel).toBe(
        'sharedSessionTable.roundButtonLabel:{"drink":"drinks.wine","count":2}',
      );
    });

    it('can be called off, and is after 8 quiet seconds', () => {
      renderScreen({}, {joined_id: 'joined-1'});
      pressPill('session-one-tap-round');
      pressPill('session-one-tap-round');
      expect(hint()).toBeUndefined();

      pressPill('session-one-tap-round');
      wait(DRINK_BUTTONS_MODE_MS);
      expect(hint()).toBeUndefined();

      wait(DRINK_BUTTONS_DOUBLE_TAP_MS);
      tapDrink('beer');
      expect(mockAddJoinedRound).not.toHaveBeenCalled();
      expect(DS.addSessionEntry).toHaveBeenCalledTimes(1);
    });
  });
});
