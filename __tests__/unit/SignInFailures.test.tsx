/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/no-api-in-views -- this test drives the mocked API pipeline under the screens; it is not a view */

/**
 * Signing in swaps the public navigator out for the signed-in one, so whatever
 * fails after Firebase has accepted the user has no screen left to say it on.
 * These run the real `AppNavigator` around the real auth screen and follow
 * what the user is told.
 */
import React, {useEffect, useState} from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import showAlert from '@components/Alert';
import * as API from '@libs/API';
import HttpsError from '@libs/Errors/HttpsError';
import AppNavigator from '@libs/Navigation/AppNavigator';

type FakeUser = {
  uid: string;
  email: string;
  displayName: null;
  photoURL: null;
  delete: () => Promise<void>;
};

type AuthListener = (user: FakeUser | null) => void;

/** Just enough of Firebase Auth: who is signed in, and who gets told. */
const mockAuth = {
  currentUser: null as FakeUser | null,
  listeners: new Set<AuthListener>(),
  onAuthStateChanged(listener: AuthListener) {
    mockAuth.listeners.add(listener);
    return () => {
      mockAuth.listeners.delete(listener);
    };
  },
};

function mockSetUser(user: FakeUser | null) {
  mockAuth.currentUser = user;
  mockAuth.listeners.forEach(listener => listener(user));
}

function mockSignIn() {
  const user: FakeUser = {
    uid: 'uid-1',
    email: 'jane@example.com',
    displayName: null,
    photoURL: null,
    delete: () => {
      mockSetUser(null);
      return Promise.resolve();
    },
  };
  mockSetUser(user);
  return Promise.resolve({user});
}

let mockIsNewUser = true;
const mockLinkWithCredential = jest.fn(() => Promise.resolve());

jest.mock('firebase/auth', () => ({
  createUserWithEmailAndPassword: () => mockSignIn(),
  signInWithCredential: () => mockSignIn(),
  signInWithEmailAndPassword: () => mockSignIn(),
  getAdditionalUserInfo: () => ({isNewUser: mockIsNewUser}),
  linkWithCredential: () => mockLinkWithCredential(),
  sendEmailVerification: () => Promise.resolve(),
  updateProfile: () => Promise.resolve(),
  GoogleAuthProvider: {credential: () => ({})},
  OAuthProvider: jest.fn(),
  EmailAuthProvider: {},
}));

jest.mock('@components/Alert', () => ({__esModule: true, default: jest.fn()}));
jest.mock('@libs/API', () => ({
  makeRequestWithSideEffects: jest.fn(),
  write: jest.fn(),
  read: jest.fn(),
}));

let mockPendingCredential: Record<string, string> | undefined;

jest.mock('@libs/Network/SequentialQueue', () => ({flush: jest.fn()}));
jest.mock('react-native-onyx', () => ({
  __esModule: true,
  default: {
    connect: jest.fn(),
    connectWithoutView: jest.fn(),
    disconnect: jest.fn(),
    update: jest.fn(() => Promise.resolve()),
    merge: jest.fn(() => Promise.resolve()),
    set: jest.fn(() => Promise.resolve()),
    METHOD: {MERGE: 'merge', SET: 'set'},
  },
  useOnyx: (key: string) => [
    key === 'pendingOAuthCredential' ? mockPendingCredential : undefined,
  ],
}));
jest.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: {
    configure: jest.fn(),
    signOut: jest.fn(() => Promise.resolve()),
    signIn: jest.fn(() => Promise.resolve({idToken: 'google-token'})),
  },
  statusCodes: {},
}));
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => mockAuth,
}));
jest.mock('@libs/OAuthCredential', () => ({getOAuthCredential: jest.fn()}));
jest.mock('@userActions/Session', () => ({
  clearSignInData: jest.fn(),
  signOut: jest.fn(() => {
    mockSetUser(null);
    return Promise.resolve();
  }),
}));
jest.mock('@userActions/App', () => ({
  setLoadingText: jest.fn(() => Promise.resolve()),
}));
jest.mock('@libs/Log', () => ({
  __esModule: true,
  default: {
    info: jest.fn(),
    warn: jest.fn(),
    alert: jest.fn(),
    hmmm: jest.fn(),
  },
}));
jest.mock('@libs/Pusher/pusher', () => ({TYPE: {}}));
jest.mock('@libs/PusherUtils', () => ({__esModule: true, default: {}}));
jest.mock('@userActions/Nearby', () => ({readNearbyMatches: jest.fn()}));
jest.mock('@userActions/OnyxUpdates', () => ({}));
jest.mock('@userActions/Profile', () => ({fetchUserProfiles: jest.fn()}));

