/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what an older version stored */
/* eslint-disable rulesdir/no-onyx-connect, rulesdir/prefer-onyx-connect-in-libs -- test-only reads of the final Onyx state */

/**
 * A form draft is stored on the device as plain text, so a password must never
 * become one, and what older versions stored has to go.
 *
 * Runs the real form, its input wrapper, the migrations and Onyx. The text
 * input and what surrounds the form are stubbed.
 */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import Onyx from 'react-native-onyx';
import type {OnyxKey} from 'react-native-onyx';
import StorageMock from 'react-native-onyx/dist/storage/__mocks__';
import FormProvider from '@components/Form/FormProvider';
import InputWrapper from '@components/Form/InputWrapper';
import TextInput from '@components/TextInput';
import migrateOnyx, {LATEST_SCHEMA_VERSION} from '@libs/migrateOnyx';
import PasswordScreen from '@screens/Settings/Account/PasswordScreen';
import * as User from '@userActions/User';
import ONYXKEYS from '@src/ONYXKEYS';

type MockReactNative = {
  Pressable: React.ComponentType<Record<string, unknown>>;
  Text: React.ComponentType<{children: React.ReactNode}>;
  TextInput: React.ComponentType<Record<string, unknown>>;
};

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
      onInputChange,
    }: {
      label: string;
      value: string;
      onInputChange: (value: string) => void;
    }) => (
      <RN.TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onInputChange}
      />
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

jest.mock('@components/Alert', () => ({__esModule: true, default: jest.fn()}));
jest.mock('@components/DotIndicatorMessage', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/FullscreenLoadingIndicator', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/HeaderWithBackButton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/ScreenWrapper', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/Text', () => ({
  __esModule: true,
  default: jest.requireActual<MockReactNative>('react-native').Text,
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'uid-1'}}}),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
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
jest.mock('@userActions/User', () => ({updatePassword: jest.fn()}));

const CURRENT = 'password.currentPassword';
const NEW = 'password.newPassword';
const REPEATED = 'password.reEnter';
const DRAFT = ONYXKEYS.FORMS.PASSWORD_FORM_DRAFT;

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

function stored(key: OnyxKey): Promise<unknown> {
  return new Promise(resolve => {
    const connection = Onyx.connect({
      key,
      callback: (value: unknown) => {
        Onyx.disconnect(connection);
        resolve(value);
      },
    });
  });
}

async function type(label: string, text: string): Promise<void> {
  fireEvent.changeText(screen.getByLabelText(label), text);
  await settle();
}

function valueOf(label: string): unknown {
  return (screen.getByLabelText(label).props as {value?: unknown}).value;
}

async function openPasswordScreen(): Promise<void> {
  // The screen reads neither of its navigation props.
  const Screen = PasswordScreen as unknown as React.ComponentType;
  render(<Screen />);
  await settle();
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  jest.clearAllMocks();
  await Onyx.clear();
  await settle();
});

describe('a password typed into a form', () => {
  it('is not stored from the change password form', async () => {
    await openPasswordScreen();

    await type(CURRENT, 'Old-secret-1');
    await type(NEW, 'New-secret-1');
    await type(REPEATED, 'New-secret-1');

    expect(valueOf(NEW)).toBe('New-secret-1');
    expect(await stored(DRAFT)).toBeUndefined();
  });

  it('is not stored even when the field asks for a draft', async () => {
    render(
      <FormProvider
        formID={ONYXKEYS.FORMS.EMAIL_FORM}
        onSubmit={() => {}}
        submitButtonText="submit">
        <InputWrapper
          InputComponent={TextInput}
          inputID="email"
          label="email"
          shouldSaveDraft
        />
        <InputWrapper
          InputComponent={TextInput}
          inputID="password"
          label="password"
          secureTextEntry
          shouldSaveDraft
        />
      </FormProvider>,
    );
    await type('email', 'me@example.com');
    await type('password', 'secret');

    expect(await stored(ONYXKEYS.FORMS.EMAIL_FORM_DRAFT)).toEqual({
      email: 'me@example.com',
    });
  });

  it('is back in the form when the change fails', async () => {
    jest.mocked(User.updatePassword).mockRejectedValue(new Error('wrong'));
    await openPasswordScreen();
    await type(CURRENT, 'Old-secret-1');
    await type(NEW, 'New-secret-1');
    await type(REPEATED, 'New-secret-1');

    fireEvent.press(screen.getByText('submit'));
    await settle();

    expect(User.updatePassword).toHaveBeenCalledTimes(1);
    expect([CURRENT, NEW, REPEATED].map(valueOf)).toEqual([
      'Old-secret-1',
      'New-secret-1',
      'New-secret-1',
    ]);
    expect(await stored(DRAFT)).toBeUndefined();
  });
});

// 3 is where the first clean-up left an install: stamped, with the draft kept.
it.each([2, 3])(
  'a draft an older version stored is cleared at launch, from version %d',
  async version => {
    await Onyx.set(ONYXKEYS.ONYX_SCHEMA_VERSION, version);
    // Straight to storage: at launch nothing has read the draft into memory.
    await StorageMock.setItem(DRAFT, {currentPassword: 'Old-secret-1'});

    await expect(migrateOnyx()).resolves.toBe('completed');
    await settle();

    expect(await StorageMock.getAllKeys()).not.toContain(DRAFT);
    expect(await StorageMock.getItem(ONYXKEYS.ONYX_SCHEMA_VERSION)).toBe(
      LATEST_SCHEMA_VERSION,
    );
  },
);
