/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what the device holds */
/* eslint-disable rulesdir/no-onyx-connect, rulesdir/prefer-onyx-connect-in-libs -- test-only reads of the final Onyx state */

/**
 * Drinks that haven't been sent must survive anything that takes the signed-in
 * screens down while the user stays signed in: a render crash caught by the
 * error boundary, or a gate replacing the app. Only the end of the login may
 * clear the request queue and the stored data. The same goes for a round whose
 * removal waits out its undo.
 *
 * Runs the real App wiring, error boundary, AuthScreens, sign-out action,
 * request queue and Onyx. Providers and screens are stubbed, and `Kiroku` is
 * reduced to the auth gate around AuthScreens.
 */
import {act, render, screen} from '@testing-library/react-native';
import React from 'react';
import Onyx from 'react-native-onyx';
import type {OnyxKey} from 'react-native-onyx';
import App from '@src/App';
import * as PersistedRequests from '@userActions/PersistedRequests';
import * as Session from '@userActions/Session';
import {removeSharedEntries} from '@userActions/SharedSessionOps';
import ONYXKEYS from '@src/ONYXKEYS';
import type UseSessionUndo from '@components/DrinkingSessionWindow/useSessionUndo';
import type * as DrinkRemoval from '@userActions/DrinkRemoval';
import type {SessionRound} from '@libs/SessionRounds';
import type {Auth} from 'firebase/auth';

type MockUser = {uid: string} | null;
type MockListener = (user: MockUser) => void;
type MockReactNative = {
  Text: React.ComponentType<{children: React.ReactNode}>;
};

/** Firebase Auth as the app sees it: one listener set, told on every change. */
const mockAuth = {
  currentUser: null as MockUser,
  listeners: new Set<MockListener>(),
  onAuthStateChanged(listener: MockListener) {
    mockAuth.listeners.add(listener);
    listener(mockAuth.currentUser);
    return () => mockAuth.listeners.delete(listener);
  },
};

/** As in Firebase: `currentUser` moves first, then each listener is told. */
function mockSetUser(user: MockUser) {
  mockAuth.currentUser = user;
  mockAuth.listeners.forEach(listener => {
    Promise.resolve().then(() => listener(user));
  });
}

let mockBreakScreen: () => void = () => {};
let mockShowUpdateGate: () => void = () => {};
let mockRemoveRound: () => void = () => {};
const mockRound = {
  id: 'round-1',
  entries: [],
  count: 2,
} as unknown as SessionRound;

jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

jest.mock('firebase/auth', () => ({
  signOut: () => {
    mockSetUser(null);
    return Promise.resolve();
  },
}));

jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: mockAuth}),
  FirebaseProvider: ({children}: {children: unknown}) => children,
}));

jest.mock('@src/Kiroku', () => {
  const MockReact = jest.requireActual<typeof React>('react');
  const AuthScreens = jest.requireActual<{default: React.ComponentType}>(
    '@libs/Navigation/AppNavigator/AuthScreens',
  ).default;

  function MockKiroku() {
    const [isSignedIn, setIsSignedIn] = MockReact.useState(false);
    const [isUpdateRequired, setIsUpdateRequired] = MockReact.useState(false);
    MockReact.useEffect(() => {
      mockShowUpdateGate = () => setIsUpdateRequired(true);
      const unsubscribe = mockAuth.onAuthStateChanged(user =>
        setIsSignedIn(!!user),
      );
      return () => {
        unsubscribe();
      };
    }, []);

    return isSignedIn && !isUpdateRequired ? <AuthScreens /> : null;
  }
  return {__esModule: true, default: MockKiroku};
});

jest.mock('@react-navigation/stack', () => {
  const MockReact = jest.requireActual<typeof React>('react');
  const {Text} = jest.requireActual<MockReactNative>('react-native');
  const useSessionUndo = jest.requireActual<{default: typeof UseSessionUndo}>(
    '@components/DrinkingSessionWindow/useSessionUndo',
  ).default;
  const {holdDrinkRemoval} = jest.requireActual<typeof DrinkRemoval>(
    '@userActions/DrinkRemoval',
  );

  function MockScreens() {
    const [isBroken, setIsBroken] = MockReact.useState(false);
    // What the session screen does with a round the user removes.
    const {setOffer} = useSessionUndo('tonight', () => {});
    MockReact.useEffect(() => {
      mockBreakScreen = () => setIsBroken(true);
      mockRemoveRound = () => {
        holdDrinkRemoval('tonight', 'round-1', ['mine', 'theirs']);
        setOffer({kind: 'roundRemoved', id: 'round-1', round: mockRound});
      };
    }, [setOffer]);
    if (isBroken) {
      throw new Error('render crash');
    }
    return <Text>signed-in screens</Text>;
  }
  return {
    createStackNavigator: () => ({Navigator: MockScreens, Screen: () => null}),
  };
});

