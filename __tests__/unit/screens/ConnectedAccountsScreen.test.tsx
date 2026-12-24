/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Connecting Apple or Google takes a credential that only the phone app can
 * ask for. Where it can't, there is no button, and one line says where to go.
 */
import {fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import {getOAuthCredential} from '@libs/OAuthCredential';
import ConnectedAccountsScreen from '@screens/Settings/Account/ConnectedAccountsScreen';

type MockReactNative = {
  Pressable: React.ComponentType<Record<string, unknown>>;
  Text: React.ComponentType<{children: React.ReactNode}>;
};

const mockUser = {
  email: 'me@example.com',
  providerData: [{providerId: 'password'}],
};

// Function declarations, because the mocks are hoisted above everything else.
function mockNothing() {
  return {__esModule: true, default: () => null};
}
function mockChildren() {
  return {
    __esModule: true,
    default: ({children}: {children?: React.ReactNode}) => children ?? null,
  };
}
jest.mock('@components/Button', () => {
  const RN = jest.requireActual<MockReactNative>('react-native');
  return {
    __esModule: true,
    default: ({text, onPress}: {text: string; onPress: () => void}) => (
      <RN.Pressable accessibilityRole="button" onPress={onPress}>
        <RN.Text>{text}</RN.Text>
      </RN.Pressable>
    ),
  };
});
jest.mock('@components/ConfirmModal', () => mockNothing());
jest.mock('@components/FullscreenLoadingIndicator', () => mockNothing());
jest.mock('@components/HeaderWithBackButton', () => mockNothing());
jest.mock('@components/Icon', () => mockNothing());
jest.mock('@components/Icon/KirokuIcons', () => ({}));
jest.mock('@components/LinkAnimation', () => mockNothing());
jest.mock('@components/Modal', () => mockNothing());
jest.mock('@components/ScreenWrapper', () => mockChildren());
jest.mock('@components/ScrollView', () => mockChildren());
jest.mock('@components/Text', () => ({
  __esModule: true,
  default: jest.requireActual<MockReactNative>('react-native').Text,
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: mockUser}}),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useTheme', () => ({__esModule: true, default: () => ({})}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
jest.mock('@libs/ErrorUtils', () => ({raiseAppError: jest.fn()}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn()},
}));
jest.mock('@libs/OAuthCredential', () => ({getOAuthCredential: {}}));
jest.mock('@screens/Settings/Account/ReauthPromptModal', () => mockNothing());
jest.mock('@userActions/User', () => ({
  linkOAuthProvider: jest.fn(),
  unlinkOAuthProvider: jest.fn(),
}));

const CONNECT = 'connectedAccounts.actions.connect';
const DISCONNECT = 'connectedAccounts.actions.disconnect';
const USE_THE_APP = 'connectedAccounts.useTheApp';

function open(...linked: string[]) {
  mockUser.providerData = linked.map(providerId => ({providerId}));
  // The screen doesn't read its navigation props.
  const Screen = ConnectedAccountsScreen as unknown as React.ComponentType;
  render(<Screen />);
}

describe('where Apple and Google can not be asked', () => {
  it('offers no Connect, and says once to use the app', () => {
    open('password');

    expect(screen.queryByText(CONNECT)).toBeNull();
    expect(screen.getAllByText(USE_THE_APP)).toHaveLength(1);
  });

  it('still disconnects, and says nothing with both connected', () => {
    open('password', 'apple.com', 'google.com');

    expect(screen.getAllByText(DISCONNECT)).toHaveLength(2);
    expect(screen.queryByText(USE_THE_APP)).toBeNull();
  });
});

describe('in the phone app', () => {
  const getGoogleCredential = jest.fn(() => Promise.resolve(null));

  beforeEach(() => {
    getOAuthCredential['apple.com'] = jest.fn();
    getOAuthCredential['google.com'] = getGoogleCredential;
  });

  it('offers Connect for both', () => {
    open('password');

    expect(screen.getAllByText(CONNECT)).toHaveLength(2);
    expect(screen.queryByText(USE_THE_APP)).toBeNull();

    fireEvent.press(screen.getAllByText(CONNECT)[1]);
    expect(getGoogleCredential).toHaveBeenCalledTimes(1);
  });
});
