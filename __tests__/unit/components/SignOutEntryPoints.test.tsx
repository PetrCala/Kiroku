/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Every sign-out button. With nothing left to send they behave as before: the
 * buttons with a prompt show it, the others sign out at once. With something
 * unsent, each one asks first and names the loss.
 */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import AccountSuspendedModal from '@components/Modals/AccountSuspendedModal';
import OnboardingScreenLayout from '@components/OnboardingScreenLayout';
import VerifyEmailModal from '@components/VerifyEmailModal';
import type {UnsentChanges} from '@libs/UnsentChangesUtils';
import GenericErrorScreen from '@screens/ErrorScreen/GenericErrorScreen';
import SettingsScreen from '@screens/Settings/SettingsScreen';
import * as Session from '@userActions/Session';
import SCREENS from '@src/SCREENS';

let mockUnsentChanges: UnsentChanges | undefined;
jest.mock('@hooks/useUnsentChanges', () => ({
  __esModule: true,
  default: () => mockUnsentChanges,
}));

const mockSetLoadingText = jest.fn<Promise<void>, [string | null]>();
jest.mock('@userActions/App', () => ({
  setLoadingText: (text: string | null) => mockSetLoadingText(text),
}));
jest.mock('@userActions/Session', () => ({signOut: jest.fn()}));
jest.mock('@libs/actions/Session', () => ({signOut: jest.fn()}));

const mockAuth: {currentUser: {email: string; reload: () => void} | null} = {
  currentUser: null,
};
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: mockAuth}),
}));

jest.mock('@hooks/useFeatureFlag', () => ({
  __esModule: true,
  default: () => false,
}));

jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));

// The theme and style hooks reach the whole design system; hand out empties.
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () =>
    new Proxy(
      {},
      {
        get: (_target, key) =>
          typeof key === 'string' && key.startsWith('Symbol') ? undefined : {},
      },
    ),
}));
jest.mock('@hooks/useTheme', () => ({__esModule: true, default: () => ({})}));
jest.mock('@hooks/useStyleUtils', () => ({
  __esModule: true,
  default: () => ({
    getErrorScreenContainerStyle: () => ({}),
    getMarginBottom: () => ({}),
    getPaddingBottom: () => ({}),
  }),
}));

jest.mock('react-native-onyx', () => ({
  __esModule: true,
  useOnyx: () => [undefined, {status: 'loaded'}],
  default: {
    connect: jest.fn(),
    connectWithoutView: jest.fn(),
    set: jest.fn(),
    merge: jest.fn(),
  },
}));

// Kiroku Plus has nothing to do with signing out.
jest.mock('@hooks/useIsPlusPlanOn', () => ({
  __esModule: true,
  default: () => false,
}));
jest.mock('@screens/Settings/Plus/PlusBanner', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@screens/Settings/Plus/PlusLabRow', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('react-error-boundary', () => ({
  useErrorBoundary: () => ({resetBoundary: jest.fn()}),
}));

jest.mock('@components/ConfirmModal', () => {
  const {Text, TouchableOpacity, View} = require('react-native') as {
    Text: React.ComponentType<{children?: React.ReactNode}>;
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
      isVisible,
      prompt,
      onConfirm,
      onCancel,
    }: {
      isVisible: boolean;
      prompt: string;
      onConfirm: () => void;
      onCancel: () => void;
    }) =>
      isVisible ? (
        <View>
          <Text>{prompt}</Text>
          <TouchableOpacity
            accessibilityRole="button"
            testID="confirm"
            onPress={onConfirm}
          />
          <TouchableOpacity
            accessibilityRole="button"
            testID="cancel"
            onPress={onCancel}
          />
        </View>
      ) : null,
  };
});

jest.mock('@components/Button', () => {
  const {Text, TouchableOpacity} = require('react-native') as {
    Text: React.ComponentType<{children?: React.ReactNode}>;
    TouchableOpacity: React.ComponentType<{
      onPress?: () => void;
      accessibilityRole?: string;
      children?: React.ReactNode;
    }>;
  };
  return {
    __esModule: true,
    default: ({onPress, text}: {onPress?: () => void; text?: string}) => (
      <TouchableOpacity accessibilityRole="button" onPress={onPress}>
        <Text>{text}</Text>
      </TouchableOpacity>
    ),
  };
});