jest.mock('@screens/ErrorScreen/GenericErrorScreen', () => {
  const {Text} = jest.requireActual<MockReactNative>('react-native');
  return {__esModule: true, default: () => <Text>crash screen</Text>};
});

// Providers above the error boundary. None of them matters here.
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: ({children}: {children: unknown}) => children,
}));
jest.mock('@context/global/UserConnectionContext', () => ({
  UserConnectionProvider: ({children}: {children: unknown}) => children,
}));
jest.mock('@context/global/SplashScreenStateContext', () => ({
  SplashScreenStateContextProvider: ({children}: {children: unknown}) =>
    children,
}));
jest.mock('@context/global/ConfigContext', () => ({
  ConfigProvider: ({children}: {children: unknown}) => children,
}));
jest.mock('@components/ColorSchemeWrapper', () => ({
  __esModule: true,
  default: ({children}: {children: unknown}) => children,
}));
jest.mock('@components/ActiveElementRoleProvider', () => ({
  __esModule: true,
  default: ({children}: {children: unknown}) => children,
}));
jest.mock('@components/LocaleContextProvider', () => ({
  LocaleContextProvider: ({children}: {children: unknown}) => children,
}));
jest.mock('@components/OnyxProvider', () => ({
  __esModule: true,
  default: ({children}: {children: unknown}) => children,
}));
jest.mock('@components/withKeyboardState', () => ({
  KeyboardStateProvider: ({children}: {children: unknown}) => children,
}));
jest.mock('@components/withEnvironment', () => ({
  EnvironmentProvider: ({children}: {children: unknown}) => children,
}));
jest.mock('@components/ThemeProvider', () => ({
  __esModule: true,
  default: ({children}: {children: unknown}) => children,
}));
jest.mock('@components/ThemeStylesProvider', () => ({
  __esModule: true,
  default: ({children}: {children: unknown}) => children,
}));
jest.mock('@components/SafeArea', () => ({
  __esModule: true,
  default: ({children}: {children: unknown}) => children,
}));
jest.mock('@components/CustomStatusBarAndBackground', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock(
  '@components/CustomStatusBarAndBackground/CustomStatusBarAndBackgroundContextProvider',
  () => ({
    __esModule: true,
    default: ({children}: {children: unknown}) => children,
  }),
);
jest.mock('@components/SignInButtons/AppleAuthWrapper', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@libs/actions/OnyxUpdateManager', () => ({
  __esModule: true,
  default: () => {},
}));
jest.mock('@libs/BootSplash', () => ({
  __esModule: true,
  default: {hide: () => Promise.resolve()},
}));

// Everything AuthScreens mounts around its navigator.
jest.mock('@hooks/useStyleUtils', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => ({rootNavigatorContainerStyles: () => ({})}),
}));
jest.mock('@hooks/useResponsiveLayout', () => ({
  __esModule: true,
  default: () => ({shouldUseNarrowLayout: true}),
}));
jest.mock('@hooks/useAutoUpdateTimezone', () => ({
  __esModule: true,
  default: () => {},
}));
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => undefined,
}));
jest.mock('@hooks/useLiveActivity', () => ({
  __esModule: true,
  default: () => {},
}));
jest.mock('@hooks/useLiveSessionColdStart', () => ({
  __esModule: true,
  default: () => true,
}));
jest.mock('@components/GroupListSync', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock(
  '@libs/Navigation/AppNavigator/getRootNavigatorScreenOptions',
  () => ({
    __esModule: true,
    default: () => ({onboardingModalNavigator: () => ({})}),
  }),
);
jest.mock(
  '@libs/Navigation/AppNavigator/Navigators/BottomTabNavigator',
  () => ({
    __esModule: true,
    default: () => null,
  }),
);
jest.mock(
  '@libs/Navigation/AppNavigator/Navigators/OnboardingModalNavigator',
  () => ({__esModule: true, default: () => null}),
);
jest.mock(
  '@libs/Navigation/AppNavigator/Navigators/RightModalNavigator',
  () => ({
    __esModule: true,
    default: () => null,
  }),
);
jest.mock('@libs/Navigation/AppNavigator/ModalStackNavigators', () => ({
  DayOverviewModalStackNavigator: () => null,
  SessionsCalendarModalStackNavigator: () => null,
}));
jest.mock('@components/CrashReportingSync', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DeletedSessionBar/FloatingDeletedSessionBar', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/WhatsNew/WhatsNewHost', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/PlusAds/PlusFullScreenHost', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/HeldSessionDeleteSync', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Nearby/NearbyManager', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Nearby/NearbyBanner', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/OwnSessionHistorySync', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/PushNotifications/PushNotificationManager', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/RecapEndedBar', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/RefusedWriteAlert', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@libs/Navigation/guards/MorningRecapGuard', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@libs/Navigation/guards/OnboardingGuard', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@libs/Navigation/guards/PendingFriendInviteGuard', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@libs/Navigation/guards/TermsReConsentGuard', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@userActions/App', () => ({
  KEYS_TO_PRESERVE: ['deviceID'],
  openApp: () => {},
  setUpPoliciesAndNavigate: () => {},
}));
jest.mock('@userActions/Modal', () => ({}));
jest.mock('@userActions/Reconnect', () => ({
  subscribeToReconnect: () => () => {},
}));
jest.mock('@userActions/User', () => ({
  subscribeToUserEvents: () => {},
  subscribeToConfigEvents: () => {},
}));
jest.mock('@userActions/Timing', () => ({
  __esModule: true,
  default: {start: () => {}, end: () => {}, clearData: () => {}},
}));
jest.mock('@libs/Pusher/pusher', () => ({
  init: () => Promise.resolve(),
  disconnect: jest.fn(),
  registerCustomAuthorizer: () => {},
}));
jest.mock('@libs/Pusher/kirokuAuthorizer', () => ({
  __esModule: true,
  default: () => {},
}));
jest.mock('@libs/ApiUtils', () => ({getKirokuApiRoot: () => ''}));

