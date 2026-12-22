/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The ways a provider button can come to nothing before Firebase is ever asked.
 * Each platform has its own file, and Jest resolves the folder to one of them,
 * so they are required by their full names.
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import type {AppleSignInProps} from '@components/SignInButtons/AppleSignIn';
import type {GoogleSignInProps} from '@components/SignInButtons/GoogleSignIn';

const mockPerformRequest = jest.fn();
const mockCredentialState = jest.fn();
const mockAndroidSignIn = jest.fn();

jest.mock('@invertase/react-native-apple-authentication', () => {
  const {Pressable, Text} = jest.requireActual<{
    Pressable: React.ComponentType<Record<string, unknown>>;
    Text: React.ComponentType<{children: React.ReactNode}>;
  }>('react-native');
  return {
    __esModule: true,
    default: {
      performRequest: mockPerformRequest,
      getCredentialStateForUser: mockCredentialState,
      Operation: {},
      Scope: {},
      State: {AUTHORIZED: 'authorized'},
      Error: {CANCELED: 'canceled'},
    },
    AppleButton: Object.assign(
      ({onPress}: {onPress: () => void}) => (
        <Pressable accessibilityRole="button" onPress={onPress}>
          <Text>common.signInWithApple</Text>
        </Pressable>
      ),
      {Style: {}, Type: {}},
    ),
    appleAuthAndroid: {
      configure: jest.fn(),
      signIn: mockAndroidSignIn,
      ResponseType: {},
      Scope: {},
      Error: {SIGNIN_CANCELLED: 'cancelled'},
    },
  };
});
jest.mock('expo-crypto', () => ({
  getRandomBytes: () => new Uint8Array(32),
  digestStringAsync: () => Promise.resolve('hashed'),
  CryptoDigestAlgorithm: {},
  CryptoEncoding: {},
}));
jest.mock('firebase/auth', () => ({
  GoogleAuthProvider: {credential: jest.fn()},
  OAuthProvider: jest.fn(),
}));
jest.mock('@src/CONFIG', () => ({
  __esModule: true,
  default: {
    APPLE_SIGN_IN: {SERVICE_ID: 'service', REDIRECT_URI: 'https://example.com'},
    GOOGLE_SIGN_IN: {WEB_CLIENT_ID: 'web-client'},
  },
}));
jest.mock('@userActions/App', () => ({setLoadingText: jest.fn()}));
jest.mock('@userActions/User', () => ({signInWithOAuth: jest.fn()}));
jest.mock('@libs/ErrorUtils', () => ({
  getAppError: () => ({message: 'errors.unknown.message'}),
}));
jest.mock('@libs/Log', () => ({
  __esModule: true,
  default: {info: jest.fn(), warn: jest.fn(), alert: jest.fn()},
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {}}),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/Icon/KirokuIcons', () => ({}));
jest.mock('@components/Pressable/PressableWithFeedback', () => {
  const {Pressable} = jest.requireActual<{
    Pressable: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {__esModule: true, default: Pressable};
});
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

type AppleButton = {default: React.ComponentType<AppleSignInProps>};
type GoogleButton = {default: React.ComponentType<GoogleSignInProps>};

async function settle() {
  await act(async () => {
    for (let i = 0; i < 10; i++) {
      // eslint-disable-next-line no-await-in-loop
      await new Promise(resolve => {
        process.nextTick(resolve);
      });
    }
  });
}

async function pressApple(file: string) {
  const AppleSignIn = jest.requireActual<AppleButton>(
    `@components/SignInButtons/AppleSignIn/${file}`,
  ).default;
  const onError = jest.fn();
  render(<AppleSignIn onError={onError} />);
  fireEvent.press(screen.getByText('common.signInWithApple'));
  await settle();
  return onError;
}

describe('Apple sign-in that ends early', () => {
  beforeEach(() => jest.clearAllMocks());

  it('iOS: says so when the credential is not authorized', async () => {
    mockPerformRequest.mockResolvedValue({user: 'apple-user'});
    mockCredentialState.mockResolvedValue('revoked');

    const onError = await pressApple('index.ios.tsx');

    expect(onError).toHaveBeenCalledWith('errors.unknown.message');
  });

  it('Android: says so when Apple sends no token', async () => {
    mockAndroidSignIn.mockResolvedValue({});

    const onError = await pressApple('index.android.tsx');

    expect(onError).toHaveBeenCalledWith('errors.unknown.message');
  });

  it('web: says so when Apple sends no token', async () => {
    window.AppleID = {
      auth: {init: jest.fn(), signIn: jest.fn(() => Promise.resolve({}))},
    } as unknown as typeof window.AppleID;

    const onError = await pressApple('index.web.tsx');

    expect(onError).toHaveBeenCalledWith('errors.unknown.message');
  });
});

describe("web Google sign-in without Google's script", () => {
  const UNAVAILABLE = 'login.googleSignInUnavailable';

  function renderButton() {
    const GoogleSignIn = jest.requireActual<GoogleButton>(
      '@components/SignInButtons/GoogleSignIn/index.tsx',
    ).default;
    render(<GoogleSignIn />);
    return document.body.querySelector('script');
  }

  afterEach(() => {
    document.body.replaceChildren();
  });

  it('says nothing while the script is on its way', () => {
    renderButton();

    expect(screen.queryByText(UNAVAILABLE)).toBeNull();
  });

  it('says why the button is dead when the script fails to load', () => {
    const script = renderButton();

    act(() => {
      script?.dispatchEvent(new Event('error'));
    });

    expect(screen.getByText(UNAVAILABLE)).toBeTruthy();
  });

  it('says the same when the script loads and defines nothing', () => {
    const script = renderButton();

    act(() => {
      script?.dispatchEvent(new Event('load'));
    });

    expect(screen.getByText(UNAVAILABLE)).toBeTruthy();
  });
});