// The two stacks, standing in for the real ones: what matters is that the
// public one, auth screen included, goes away as soon as someone is signed in.
jest.mock('@libs/Navigation/AppNavigator/PublicScreens', () => {
  const AuthScreen = jest.requireActual<{
    default: React.ComponentType<Record<string, unknown>>;
  }>('@screens/SignUp/AuthScreen').default;
  return {
    __esModule: true,
    default: () => <AuthScreen route={{params: {mode: 'signUp'}}} />,
  };
});
jest.mock('@libs/Navigation/AppNavigator/AuthScreens', () => {
  const {Text} = jest.requireActual<{
    Text: React.ComponentType<{children: React.ReactNode}>;
  }>('react-native');
  return {__esModule: true, default: () => <Text>signed in</Text>};
});

jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn(), isNavigationReady: jest.fn()},
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: mockAuth}),
}));
jest.mock('@context/global/UserConnectionContext', () => ({
  useUserConnection: () => ({isOnline: true}),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
jest.mock('@hooks/useStyleUtils', () => ({
  __esModule: true,
  default: () => ({getSignUpSafeAreaPadding: () => ({})}),
}));
jest.mock('@hooks/useResponsiveLayout', () => ({
  __esModule: true,
  default: () => ({isInNarrowPaneModal: false}),
}));
jest.mock('@hooks/useStyledSafeAreaInsets', () => ({
  __esModule: true,
  default: () => ({}),
}));

jest.mock('@components/ScreenWrapper', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@screens/SignUp/SignUpScreenLayout', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@screens/SignUp/OrDelimiter', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Form/FormProvider', () => {
  const {Pressable, Text} = jest.requireActual<{
    Pressable: React.ComponentType<Record<string, unknown>>;
    Text: React.ComponentType<{children: React.ReactNode}>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({
      children,
      onSubmit,
    }: {
      children: React.ReactNode;
      onSubmit: (values: Record<string, string>) => void;
    }) => (
      <>
        {children}
        <Pressable
          accessibilityRole="button"
          onPress={() =>
            onSubmit({email: 'jane@example.com', password: 'hunter22'})
          }>
          <Text>submit</Text>
        </Pressable>
      </>
    ),
  };
});
jest.mock('@components/Form/InputWrapper', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/TextInput', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DotIndicatorMessage', () => {
  const {Text} = jest.requireActual<{
    Text: React.ComponentType<{children: React.ReactNode}>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({messages}: {messages: Record<string, string>}) => (
      <Text>{messages[0]}</Text>
    ),
  };
});
jest.mock('@components/FullscreenLoadingIndicator', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/SignInButtons/AppleSignIn', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/Icon/KirokuIcons', () => ({}));
jest.mock('@components/Pressable', () => {
  const {Pressable} = jest.requireActual<{
    Pressable: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {__esModule: true, PressableWithFeedback: Pressable};
});
jest.mock('@components/Pressable/PressableWithFeedback', () => {
  const {Pressable} = jest.requireActual<{
    Pressable: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {__esModule: true, default: Pressable};
});
jest.mock('@components/Modal', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/Button', () => {
  const {Pressable, Text} = jest.requireActual<{
    Pressable: React.ComponentType<Record<string, unknown>>;
    Text: React.ComponentType<{children: React.ReactNode}>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({text, onPress}: {text: string; onPress: () => void}) => (
      <Pressable accessibilityRole="button" onPress={onPress}>
        <Text>{text}</Text>
      </Pressable>
    ),
  };
});

const mockedRequest = jest.mocked(API.makeRequestWithSideEffects);
const mockedAlert = jest.mocked(showAlert);

const CREATION_FAILED = [
  'User Creation Failed',
  'There was an issue creating the user account. Please try again.',
];

/** The app's root, as far as signing in goes (see `Kiroku.tsx`). */
function Root() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  useEffect(
    () => mockAuth.onAuthStateChanged(user => setIsAuthenticated(!!user)),
    [],
  );
  return <AppNavigator authenticated={isAuthenticated} />;
}

/** Let the lazy stacks load and the promise chains run out. */
async function settle() {
  await act(async () => {
    for (let i = 0; i < 20; i++) {
      // eslint-disable-next-line no-await-in-loop
      await new Promise(resolve => {
        process.nextTick(resolve);
      });
    }
  });
}

/** Make the API turn down provisioning, but only once the test says so. */
function holdProvisioning() {
  let fail: () => void = () => {};
  mockedRequest.mockImplementation(command => {
    if (command !== 'ProvisionUser') {
      return Promise.resolve({});
    }
    return new Promise((_, reject) => {
      fail = () =>
        reject(new HttpsError({message: 'Server error', status: '500'}));
    });
  });
  return async () => {
    fail();
    await settle();
  };
}

async function renderSignedOut() {
  render(<Root />);
  await settle();
}

async function press(text: string) {
  fireEvent.press(screen.getByText(text));
  await settle();
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.currentUser = null;
  mockAuth.listeners.clear();
  mockIsNewUser = true;
  mockPendingCredential = undefined;
});

describe('account setup that fails after Firebase signed the user in', () => {
  it('email: says so once the auth screen is gone, and signs out', async () => {
    const failProvisioning = holdProvisioning();
    await renderSignedOut();

    await press('submit');
    // The screen that asked is already gone while the request is out.
    expect(screen.queryByText('submit')).toBeNull();
    expect(screen.getByText('signed in')).toBeTruthy();

    await failProvisioning();

    expect(mockAuth.currentUser).toBeNull();
    expect(mockedAlert).toHaveBeenCalledTimes(1);
    expect(mockedAlert).toHaveBeenCalledWith(...CREATION_FAILED);
  });

  it('Google: says so and leaves no one signed in', async () => {
    const failProvisioning = holdProvisioning();
    await renderSignedOut();

    await press('common.signInWithGoogle');
    expect(screen.queryByText('submit')).toBeNull();

    await failProvisioning();

    expect(mockAuth.currentUser).toBeNull();
    expect(mockedAlert).toHaveBeenCalledTimes(1);
    expect(mockedAlert).toHaveBeenCalledWith(...CREATION_FAILED);
  });

  it('Google: leaves a returning user signed in, without an alert', async () => {
    mockIsNewUser = false;
    const failProvisioning = holdProvisioning();
    await renderSignedOut();

    await press('common.signInWithGoogle');
    await failProvisioning();

    expect(mockAuth.currentUser).not.toBeNull();
    expect(mockedAlert).not.toHaveBeenCalled();
  });
});

describe('linking a provider that fails after the password was accepted', () => {
  it('says so once the link modal is gone', async () => {
    mockPendingCredential = {
      providerId: 'google.com',
      email: 'jane@example.com',
      idToken: 'google-token',
    };
    let failLink: () => void = () => {};
    mockLinkWithCredential.mockImplementation(
      () =>
        new Promise((_, reject) => {
          failLink = () =>
            reject(new Error('Firebase: Error (auth/invalid-credential).'));
        }),
    );
    await renderSignedOut();

    await press('oauthLinkModal.googleSubmit');
    expect(screen.queryByText('oauthLinkModal.googleSubmit')).toBeNull();

    failLink();
    await settle();

    expect(mockedAlert).toHaveBeenCalledTimes(1);
    expect(mockedAlert).toHaveBeenCalledWith(
      'Account Not Connected',
      expect.stringContaining('sign out'),
    );
  });
});
