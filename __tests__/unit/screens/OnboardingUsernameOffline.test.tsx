/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test sets the stored network state directly */

/**
 * The last onboarding step has to work without a connection: the username
 * waits in the write queue, so nothing is left to hold the user on the screen.
 *
 * Runs the real form with its real submit button against the stored network
 * state. What picking a username does next is in DisplayNameScreen.test.tsx.
 */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import Onyx from 'react-native-onyx';
import OnyxProvider from '@components/OnyxProvider';
import DisplayNameScreen from '@screens/Onboarding/DisplayNameScreen';
import * as Onboarding from '@userActions/Onboarding';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';

const mockUser = {uid: 'uid-1'};

jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: () => {},
  useIsFocused: () => true,
}));
jest.mock('@components/Alert', () => ({__esModule: true, default: jest.fn()}));
jest.mock('@components/FormHelpMessage', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/SafeAreaConsumer', () => ({
  __esModule: true,
  default: ({
    children,
  }: {
    children: (insets: Record<string, unknown>) => React.ReactNode;
  }) => children({safeAreaPaddingBottomStyle: {}}),
}));
jest.mock('@components/Text', () => ({
  __esModule: true,
  default: jest.requireActual<{Text: React.ComponentType}>('react-native').Text,
}));
jest.mock('@components/TextLink', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/TextInput', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/OfflineIndicator', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/OnboardingScreenLayout', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/FullscreenLoadingIndicator', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Button', () => {
  const RN = jest.requireActual<{
    Pressable: React.ComponentType<Record<string, unknown>>;
    Text: React.ComponentType<{children: React.ReactNode}>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({
      text,
      isDisabled,
      onPress,
    }: {
      text: string;
      isDisabled?: boolean;
      onPress?: () => void;
    }) => (
      <RN.Pressable
        accessibilityRole="button"
        disabled={isDisabled}
        onPress={onPress}>
        <RN.Text>{text}</RN.Text>
      </RN.Pressable>
    ),
  };
});
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: mockUser}}),
}));
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => ({profile: {display_name: 'jane'}}),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useSafePaddingBottomStyle', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
jest.mock('@userActions/Onboarding', () => ({
  setDisplayName: jest.fn(() => Promise.resolve()),
  completeOnboarding: jest.fn(() => Promise.resolve()),
  navigateAfterOnboarding: jest.fn(),
}));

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

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

it('finishes onboarding when there is no connection', async () => {
  await Onyx.set(ONYXKEYS.NETWORK, {
    isOffline: true,
    networkStatus: CONST.NETWORK.NETWORK_STATUS.OFFLINE,
  });
  // The screen reads neither of its navigation props.
  const Screen = DisplayNameScreen as React.ComponentType;
  render(
    <OnyxProvider>
      <Screen />
    </OnyxProvider>,
  );
  await settle();

  fireEvent.press(screen.getByText('common.continue'));
  await settle();

  expect(Onboarding.setDisplayName).toHaveBeenCalledWith(mockUser, 'jane');
  expect(Onboarding.completeOnboarding).toHaveBeenCalledTimes(1);
  expect(Onboarding.navigateAfterOnboarding).toHaveBeenCalledTimes(1);
});
