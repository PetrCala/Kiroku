/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * A wrong password on the two screens that ask for the current one: the message
 * is under that field, what was typed is still there, and no alert comes up.
 * And an account that this platform can't delete says so before asking. Whoever
 * pays for Kiroku Plus reads there that deleting the account doesn't end it.
 *
 * Runs the real form and Onyx. The text input and what surrounds the form are
 * stubbed.
 */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import Onyx from 'react-native-onyx';
import * as ErrorUtils from '@libs/ErrorUtils';
import {getOAuthCredential} from '@libs/OAuthCredential';
import PasswordScreen from '@screens/Settings/Account/PasswordScreen';
import DeleteAccountScreen from '@screens/Settings/DeleteAccountScreen';
import * as CloseAccount from '@userActions/CloseAccount';
import * as User from '@userActions/User';
import ERRORS from '@src/ERRORS';
import ONYXKEYS from '@src/ONYXKEYS';
import type {PlusRecord} from '@src/types/onyx';

type MockReactNative = {
  Pressable: React.ComponentType<Record<string, unknown>>;
  Text: React.ComponentType<{children: React.ReactNode}>;
  TextInput: React.ComponentType<Record<string, unknown>>;
};

const mockUser = {providerData: [{providerId: 'password'}]};

jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));
jest.mock('@react-navigation/native', () => ({useFocusEffect: () => {}}));

jest.mock('@components/TextInput', () => {
  const RN = jest.requireActual<MockReactNative>('react-native');
  return {
    __esModule: true,
    default: ({
      label,
      value,
      errorText,
      onInputChange,
    }: {
      label: string;
      value: string;
      errorText: string;
      onInputChange: (value: string) => void;
    }) => (
      <>
        <RN.TextInput
          accessibilityLabel={label}
          value={value}
          onChangeText={onInputChange}
        />
        <RN.Text>{`${label}: ${errorText}`}</RN.Text>
      </>
    ),
  };
});
jest.mock('@components/Form/FormWrapper', () => {
  const RN = jest.requireActual<MockReactNative>('react-native');
  return {
    __esModule: true,
    default: ({
      children,
      onSubmit,
    }: {
      children: React.ReactNode;
      onSubmit: () => void;
    }) => (
      <>
        {children}
        <RN.Pressable accessibilityRole="button" onPress={onSubmit}>
          <RN.Text>submit</RN.Text>
        </RN.Pressable>
      </>
    ),
  };
});
jest.mock('@components/ConfirmModal', () => {
  const RN = jest.requireActual<MockReactNative>('react-native');
  return {
    __esModule: true,
    default: ({
      isVisible,
      onConfirm,
    }: {
      isVisible: boolean;
      onConfirm: () => void;
    }) =>
      isVisible ? (
        <RN.Pressable accessibilityRole="button" onPress={onConfirm}>
          <RN.Text>confirm</RN.Text>
        </RN.Pressable>
      ) : null,
  };
});

// Function declarations, because the mocks are hoisted above everything else.
function mockNothing() {
  return {__esModule: true, default: () => null};
}
jest.mock('@components/Alert', () => ({__esModule: true, default: jest.fn()}));
jest.mock('@components/DotIndicatorMessage', () => mockNothing());
jest.mock('@components/FullscreenLoadingIndicator', () => mockNothing());
jest.mock('@components/HeaderWithBackButton', () => mockNothing());
jest.mock('@components/ScreenWrapper', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/Text', () => ({
  __esModule: true,
  default: jest.requireActual<MockReactNative>('react-native').Text,
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: mockUser}}),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (key: string, params?: {store?: string}) =>
      params?.store ? `${key} ${params.store}` : key,
  }),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