jest.mock('@components/Pressable', () => {
  const {TouchableOpacity} = require('react-native') as {
    TouchableOpacity: React.ComponentType<{
      onPress?: () => void;
      accessibilityRole?: string;
      children?: React.ReactNode;
    }>;
  };
  return {
    PressableWithFeedback: ({
      onPress,
      children,
    }: {
      onPress?: () => void;
      children?: React.ReactNode;
    }) => (
      <TouchableOpacity accessibilityRole="button" onPress={onPress}>
        {children}
      </TouchableOpacity>
    ),
  };
});

jest.mock('@components/Text', () => {
  const {Text} = require('react-native') as {
    Text: React.ComponentType<{children?: React.ReactNode}>;
  };
  return {
    __esModule: true,
    default: ({children}: {children?: React.ReactNode}) => (
      <Text>{children}</Text>
    ),
  };
});

jest.mock('@components/Modal', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/ScreenWrapper', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/SafeAreaConsumer', () => ({
  __esModule: true,
  default: ({
    children,
  }: {
    children: (insets: {
      paddingBottom: number;
      safeAreaPaddingBottomStyle: Record<string, number>;
    }) => React.ReactNode;
  }) => children({paddingBottom: 0, safeAreaPaddingBottomStyle: {}}),
}));

jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/Icon/KirokuIcons', () => ({}));
jest.mock('@components/Pressable/PressableWithoutFeedback', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/FullscreenLoadingIndicator', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/TextInput', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/TextLink', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DotIndicatorMessage', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/SuccessAnimation', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@screens/ErrorScreen/ErrorBodyText', () => ({
  __esModule: true,
  default: () => null,
}));

// What only the Settings screen reaches.
jest.mock('@components/MenuItem', () => {
  const {Text, TouchableOpacity} = require('react-native') as {
    Text: React.ComponentType<{children?: React.ReactNode}>;
    TouchableOpacity: React.ComponentType<{
      onPress?: () => void;
      accessibilityRole?: string;
      children?: React.ReactNode;
    }>;
  };
  return {
    __esModule: true,
    default: ({onPress, title}: {onPress?: () => void; title?: string}) => (
      <TouchableOpacity accessibilityRole="button" onPress={onPress}>
        <Text>{title}</Text>
      </TouchableOpacity>
    ),
  };
});
jest.mock('@components/ScrollView', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/ScrollOffsetContextProvider', () => {
  const {createContext} = jest.requireActual<typeof React>('react');
  return {
    ScrollOffsetContext: createContext({
      saveScrollOffset: () => {},
      getScrollOffset: () => 0,
    }),
  };
});
jest.mock('@components/OfflineIndicator', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/HeaderWithBackButton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@react-navigation/native', () => ({
  useRoute: () => ({}),
  useNavigation: () => ({}),
}));
jest.mock('@hooks/useSingleExecution', () => ({
  __esModule: true,
  default: () => ({
    isExecuting: false,
    singleExecution: (action: () => void) => action,
  }),
}));
jest.mock('@hooks/useWaitForNavigation', () => ({
  __esModule: true,
  default: () => (action: () => void) => action,
}));
jest.mock('@hooks/useBottomTabBarHeight', () => ({
  __esModule: true,
  default: () => 0,
}));
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@libs/SupporterUtils', () => ({
  __esModule: true,
  default: {isSupporterTierVisible: () => false},
}));

jest.mock('@libs/actions/Link', () => ({openExternalLink: jest.fn()}));
jest.mock('@userActions/User', () => ({}));
jest.mock('@libs/Navigation/Navigation', () => ({goBack: jest.fn()}));
jest.mock('@libs/UserUtils', () => ({
  getCurrentUserSupporterStatus: () => ({}),
}));
jest.mock('@libs/ValidationUtils', () => ({}));
jest.mock('@libs/Log', () => ({
  __esModule: true,
  default: {info: jest.fn(), warn: jest.fn()},
}));