// What a held drink removal reaches for.
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => mockAuth,
}));
jest.mock('@userActions/DrinkingSession', () => ({
  getSharedSessionCopies: () => ({shared: {}}),
}));
jest.mock('@userActions/SharedSessionOps', () => ({
  removeSharedEntries: jest.fn(),
}));
jest.mock('@hooks/useSharedSessionsEnabled', () => ({
  __esModule: true,
  default: () => true,
}));
jest.mock('@libs/SharedSessionUtils', () => ({
  isSharedSessionsEnabled: () => true,
}));

// What the sign-out action and its cleanup reach for.
jest.mock('@userActions/PushNotification', () => ({
  unregisterDevice: () => Promise.resolve(),
}));
const mockClearNearby = jest.fn<Promise<void>, [boolean]>(() =>
  Promise.resolve(),
);
const mockForgetNearby = jest.fn<void, []>();
jest.mock('@userActions/Nearby', () => ({
  clearNearbyBeforeSignOut: (isSignedIn: boolean) =>
    mockClearNearby(isSignedIn),
  forgetNearby: () => mockForgetNearby(),
}));
jest.mock('@userActions/SessionDelete', () => ({
  forgetHeldSessionDelete: () => {},
  sendHeldSessionDeleteBeforeSignOut: () => Promise.resolve(),
}));
jest.mock('@userActions/Subscriptions', () => ({forget: () => {}}));
jest.mock('@userActions/Session/clearCache', () => ({
  __esModule: true,
  default: () => Promise.resolve(),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {
    isNavigationReady: () => Promise.resolve(),
    setParams: () => {},
  },
}));
jest.mock('@libs/Navigation/navigationRef', () => ({
  __esModule: true,
  default: {current: null},
}));
jest.mock('@libs/ErrorUtils', () => ({raiseAppError: jest.fn()}));

const ME = {uid: 'user-1'};
const NEXT_USER = {uid: 'user-2'};
const DRINK_SAVE = {command: 'UpdateSession', data: {sessionId: 'tonight'}};
const STORED = {user: 'kept while signed in'};

/** What the store holds under `key` once every write has landed. */
async function read(key: OnyxKey): Promise<unknown> {
  let value: unknown;
  await act(async () => {
    const connection = Onyx.connect({key, callback: v => (value = v)});
    await new Promise(resolve => {
      setTimeout(resolve, 0);
    });
    Onyx.disconnect(connection);
  });
  return value;
}

/** Lets auth listeners, effects and Onyx writes finish. */
async function settle(change: () => unknown) {
  await act(async () => {
    await change();
    await new Promise(resolve => {
      setTimeout(resolve, 0);
    });
  });
}

/** Opens the app signed in, with a drink still waiting to be sent. */
async function openWithUnsentDrink() {
  mockAuth.currentUser = ME;
  render(<App />);
  await settle(() => {
    PersistedRequests.save(DRINK_SAVE);
    Onyx.set(ONYXKEYS.USER_DATA_LIST, STORED as never);
  });
  expect(screen.getByText('signed-in screens')).toBeTruthy();
}

async function expectKept() {
  expect(PersistedRequests.getAll()).toEqual([DRINK_SAVE]);
  expect(await read(ONYXKEYS.PERSISTED_REQUESTS)).toEqual([DRINK_SAVE]);
  expect(await read(ONYXKEYS.USER_DATA_LIST)).toEqual(STORED);
}

