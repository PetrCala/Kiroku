/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly, the way app open delivers it */

/**
 * The switch that lets the app collect product events (docs/experiments.md §4).
 * It has to be off until somebody turns it on, and out of sight while the app
 * collects nothing.
 *
 * It runs on the real Onyx and the real write queue, with only HTTP stubbed: a
 * write never tells its caller that it was refused, so a stubbed action would
 * have to fail in a way the real one can't.
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import HttpsError from '@libs/Errors/HttpsError';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import PrivacyScreen from '@screens/Settings/Privacy/PrivacyScreen';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Errors} from '@src/types/onyx/OnyxCommon';

let mockFlags: Record<string, boolean> = {};

// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

const mockXhr = jest.fn<Promise<unknown>, [string, Record<string, unknown>]>();
jest.mock('@libs/HttpUtils', () => ({
  __esModule: true,
  default: {
    xhr: (command: string, data: Record<string, unknown>) =>
      mockXhr(command, data),
    cancelPendingRequests: jest.fn(),
  },
}));
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: 'uid-1'}}),
}));
jest.mock('@libs/ActiveClientManager', () => ({
  isClientTheLeader: () => true,
  isReady: () => true,
}));
jest.mock('@libs/Pusher/pusher', () => ({getPusherSocketID: () => ''}));
jest.mock('@react-native-community/netinfo', () =>
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return
  require('@react-native-community/netinfo/jest/netinfo-mock'),
);
jest.mock('@libs/Localize', () => ({translateLocal: (key: string) => key}));

jest.mock('@hooks/useFeatureFlag', () => ({
  __esModule: true,
  default: (flag: string) => !!mockFlags[flag],
}));
// The row for nearby friends reads the user's friends.
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => undefined,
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
jest.mock('@components/OfflineWithFeedback', () => {
  const {Text} = jest.requireActual<{
    Text: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({
      children,
      errors,
      onClose,
    }: {
      children?: React.ReactNode;
      errors?: Errors | null;
      onClose?: () => void;
    }) => (
      <>
        {children}
        {Object.values(errors ?? {}).map(error => (
          <Text key={String(error)} onPress={onClose}>
            {error}
          </Text>
        ))}
      </>
    ),
  };
});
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

const ERROR = 'privacyScreen.error.save';

function getSwitch() {
  return screen.getByLabelText(LABEL);
}

/** Let Onyx and the queue do what they have to do. */
async function settle() {
  await act(async () => {
    for (let i = 0; i < 10; i++) {
      // eslint-disable-next-line no-await-in-loop -- one tick after another
      await new Promise<void>(resolve => {
        setTimeout(resolve, 0);
      });
    }
  });
}

async function renderScreen(preferences?: Record<string, unknown>) {
  if (preferences) {
    await Onyx.set(ONYXKEYS.PREFERENCES, preferences);
  }
  render(<PrivacyScreen />);
  await settle();
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  mockFlags = {PRODUCT_EVENTS: true};
  mockXhr.mockReset().mockResolvedValue({jsonCode: 200, onyxData: []});
  SequentialQueue.resetQueue();
  await Onyx.clear();
});

it('is not there while product events are off', async () => {
  mockFlags = {};
  await renderScreen({});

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
])('follows %s', async (_, preferences, isOn) => {
  await renderScreen(preferences);

  expect(getSwitch().props.value).toBe(isOn);
});

it('shows the new value before the server has it, and sends each one', async () => {
  let respond: (response: unknown) => void = () => {};
  mockXhr.mockImplementation(
    () =>
      new Promise(resolve => {
        respond = resolve;
      }),
  );
  await renderScreen({});
  fireEvent(getSwitch(), 'valueChange', true);
  await settle();
  expect(getSwitch().props.value).toBe(true);

  respond({jsonCode: 200, onyxData: []});
  await settle();
  fireEvent(getSwitch(), 'valueChange', false);
  await settle();
  expect(getSwitch().props.value).toBe(false);
  // Answered, or the queue would still hold it in the next test.
  respond({jsonCode: 200, onyxData: []});
  await settle();
  expect(mockXhr.mock.calls.map(([, data]) => data.usage_data_enabled)).toEqual(
    [true, false],
  );
  expect(screen.queryByText(ERROR)).toBeNull();
});

it('goes back and says so when the server refuses, until it is dismissed', async () => {
  mockXhr.mockRejectedValue(
    new HttpsError({message: 'Bad Request', status: '400'}),
  );
  await renderScreen({});
  fireEvent(getSwitch(), 'valueChange', true);
  await settle();

  expect(getSwitch().props.value).toBe(false);
  fireEvent.press(screen.getByText(ERROR));
  await settle();
  expect(screen.queryByText(ERROR)).toBeNull();
});

// These have no line of their own for a refusal: the user is told in an alert
// (`RefusedWriteAlert`), and the switch has to agree with it.
it.each([
  ['crashReporting', 'crash_reporting_enabled', true, false],
  ['emailMarketing', 'email_marketing_consent', false, true],
  [
    'trackLocationDuringSessions',
    'track_location_during_sessions',
    false,
    true,
  ],
])(
  'the %s switch goes back when the server refuses',
  async (name, field, valueBefore, valueAsked) => {
    let refuse: () => void = () => {};
    mockXhr.mockImplementation(
      () =>
        new Promise((_, reject) => {
          refuse = () =>
            reject(new HttpsError({message: 'Bad Request', status: '400'}));
        }),
    );
    await renderScreen({[field]: valueBefore});
    const getThisSwitch = () =>
      screen.getByLabelText(`privacyScreen.${name}.label`);
    fireEvent(getThisSwitch(), 'valueChange', valueAsked);
    await settle();
    expect(getThisSwitch().props.value).toBe(valueAsked);

    refuse();
    await settle();
    expect(getThisSwitch().props.value).toBe(valueBefore);
  },
);

it('follows a change made on another device after one made here', async () => {
  await renderScreen({});
  fireEvent(getSwitch(), 'valueChange', true);
  await settle();
  await Onyx.merge(ONYXKEYS.PREFERENCES, {usage_data_enabled: false});
  await settle();

  expect(getSwitch().props.value).toBe(false);
});