jest.mock('@libs/Browser', () => ({getBrowser: () => ''}));
jest.mock('@libs/ErrorUtils', () => ({
  __esModule: true,
  addErrorMessage: jest.fn(),
  raiseAppError: jest.fn(),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn()},
}));
jest.mock('@libs/OAuthCredential', () => ({getOAuthCredential: {}}));
jest.mock('@userActions/CloseAccount', () => ({
  clearError: jest.fn(),
  closeAccount: jest.fn(),
}));
jest.mock('@userActions/User', () => ({updatePassword: jest.fn()}));

const MESSAGE = 'errors.auth.wrongPassword.message';
const REASON = 'deleteAccountScreen.enterMessageHere';
const PASSWORD = 'deleteAccountScreen.enterPassword';
const UNSUPPORTED = 'deleteAccountScreen.error.unsupportedProvider';

const firebaseError = (code: string) =>
  Object.assign(new Error(`Firebase: Error (${code}).`), {code});

async function settle(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 10; i++) {
      // eslint-disable-next-line no-await-in-loop -- sequential tick flush
      await new Promise<void>(resolve => {
        setTimeout(resolve, 0);
      });
    }
  });
}

async function type(label: string, text: string): Promise<void> {
  fireEvent.changeText(screen.getByLabelText(label), text);
  await settle();
}

async function press(text: string): Promise<void> {
  fireEvent.press(screen.getByText(text));
  await settle();
}

function valueOf(label: string): unknown {
  return (screen.getByLabelText(label).props as {value?: unknown}).value;
}

async function open(screenToOpen: unknown) {
  // Neither screen reads its navigation props.
  const Screen = screenToOpen as React.ComponentType;
  render(<Screen />);
  await settle();
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  jest.clearAllMocks();
  mockUser.providerData = [{providerId: 'password'}];
  Object.keys(getOAuthCredential).forEach(key => {
    delete getOAuthCredential[key];
  });
  await Onyx.clear();
  await settle();
});

describe.each([ERRORS.AUTH.WRONG_PASSWORD, ERRORS.AUTH.INVALID_CREDENTIAL])(
  'when Firebase answers %s',
  code => {
    it('the change password form says it under the current password', async () => {
      jest.mocked(User.updatePassword).mockRejectedValue(firebaseError(code));
      await open(PasswordScreen);
      await type('password.currentPassword', 'Wrong-secret-1');
      await type('password.newPassword', 'New-secret-1');
      await type('password.reEnter', 'New-secret-1');
      await press('submit');

      expect(
        screen.getByText(`password.currentPassword: ${MESSAGE}`),
      ).toBeTruthy();
      expect(valueOf('password.newPassword')).toBe('New-secret-1');
      expect(ErrorUtils.raiseAppError).not.toHaveBeenCalled();

      await type('password.currentPassword', 'Old-secret-1');
      expect(screen.queryByText(new RegExp(MESSAGE))).toBeNull();
    });

    it('the delete account form says it under the password', async () => {
      jest
        .mocked(CloseAccount.closeAccount)
        .mockRejectedValue(firebaseError(code));
      await open(DeleteAccountScreen);
      await type(REASON, 'too many beers');
      await type(PASSWORD, 'Wrong-secret-1');
      await press('submit');
      await press('confirm');

      expect(screen.getByText(`${PASSWORD}: ${MESSAGE}`)).toBeTruthy();
      expect(screen.queryByText('confirm')).toBeNull();
      expect(valueOf(REASON)).toBe('too many beers');
      expect(ErrorUtils.raiseAppError).not.toHaveBeenCalled();
    });
  },
);

it('does not show the message again on the next visit', async () => {
  jest
    .mocked(User.updatePassword)
    .mockRejectedValue(firebaseError(ERRORS.AUTH.WRONG_PASSWORD));
  await open(PasswordScreen);
  await type('password.currentPassword', 'Wrong-secret-1');
  await press('submit');
  expect(screen.getByText(new RegExp(MESSAGE))).toBeTruthy();

  screen.unmount();
  await settle();
  await open(PasswordScreen);

  expect(screen.queryByText(new RegExp(MESSAGE))).toBeNull();
});

