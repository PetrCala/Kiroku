/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Android's back button on the session screen: it does what the arrow in the
 * header does, and only while the session is the screen on show. A screen on
 * top of it, like the note's, closes on its own.
 *
 * Runs the real window in a real stack, with only the presentational children
 * stubbed. Tests resolve iOS files, so the hook is pointed at Android's.
 */
import type * as ReactNavigation from '@react-navigation/native';
import {
  createNavigationContainerRef,
  NavigationContainer,
} from '@react-navigation/native';
import {createStackNavigator} from '@react-navigation/stack';
import {act, render, screen} from '@testing-library/react-native';
import React, {useEffect, useState} from 'react';
import {BackHandler} from 'react-native';
import DrinkingSessionWindow from '@components/DrinkingSessionWindow';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession} from '@src/types/onyx';

// `@react-navigation/elements` names an export the installed version lacks.
// Metro and webpack leave it undefined; Bun refuses to link the import.
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual<typeof ReactNavigation>('@react-navigation/native'),
  NavigationProvider: undefined,
}));
// The stack's cards drop their animation listeners when they unmount, which
// needs a subscription the shared mock doesn't return.
jest.mock('react-native/Libraries/EventEmitter/NativeEventEmitter', () => ({
  __esModule: true,
  default: class {
    addListener = () => ({remove: () => {}});
  },
}));
jest.mock('@hooks/useAndroidBackButtonHandler', () => ({
  __esModule: true,
  default: jest.requireActual<{default: unknown}>(
    '@hooks/useAndroidBackButtonHandler/index.android',
  ).default,
}));

jest.mock('react-native-onyx', () => ({
  __esModule: true,
  useOnyx: () => [undefined, {status: 'loaded'}],
  default: {
    connect: jest.fn(),
    connectWithoutView: jest.fn(),
    merge: jest.fn(),
  },
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'me'}}}),
}));
jest.mock('@userActions/App', () => ({
  __esModule: true,
  setLoadingText: jest.fn(() => Promise.resolve()),
}));
jest.mock('@userActions/DrinkingSession', () => ({__esModule: true}));
jest.mock('@userActions/SessionDelete', () => ({__esModule: true}));
jest.mock('@userActions/SharedSessionOps', () => ({__esModule: true}));
jest.mock('@libs/ErrorUtils', () => ({
  __esModule: true,
  raiseAppError: jest.fn(),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn()},
}));

jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useSessionDescription', () => ({
  __esModule: true,
  default: () => ({name: 'Friday', day: 'Dec 11', units: '6 units'}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
jest.mock('@hooks/useTheme', () => ({__esModule: true, default: () => ({})}));
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({windowHeight: 800, windowWidth: 375}),
}));
// One object for every render, as the real hook gives: the window recomputes
// its totals whenever the preferences change.
const mockPreferences = {
  drinks_to_units: {beer: 1},
  units_to_colors: {yellow: 5, orange: 10},
};
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => mockPreferences,
}));
jest.mock('@hooks/useShouldShowCaptureUI', () => ({
  __esModule: true,
  default: () => true,
}));
jest.mock('@hooks/useOpenSharedSession', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('@components/BottomActionBar', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Button', () => ({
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
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/OfflineIndicator', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Pressable', () => ({
  __esModule: true,
  PressableWithFeedback: () => null,
}));
jest.mock('@components/ScrollView', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/SessionDetailsWindow', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/SharedSession/LeaveSessionModal', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Text', () => ({__esModule: true, default: () => null}));
jest.mock('@components/DrinkingSessionWindow/AddDrinkPanel', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkingSessionWindow/RemovedDrinkToast', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkingSessionWindow/SessionDetailsTab', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkingSessionWindow/SessionDrinkList', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkingSessionWindow/SessionHeader', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkingSessionWindow/TogetherTab', () => ({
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
jest.mock('@components/DrinkingSessionWindow/SessionSummaryRow', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkingSessionWindow/SessionTabs', () => ({
  __esModule: true,
  default: () => null,
}));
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
jest.mock('@components/ConfirmModal', () => {
  const {Text} = jest.requireActual<{
    Text: React.ComponentType<{children?: React.ReactNode}>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({isVisible, prompt}: {isVisible: boolean; prompt: string}) =>
      isVisible ? <Text>{prompt}</Text> : null,
  };
});

const UNSAVED_CHANGES = 'liveSessionScreen.unsavedChangesWarning';

const past = {
  schema_version: 2,
  type: CONST.SESSION.TYPES.EDIT,
  start_time: Date.UTC(2026, 11, 11, 19),
  end_time: Date.UTC(2026, 11, 11, 23),
  timezone: 'Europe/Prague',
  note: '',
  entries: {},
} as unknown as DrinkingSession;
const live = {...past, ongoing: true} as DrinkingSession;

/** What Android calls on a back press, oldest first. */
let backListeners: Array<() => boolean | null | undefined> = [];

/** Android asks the newest listener first and stops at the first that takes it. */
function pressBack() {
  act(() => {
    [...backListeners].reverse().some(listener => listener());
  });
}

function listenForBack(listener: () => boolean | null | undefined) {
  backListeners.push(listener);
  return {
    remove: () => {
      backListeners = backListeners.filter(other => other !== listener);
    },
  };
}

const onNavigateBack = jest.fn();
let opened: DrinkingSession = past;
let changeSession: (session: DrinkingSession) => void = () => {};

function SessionScreen() {
  const [session, setSession] = useState(opened);
  useEffect(() => {
    changeSession = setSession;
  }, []);
  return (
    <DrinkingSessionWindow
      onNavigateBack={onNavigateBack}
      sessionId="s1"
      session={session}
      onyxKey={
        session.ongoing
          ? ONYXKEYS.ONGOING_SESSION_DATA
          : ONYXKEYS.EDIT_SESSION_DATA
      }
      type={
        session.ongoing ? CONST.SESSION.TYPES.LIVE : CONST.SESSION.TYPES.EDIT
      }
    />
  );
}

function EmptyScreen() {
  return null;
}

type Screens = {Home: undefined; Session: undefined; Note: undefined};
const Stack = createStackNavigator<Screens>();
const navigation = createNavigationContainerRef<Screens>();

/**
 * Opens the session from Home, as the app does. The order matters: a session
 * opened later listens after the navigation container, so it is asked first.
 */
async function openSession(session: DrinkingSession) {
  opened = session;
  render(
    <NavigationContainer ref={navigation}>
      <Stack.Navigator screenOptions={{headerShown: false, animation: 'none'}}>
        <Stack.Screen name="Home" component={EmptyScreen} />
        <Stack.Screen name="Session" component={SessionScreen} />
        <Stack.Screen name="Note" component={EmptyScreen} />
      </Stack.Navigator>
    </NavigationContainer>,
  );
  await act(async () => {
    await Promise.resolve();
  });
  act(() => navigation.navigate('Session'));
}

beforeEach(() => {
  jest.clearAllMocks();
  backListeners = [];
  jest
    .spyOn(BackHandler, 'addEventListener')
    .mockImplementation((_event, listener) => listenForBack(listener));
});

describe("Android's back button on the session screen", () => {
  it('leaves a past session nothing was changed in', async () => {
    await openSession(past);

    pressBack();

    expect(onNavigateBack).toHaveBeenCalledTimes(1);
    expect(onNavigateBack).toHaveBeenCalledWith(
      CONST.NAVIGATION.SESSION_ACTION.BACK,
    );
  });

  it('asks before leaving a past session with unsaved changes', async () => {
    await openSession(past);
    act(() => changeSession({...past, note: 'Pub quiz'}));

    pressBack();

    expect(screen.getByText(UNSAVED_CHANGES)).toBeTruthy();
    expect(onNavigateBack).not.toHaveBeenCalled();
  });

  it('leaves a live session, which saves as it goes, without asking', async () => {
    await openSession(live);
    act(() => changeSession({...live, note: 'Pub quiz'}));

    pressBack();

    expect(screen.queryByText(UNSAVED_CHANGES)).toBeNull();
    expect(onNavigateBack).toHaveBeenCalledTimes(1);
  });

  it('closes the screen on top of the session, not the session', async () => {
    await openSession(past);
    act(() => navigation.navigate('Note'));
    act(() => changeSession({...past, note: 'Pub quiz'}));

    pressBack();

    expect(onNavigateBack).not.toHaveBeenCalled();
    expect(screen.queryByText(UNSAVED_CHANGES)).toBeNull();
    expect(navigation.getCurrentRoute()?.name).toBe('Session');

    // Back on the session, the button is the session's again.
    pressBack();
    expect(screen.getByText(UNSAVED_CHANGES)).toBeTruthy();
  });

  it('leaves the press to a modal opened since, whatever changes under it', async () => {
    await openSession(past);
    const closeModal = jest.fn(() => true);
    listenForBack(closeModal);
    act(() => changeSession({...past, note: 'Pub quiz'}));

    pressBack();

    expect(closeModal).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(UNSAVED_CHANGES)).toBeNull();
    expect(onNavigateBack).not.toHaveBeenCalled();
  });
});
