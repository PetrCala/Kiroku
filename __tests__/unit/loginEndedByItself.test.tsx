/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by the module shape */

/**
 * Two places sign out because the login is over, not because somebody pressed
 * "Sign out": Apple took back the credential, and the email screen finds nobody
 * signed in. They say so, and the Apple Watch keeps its own sign-in.
 */
import {act, render} from '@testing-library/react-native';
import React from 'react';
import AppleAuthWrapper from '@components/SignInButtons/AppleAuthWrapper';
import EmailScreen from '@screens/Settings/Account/EmailScreen';
import * as Session from '@userActions/Session';

const mockAuth = {currentUser: null};
let mockRevokeCredential: () => void = () => {};

jest.mock('@invertase/react-native-apple-authentication', () => ({
  __esModule: true,
  default: {
    isSupported: true,
    onCredentialRevoked: (listener: () => void) => {
      mockRevokeCredential = listener;
      return () => {};
    },
  },
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: mockAuth}),
}));
jest.mock('@userActions/Session', () => ({
  signOut: jest.fn(() => Promise.resolve()),
}));

// Function declarations, because the mocks are hoisted above everything else.
function mockNothing() {
  return {__esModule: true, default: () => null};
}
jest.mock('@components/DotIndicatorMessage', () => mockNothing());
jest.mock('@components/Form/FormProvider', () => mockNothing());
jest.mock('@components/Form/InputWrapper', () => mockNothing());
jest.mock('@components/FullscreenLoadingIndicator', () => mockNothing());
jest.mock('@components/HeaderWithBackButton', () => mockNothing());
jest.mock('@components/ScreenWrapper', () => mockNothing());
jest.mock('@components/Text', () => mockNothing());
jest.mock('@components/TextInput', () => mockNothing());
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
jest.mock('@libs/ErrorUtils', () => ({}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: () => {}},
}));
jest.mock('@libs/ValidationUtils', () => ({}));
jest.mock('@userActions/User', () => ({}));

const signOut = jest.mocked(Session.signOut);

async function open(element: React.ReactElement) {
  render(element);
  await act(async () => {
    await Promise.resolve();
  });
}

beforeEach(() => {
  signOut.mockClear();
});

it('a revoked Apple credential', async () => {
  await open(<AppleAuthWrapper />);
  expect(signOut).not.toHaveBeenCalled();
  mockRevokeCredential();
  expect(signOut).toHaveBeenCalledTimes(1);
  expect(signOut).toHaveBeenCalledWith(mockAuth, {isByPerson: false});
});

it('the email screen with nobody signed in', async () => {
  // It reads none of its navigation props.
  const Screen = EmailScreen as unknown as React.ComponentType;
  await open(<Screen />);
  expect(signOut).toHaveBeenCalledTimes(1);
  expect(signOut).toHaveBeenCalledWith(mockAuth, {isByPerson: false});
});