it('keeps the alert for anything else', async () => {
  jest
    .mocked(User.updatePassword)
    .mockRejectedValue(firebaseError(ERRORS.AUTH.TOO_MANY_REQUESTS));
  jest
    .mocked(CloseAccount.closeAccount)
    .mockRejectedValue(new Error('Failed to fetch'));

  await open(PasswordScreen);
  await type('password.currentPassword', 'Old-secret-1');
  await press('submit');
  expect(ErrorUtils.raiseAppError).toHaveBeenCalledTimes(1);

  screen.unmount();
  await open(DeleteAccountScreen);
  await type(PASSWORD, 'Old-secret-1');
  await press('submit');
  await press('confirm');
  expect(ErrorUtils.raiseAppError).toHaveBeenLastCalledWith(
    ERRORS.AUTH.ACCOUNT_DELETION_FAILED,
    expect.any(Error),
  );
  expect(screen.queryByText(new RegExp(MESSAGE))).toBeNull();
});

describe.each(['google.com', 'apple.com'])(
  'deleting an account that signs in with %s',
  providerId => {
    beforeEach(() => {
      mockUser.providerData = [{providerId}, {providerId: 'password'}];
    });

    it('is not offered where the provider can not be asked', async () => {
      await open(DeleteAccountScreen);

      expect(screen.getByText(UNSUPPORTED)).toBeTruthy();
      expect(screen.queryByText('submit')).toBeNull();
      expect(screen.queryByLabelText(REASON)).toBeNull();
    });

    it('is offered where it can', async () => {
      getOAuthCredential[providerId] = jest.fn();
      await open(DeleteAccountScreen);

      expect(screen.queryByText(UNSUPPORTED)).toBeNull();
      expect(screen.getByText('submit')).toBeTruthy();
    });
  },
);

describe('deleting an account that pays for Kiroku Plus', () => {
  const NOTE = 'plus.member.deleteNote';
  const DAY = 24 * 60 * 60 * 1000;
  const openWith = async (record: Partial<PlusRecord>) => {
    // eslint-disable-next-line rulesdir/prefer-actions-set-data -- the way app open delivers it
    await Onyx.merge(ONYXKEYS.USER_PRIVATE_DATA, {
      plus: {
        status: 'active',
        since: Date.now() - 40 * DAY,
        expires_at: Date.now() + 20 * DAY,
        will_renew: true,
        store: 'APP_STORE',
        updated_at: Date.now(),
        ...record,
      },
    });
    await open(DeleteAccountScreen);
  };

  // The plan's flag is off in all of these.
  it.each<[string, Partial<PlusRecord>, string]>([
    ['the App Store', {}, 'plus.appStore'],
    ['Google Play', {store: 'PLAY_STORE'}, 'plus.googlePlay'],
    [
      'a store that waits for the payment',
      {status: 'grace_period', expires_at: Date.now() - 10 * DAY},
      'plus.appStore',
    ],
  ])('says before the button that %s goes on', async (_name, record, store) => {
    await openWith(record);
    expect(screen.getByText(`${NOTE} ${store}`)).toBeTruthy();
    const page = JSON.stringify(screen.toJSON());
    expect(page.indexOf(NOTE)).toBeGreaterThan(page.indexOf(PASSWORD));
    expect(page.indexOf(NOTE)).toBeLessThan(page.indexOf('submit'));
  });

  it.each<[string, Partial<PlusRecord>]>([
    ['after the end', {status: 'expired'}],
    ['about a gift', {store: 'KIROKU'}],
  ])('says nothing %s', async (_name, record) => {
    await openWith(record);
    expect(screen.queryByText(new RegExp(NOTE))).toBeNull();
    expect(screen.getByText('submit')).toBeTruthy();
  });

  it('says nothing to somebody who never had it', async () => {
    await open(DeleteAccountScreen);
    expect(screen.queryByText(new RegExp(NOTE))).toBeNull();
  });
});