const signOut = jest.mocked(Session.signOut);

const SIGN_OUT = 'settingsScreen.signOut';
const ORDINARY = 'settingsScreen.signOutConfirmationText';
const SESSIONS = 'settingsScreen.signOutUnsentSessionsText';

async function open(element: React.ReactElement) {
  render(element);
  await act(async () => {
    await Promise.resolve();
  });
}

beforeEach(() => {
  mockUnsentChanges = undefined;
  signOut.mockReset();
  signOut.mockResolvedValue(undefined);
  mockSetLoadingText.mockClear();
  mockAuth.currentUser = {email: 'jane@example.com', reload: jest.fn()};
});

describe.each([
  ['the verify email gate', () => <VerifyEmailModal />],
  ['the suspended account gate', () => <AccountSuspendedModal />],
  ['the crash screen', () => <GenericErrorScreen />],
])('signing out from %s', (_name, element) => {
  it('takes no extra step when everything has been sent', async () => {
    await open(element());

    fireEvent.press(screen.getByText(SIGN_OUT));

    expect(signOut).toHaveBeenCalledTimes(1);
    // Nothing that says the login ended without the person.
    expect(signOut).toHaveBeenCalledWith(expect.anything());
    expect(screen.queryByTestId('confirm')).toBeNull();
  });

  it('asks first when a session is unsent, and signs out on confirm', async () => {
    mockUnsentChanges = 'sessions';
    await open(element());

    fireEvent.press(screen.getByText(SIGN_OUT));

    expect(screen.getByText(SESSIONS)).toBeTruthy();
    expect(signOut).not.toHaveBeenCalled();

    fireEvent.press(screen.getByTestId('confirm'));

    expect(signOut).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('confirm')).toBeNull();
  });

  it('stays signed in on cancel', async () => {
    mockUnsentChanges = 'sessions';
    await open(element());

    fireEvent.press(screen.getByText(SIGN_OUT));
    fireEvent.press(screen.getByTestId('cancel'));

    expect(signOut).not.toHaveBeenCalled();
    expect(screen.queryByTestId('confirm')).toBeNull();
  });
});

// These two always had a prompt. Only what it says changes.
describe.each([
  ['Settings', () => <SettingsScreen />],
  [
    'onboarding',
    () => (
      <OnboardingScreenLayout screen={SCREENS.ONBOARDING.TERMS} testID="step">
        {null}
      </OnboardingScreenLayout>
    ),
  ],
])('signing out from %s', (_name, element) => {
  it.each([
    [undefined, ORDINARY],
    ['sessions' as const, SESSIONS],
  ])('with %s unsent the prompt reads %s', async (unsent, prompt) => {
    mockUnsentChanges = unsent;
    await open(element());

    fireEvent.press(screen.getByText(SIGN_OUT));

    expect(screen.getByText(prompt)).toBeTruthy();
    expect(signOut).not.toHaveBeenCalled();
  });
});

// The Settings screen sits inside the tabs, so its own loader would leave the
// tab bar showing. The app-wide one covers it.
describe('the loader while signing out from Settings', () => {
  async function signOutFromSettings() {
    await open(<SettingsScreen />);
    fireEvent.press(screen.getByText(SIGN_OUT));
    await act(async () => {
      fireEvent.press(screen.getByTestId('confirm'));
    });
  }

  it('covers the app and is left to the sign-out to take down', async () => {
    signOut.mockImplementation(async () => {
      expect(mockSetLoadingText.mock.calls).toEqual([
        ['settingsScreen.signingOut'],
      ]);
      mockAuth.currentUser = null;
    });

    await signOutFromSettings();

    expect(signOut).toHaveBeenCalledTimes(1);
    expect(mockSetLoadingText.mock.calls).toEqual([
      ['settingsScreen.signingOut'],
    ]);
  });

  it('comes down when the sign-out fails', async () => {
    await signOutFromSettings();

    expect(mockSetLoadingText.mock.lastCall).toEqual([null]);
  });
});
