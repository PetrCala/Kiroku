/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The switch that lets the app collect product events (docs/experiments.md §4).
 * It has to be off until somebody turns it on, and out of sight while the app
 * collects nothing.
 */
import React from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import showAlert from '@components/Alert';
import PrivacyScreen from '@screens/Settings/Privacy/PrivacyScreen';
import * as Preferences from '@userActions/Preferences';
import type {Preferences as PreferencesType} from '@src/types/onyx';

let mockFlags: Record<string, boolean> = {};
let mockPreferences: Partial<PreferencesType> | undefined;

jest.mock('react-native-onyx', () => ({
  __esModule: true,
  default: {connect: jest.fn(), METHOD: {}},
  useOnyx: () => [undefined],
}));
jest.mock('@hooks/useFeatureFlag', () => ({
  __esModule: true,
  default: (flag: string) => !!mockFlags[flag],
}));
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => mockPreferences,
}));
jest.mock('@hooks/useCurrentUserDataVisibility', () => ({
  __esModule: true,
  default: () => undefined,
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: false}),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'uid-1'}}}),
}));
jest.mock('@userActions/Preferences', () => ({
  updatePreferences: jest.fn(() => Promise.resolve()),
}));
jest.mock('@userActions/Privacy', () => ({}));
jest.mock('@userActions/SessionLocations', () => ({
  forgetPurgeConfirmation: jest.fn(),
}));
jest.mock('@libs/Permissions/checkPermission', () => ({
  __esModule: true,
  default: () => Promise.resolve('granted'),
}));
jest.mock('@libs/Permissions/requestPermission', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn(), navigate: jest.fn()},
}));
jest.mock('@components/Alert', () => ({__esModule: true, default: jest.fn()}));

// Function declarations, because the mocks below are hoisted above everything else.
function mockChildren() {
  return {
    __esModule: true,
    default: ({children}: {children?: React.ReactNode}) => children ?? null,
  };
}
function mockNothing() {
  return {__esModule: true, default: () => null};
}
jest.mock('@components/ScreenWrapper', () => mockChildren());
jest.mock('@components/ScrollView', () => mockChildren());
jest.mock('@components/Section', () => mockChildren());
jest.mock('@components/OfflineWithFeedback', () => mockChildren());
jest.mock('@components/HeaderWithBackButton', () => mockNothing());
jest.mock('@components/Button', () => mockNothing());
jest.mock('@components/ConfirmModal', () => mockNothing());
jest.mock('@components/MenuItem', () => mockNothing());
jest.mock('@components/ErrorMessageRow', () => mockNothing());
jest.mock('@components/SessionVisibilityChoice', () => mockNothing());
jest.mock('@components/Text', () => ({
  __esModule: true,
  default: jest.requireActual<{Text: unknown}>('react-native').Text,
}));
jest.mock('@components/Switch', () => {
  const {Switch} = jest.requireActual<{
    Switch: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({
      isOn,
      onToggle,
      accessibilityLabel,
    }: {
      isOn: boolean;
      onToggle: (isOn: boolean) => void;
      accessibilityLabel: string;
    }) => (
      <Switch
        value={isOn}
        onValueChange={onToggle}
        accessibilityLabel={accessibilityLabel}
      />
    ),
  };
});

const LABEL = 'privacyScreen.usageData.label';

const mockedUpdate = jest.mocked(Preferences.updatePreferences);

function getSwitch() {
  return screen.getByLabelText(LABEL);
}

beforeEach(() => {
  mockFlags = {PRODUCT_EVENTS: true};
  mockPreferences = {crash_reporting_enabled: true};
  mockedUpdate.mockReset().mockResolvedValue(undefined);
});

it('is not there while product events are off', () => {
  mockFlags = {};
  render(<PrivacyScreen />);

  expect(screen.queryByLabelText(LABEL)).toBeNull();
  expect(screen.queryByText('privacyScreen.usageData.description')).toBeNull();
  expect(
    screen.getByLabelText('privacyScreen.crashReporting.label'),
  ).toBeTruthy();
});

it.each([
  ['no preferences', undefined, false],
  ['no answer yet', {}, false],
  ['a no', {usage_data_enabled: false}, false],
  ['a yes', {usage_data_enabled: true}, true],
])('follows %s', (_, preferences, isOn) => {
  mockPreferences = preferences;
  render(<PrivacyScreen />);

  expect(getSwitch().props.value).toBe(isOn);
});

it('saves only its own setting', async () => {
  render(<PrivacyScreen />);
  fireEvent(getSwitch(), 'valueChange', true);

  expect(getSwitch().props.value).toBe(true);
  expect(mockedUpdate.mock.calls).toEqual([[{usage_data_enabled: true}]]);
  await act(async () => {
    await Promise.resolve();
  });
  fireEvent(getSwitch(), 'valueChange', false);
  expect(getSwitch().props.value).toBe(false);
  expect(mockedUpdate).toHaveBeenLastCalledWith({usage_data_enabled: false});
  await act(async () => {
    await Promise.resolve();
  });
});

it('goes back and says so when saving fails', async () => {
  mockedUpdate.mockRejectedValue(new Error('no'));
  render(<PrivacyScreen />);
  fireEvent(getSwitch(), 'valueChange', true);

  await waitFor(() => expect(getSwitch().props.value).toBe(false));
  expect(showAlert).toHaveBeenCalledWith('privacyScreen.error.save', 'no');
});
