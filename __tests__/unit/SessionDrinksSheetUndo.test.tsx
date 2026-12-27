/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Removing a drink from the sheet of every drink ("All"), and the offer to undo
 * it, on the real session screen: the window, its list, the sheet, the rows and
 * the offer, with stand-ins for the session's writes.
 *
 * What this pins down is that the screen and the sheet share one offer. It shows
 * in one place at a time, runs on one clock, and puts the drink back once.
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
import type {DrinkingSession} from '@src/types/onyx';
import type {SessionEntry} from '@src/types/onyx/SessionEntries';

type RestoreParams = {drinkKey: SessionEntry['key']; ts: number};

// The session's writes. The screen under test applies them to what it holds.
const mockWrites: {
  remove?: (entryId: string) => void;
  add?: (params: RestoreParams) => {entryId: string};
} = {};
jest.mock('@userActions/DrinkingSession', () => ({
  removeSessionEntry: jest.fn((_sessionId: string, entryId: string) =>
    mockWrites.remove?.(entryId),
  ),
  addSessionEntry: jest.fn((_sessionId: string, params: RestoreParams) =>
    mockWrites.add?.(params),
  ),
  editSessionEntry: jest.fn(),
}));

// Deleting the whole session, which nothing here does.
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
jest.mock('@libs/Log', () => ({warn: jest.fn()}));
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
  default: () => undefined,
}));
jest.mock('@hooks/useSessionDescription', () => ({
  __esModule: true,
  default: () => ({name: 'Session', day: 'Dec 11', units: '3 units'}),
}));
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({windowHeight: 900, windowWidth: 400}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
jest.mock('@hooks/useStyleUtils', () => ({
  __esModule: true,
  default: () => ({
    getMinimumHeight: (minHeight: number) => ({minHeight}),
    getMaximumHeight: (maxHeight: number) => ({maxHeight}),
  }),
}));
jest.mock('@hooks/useTheme', () => ({
  __esModule: true,
  default: () => ({text: '#000000', icon: '#000000'}),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));

// The parts of the screen that have nothing to do with a removal.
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
jest.mock('@components/DrinkingSessionWindow/AddDrinkPanel', () => ({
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
jest.mock('@components/DrinkingSessionWindow/SessionSummaryRow', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkingSessionWindow/SessionTabs', () => ({
  __esModule: true,
  default: () => null,
}));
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

jest.mock('@components/Pressable', () => {
  const {TouchableOpacity} = require('react-native') as {
    TouchableOpacity: React.ComponentType<{
      onPress?: () => void;
      testID?: string;
      accessibilityLabel?: string;
      accessibilityRole?: string;
      children?: React.ReactNode;
    }>;
  };
  return {
    __esModule: true,
    PressableWithFeedback: ({
      onPress,
      testID,
      accessibilityLabel,
      children,
    }: {
      onPress?: () => void;
      testID?: string;
      accessibilityLabel?: string;
      children?: React.ReactNode;
    }) => (
      <TouchableOpacity
        accessibilityRole="button"
        onPress={onPress}
        testID={testID}
        accessibilityLabel={accessibilityLabel}>
        {children}
      </TouchableOpacity>
    ),
  };
});

// A gesture does not run under jest: a row that can be pressed, plus a button
// that does what a completed swipe does.
jest.mock('@components/DrinkingSessionWindow/SwipeToRemoveRow', () => {
  const {TouchableOpacity, View} = require('react-native') as {
    TouchableOpacity: React.ComponentType<{
      onPress?: () => void;
      testID?: string;
      accessibilityRole?: string;
      children?: React.ReactNode;
    }>;
    View: React.ComponentType<{children?: React.ReactNode}>;
  };
  return {
    __esModule: true,
    default: ({
      onPress,
      onRemove,
      testID,
      children,
    }: {
      onPress: () => void;
      onRemove: () => void;
      testID?: string;
      children?: React.ReactNode;
    }) => (
      <View>
        <TouchableOpacity
          accessibilityRole="button"
          onPress={onPress}
          testID={testID}>
          {children}
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="button"
          onPress={onRemove}
          testID={`swipe-${testID}`}
        />
      </View>
    ),
  };
});

jest.mock('@components/DrinkingSessionWindow/DrinkSheet', () => {
  const {TouchableOpacity, View} = require('react-native') as {
    TouchableOpacity: React.ComponentType<{
      onPress?: () => void;
      testID?: string;
      accessibilityRole?: string;
    }>;
    View: React.ComponentType<{testID?: string; children?: React.ReactNode}>;
  };
  return {
    __esModule: true,
    default: ({
      isVisible,
      entries: [entry],
      onRemove,
    }: {
      isVisible: boolean;
      entries: Array<{id: string}>;
      onRemove: (entry: {id: string}) => void;
    }) =>
      isVisible && entry ? (
        <View testID={`sheet-${entry.id}`}>
          <TouchableOpacity
            accessibilityRole="button"
            testID="drink-sheet-remove"
            onPress={() => onRemove(entry)}
          />
        </View>
      ) : null,
  };
});

// A modal shows its children while it is up, and says when it has gone.
jest.mock('@components/Modal', () => {
  const {useEffect: useMockEffect, useRef: useMockRef} = require('react') as {
    useEffect: typeof useEffect;
    useRef: (value: boolean) => {current: boolean};
  };
  return {
    __esModule: true,
    default: function MockModal({
      isVisible,
      onModalHide,
      children,
    }: {
      isVisible: boolean;
      onModalHide?: () => void;
      children?: React.ReactNode;
    }) {
      const wasVisible = useMockRef(isVisible);
      useMockEffect(() => {
        const hasClosed = wasVisible.current && !isVisible;
        wasVisible.current = isVisible;
        if (hasClosed) {
          onModalHide?.();
        }
      }, [isVisible, onModalHide, wasVisible]);
      return isVisible ? children : null;
    },
  };
});

// Layout does not happen under jest, so the list's content reports its size
// when a test fires `layout` on it.
const mockScrollToEnd = jest.fn();
jest.mock('@components/ScrollView', () => {
  const {forwardRef, useImperativeHandle} = require('react') as {
    forwardRef: typeof React.forwardRef;
    useImperativeHandle: typeof React.useImperativeHandle;
  };
  const {View} = require('react-native') as {
    View: React.ComponentType<{
      testID?: string;
      onLayout?: () => void;
      children?: React.ReactNode;
    }>;
  };
  function MockScrollView(
    {
      onContentSizeChange,
      children,
    }: {onContentSizeChange?: () => void; children?: React.ReactNode},
    ref: React.ForwardedRef<{scrollToEnd: () => void}>,
  ) {
    useImperativeHandle(ref, () => ({scrollToEnd: mockScrollToEnd}));
    return (
      <View testID="drinks-list" onLayout={onContentSizeChange}>
        {children}
      </View>
    );
  }
  return {__esModule: true, default: forwardRef(MockScrollView)};
});

const SESSION_ID = '-Nsession1';
const START = Date.UTC(2023, 10, 14, 20, 0, 0);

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

// One more drink than the strip shows, so there is a way into the sheet.
const FOUR_DRINKS: Record<string, SessionEntry> = {
  first: drinkEntry(),
  second: drinkEntry({ts: START + 60_000}),
  third: drinkEntry({ts: START + 120_000}),
  fourth: drinkEntry({ts: START + 180_000}),
};

function Screen() {
  const [entries, setEntries] = useState(FOUR_DRINKS);

  useEffect(() => {
    mockWrites.remove = entryId =>
      setEntries(current =>
        Object.fromEntries(
          Object.entries(current).filter(([id]) => id !== entryId),
        ),
      );
    mockWrites.add = ({drinkKey, ts}) => {
      const entryId = `restored-${ts}`;
      setEntries(current => ({
        ...current,
        [entryId]: drinkEntry({key: drinkKey, ts}),
      }));
      return {entryId};
    };
  }, []);

  const session: DrinkingSession = {
    id: SESSION_ID,
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    start_time: START,
    end_time: START,
    blackout: false,
    note: '',
    timezone: 'Europe/Prague',
    type: CONST.SESSION.TYPES.LIVE,
    ongoing: true,
    entries,
  };

  return (
    <DrinkingSessionWindow
      sessionId={SESSION_ID}
      session={session}
      onyxKey={ONYXKEYS.ONGOING_SESSION_DATA}
      type={CONST.SESSION.TYPES.LIVE}
      onNavigateBack={jest.fn()}
    />
  );
}

const press = (testID: string) => fireEvent.press(screen.getByTestId(testID));
const openSheet = () => press('session-drinks-door');
const closeSheet = () => fireEvent.press(screen.getByLabelText('common.close'));
const sheet = () => screen.getByTestId('session-drinks-sheet');
// Counted rather than matched, so a failure does not print the whole tree.
const offerCount = () => screen.queryAllByTestId('session-undo-toast').length;
const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms));

/** The one offer there is, and whether it is the sheet's */
function isOfferInSheet(): boolean {
  expect(offerCount()).toBe(1);
  return (
    !!screen.queryByTestId('session-drinks-sheet') &&
    !!within(sheet()).queryByTestId('session-undo-toast')
  );
}

describe('removing a drink from the sheet of every drink', () => {
  // Inside the describe so these run before RNTL's top-level cleanup hook,
  // which would otherwise unmount under fake timers and hang.
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('offers the undo in the sheet, and only there', () => {
    render(<Screen />);
    openSheet();

    press('swipe-session-drinks-entry-first');

    expect(DS.removeSessionEntry).toHaveBeenCalledTimes(1);
    expect(DS.removeSessionEntry).toHaveBeenCalledWith(SESSION_ID, 'first');
    expect(screen.queryByTestId('session-drinks-entry-first')).toBeNull();
    expect(isOfferInSheet()).toBe(true);
  });

  it('puts the drink back once when undone in the sheet', () => {
    render(<Screen />);
    openSheet();
    press('swipe-session-drinks-entry-first');

    press('session-undo');

    expect(DS.addSessionEntry).toHaveBeenCalledTimes(1);
    expect(DS.addSessionEntry).toHaveBeenCalledWith(
      SESSION_ID,
      expect.objectContaining({drinkKey: 'beer', amount: 1, ts: START}),
    );
    expect(offerCount()).toBe(0);
    expect(
      screen.getByTestId(`session-drinks-entry-restored-${START}`),
    ).toBeTruthy();

    // Nor is it offered again under the sheet.
    closeSheet();
    expect(offerCount()).toBe(0);
  });

  it('leaves the same offer, on the same clock, on the screen when closed', () => {
    render(<Screen />);
    openSheet();
    press('swipe-session-drinks-entry-first');
    wait(3000);

    closeSheet();

    expect(screen.queryByTestId('session-drinks-sheet')).toBeNull();
    expect(isOfferInSheet()).toBe(false);
    wait(CONST.SESSION.UNDO_WINDOW_MS - 3000 - 1);
    expect(offerCount()).toBe(1);
    wait(1);
    expect(offerCount()).toBe(0);
  });

  it('puts the drink back once when undone on the screen after closing', () => {
    render(<Screen />);
    openSheet();
    press('swipe-session-drinks-entry-first');
    closeSheet();

    press('session-undo');

    expect(DS.addSessionEntry).toHaveBeenCalledTimes(1);
    expect(offerCount()).toBe(0);
    openSheet();
    expect(offerCount()).toBe(0);
  });

  it('moves an offer already up from the strip into the sheet', () => {
    render(<Screen />);
    press('swipe-timeline-entry-fourth');
    expect(isOfferInSheet()).toBe(false);
    wait(2000);

    openSheet();

    expect(isOfferInSheet()).toBe(true);
    // Still the clock that started with the swipe.
    wait(CONST.SESSION.UNDO_WINDOW_MS - 2000);
    expect(offerCount()).toBe(0);
  });

  it('closes with its last drink and leaves the offer on the screen', () => {
    render(<Screen />);
    openSheet();

    press('swipe-session-drinks-entry-first');
    press('swipe-session-drinks-entry-second');
    press('swipe-session-drinks-entry-third');
    expect(sheet()).toBeTruthy();
    press('swipe-session-drinks-entry-fourth');

    expect(screen.queryByTestId('session-drinks-sheet')).toBeNull();
    expect(isOfferInSheet()).toBe(false);
    press('session-undo');
    expect(DS.addSessionEntry).toHaveBeenCalledTimes(1);
  });

  it('closes when the drinks go some other way, such as another device', () => {
    render(<Screen />);
    openSheet();

    act(() => Object.keys(FOUR_DRINKS).forEach(id => mockWrites.remove?.(id)));

    expect(screen.queryByTestId('session-drinks-sheet')).toBeNull();
    expect(offerCount()).toBe(0);
  });

  it('keeps the way there without a swipe: the row, then Remove', () => {
    render(<Screen />);
    openSheet();

    press('session-drinks-entry-first');
    expect(screen.queryByTestId('session-drinks-sheet')).toBeNull();
    press('drink-sheet-remove');

    expect(DS.removeSessionEntry).toHaveBeenCalledWith(SESSION_ID, 'first');
    expect(isOfferInSheet()).toBe(false);
  });

  it('opens at its newest end and stays put for an older drink', () => {
    render(<Screen />);
    openSheet();
    const layOut = () => fireEvent(screen.getByTestId('drinks-list'), 'layout');
    layOut();
    expect(mockScrollToEnd).toHaveBeenCalledTimes(1);

    press('swipe-session-drinks-entry-first');
    layOut();
    press('session-undo');
    layOut();
    expect(mockScrollToEnd).toHaveBeenCalledTimes(1);

    closeSheet();
    openSheet();
    layOut();
    expect(mockScrollToEnd).toHaveBeenCalledTimes(2);
  });

  it('shows the newest drink again where it comes back', () => {
    render(<Screen />);
    openSheet();

    press('swipe-session-drinks-entry-fourth');
    press('session-undo');
    fireEvent(screen.getByTestId('drinks-list'), 'layout');

    expect(mockScrollToEnd).toHaveBeenCalledTimes(1);
  });
});