async function expectCleared() {
  expect(PersistedRequests.getAll()).toEqual([]);
  expect((await read(ONYXKEYS.PERSISTED_REQUESTS)) ?? []).toEqual([]);
  expect(await read(ONYXKEYS.USER_DATA_LIST)).toBeUndefined();
}

const signOut = () => Session.signOut(mockAuth as unknown as Auth);

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  jest.mocked(removeSharedEntries).mockClear();
  mockAuth.currentUser = null;
  mockAuth.listeners.clear();
  mockClearNearby.mockClear();
  mockForgetNearby.mockClear();
  await settle(() => Onyx.clear());
});

describe('while the user stays signed in', () => {
  it('a render crash keeps the queue and the stored data', async () => {
    await openWithUnsentDrink();

    await settle(() => mockBreakScreen());

    expect(screen.getByText('crash screen')).toBeTruthy();
    await expectKept();
  });

  it('a gate replacing the app keeps them too', async () => {
    await openWithUnsentDrink();

    await settle(() => mockShowUpdateGate());

    expect(screen.queryByText('signed-in screens')).toBeNull();
    await expectKept();
  });
});

describe('when the login ends', () => {
  it('signing out clears the queue and the stored data', async () => {
    await openWithUnsentDrink();

    await settle(signOut);

    await expectCleared();
  });

  it('signing out clears who is nearby while there is still a user', async () => {
    await openWithUnsentDrink();
    let wasSignedIn = false;
    mockClearNearby.mockImplementationOnce(() => {
      wasSignedIn = !!mockAuth.currentUser;
      return Promise.resolve();
    });

    await settle(signOut);

    expect(mockClearNearby).toHaveBeenCalledWith(true);
    expect(wasSignedIn).toBe(true);
    expect(mockForgetNearby).toHaveBeenCalled();
  });

  it('a login ended elsewhere (another tab, Firebase) clears them', async () => {
    await openWithUnsentDrink();

    await settle(() => mockSetUser(null));

    await expectCleared();
  });

  it('signing out from the crash screen clears them', async () => {
    await openWithUnsentDrink();
    await settle(() => mockBreakScreen());

    await settle(signOut);

    await expectCleared();
  });

  it('signing out behind a gate clears them', async () => {
    await openWithUnsentDrink();
    await settle(() => mockShowUpdateGate());

    await settle(signOut);

    await expectCleared();
  });
});

describe('a round removed a moment ago', () => {
  /** Opens the app signed in and removes a round, whose undo is still open. */
  async function openAndRemoveRound() {
    await openWithUnsentDrink();
    await settle(() => mockRemoveRound());
    expect(removeSharedEntries).not.toHaveBeenCalled();
    expect(await read(ONYXKEYS.HELD_DRINK_REMOVAL)).toBeTruthy();
  }

  it.each([
    ['a render crash', () => mockBreakScreen()],
    ['a gate replacing the app', () => mockShowUpdateGate()],
  ])('is sent when %s takes the screens down', async (_name, takeDown) => {
    await openAndRemoveRound();

    await settle(takeDown);

    expect(removeSharedEntries).toHaveBeenCalledTimes(1);
    expect(removeSharedEntries).toHaveBeenCalledWith('tonight', [
      'mine',
      'theirs',
    ]);
    expect((await read(ONYXKEYS.HELD_DRINK_REMOVAL)) ?? null).toBeNull();
  });

  it('is not sent by signing out, nor under the next account', async () => {
    await openAndRemoveRound();

    await settle(signOut);
    expect((await read(ONYXKEYS.HELD_DRINK_REMOVAL)) ?? null).toBeNull();
    await settle(() => mockSetUser(NEXT_USER));
    expect(screen.getByText('signed-in screens')).toBeTruthy();
    await settle(() => mockShowUpdateGate());

    expect(removeSharedEntries).not.toHaveBeenCalled();
  });

  it('is not sent by its screen closing after the sign-out', async () => {
    await openAndRemoveRound();

    await settle(() => {
      mockAuth.currentUser = null;
      Session.cleanupSession();
    });
    await settle(() => mockShowUpdateGate());

    expect(removeSharedEntries).not.toHaveBeenCalled();
  });
});

describe('a launch with nobody signed in', () => {
  it('leaves what the device holds alone', async () => {
    await settle(() => Onyx.set(ONYXKEYS.USER_DATA_LIST, STORED as never));

    render(<App />);
    await settle(() => mockSetUser(null));

    expect(await read(ONYXKEYS.USER_DATA_LIST)).toEqual(STORED);
  });
});
