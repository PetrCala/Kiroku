/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly, the way app open delivers it */

/**
 * The two switches of friend suggestions (docs/friend-suggestions.md, 1): both
 * on until somebody says no, and out of sight while the feature is off. On the
 * real Onyx and the real write queue, with only HTTP stubbed.
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import OnyxCache from 'react-native-onyx/dist/OnyxCache';
import {READ_COMMANDS} from '@libs/API/types';
import HttpsError from '@libs/Errors/HttpsError';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import PrivacyScreen from '@screens/Settings/Privacy/PrivacyScreen';
import ONYXKEYS from '@src/ONYXKEYS';
import type {FriendSuggestions} from '@src/types/onyx';
import type {Errors} from '@src/types/onyx/OnyxCommon';

let mockFlags: Record<string, boolean> = {};
let mockIsOffline = false;
// What a launch remembers about its reads goes by the account.
let mockUserID = 'me';
let accounts = 0;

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
  getFirebaseAuth: () => ({currentUser: {uid: mockUserID}}),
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
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: mockIsOffline}),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useNearbyFriends', () => ({
  __esModule: true,
  default: () => ({isAvailable: false, isReady: false, isOn: false}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: mockUserID}}}),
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

const SHOW_ME = 'friendSuggestions.showMe.label';
const SUGGEST_ME = 'friendSuggestions.suggestMe.label';
const ERROR = 'privacyScreen.error.save';
const READ = READ_COMMANDS.OPEN_FRIEND_SUGGESTIONS;

const isOn = (label: string) =>
  screen.getByLabelText(label).props.value as boolean;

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

async function renderScreen() {
  const view = render(<PrivacyScreen />);
  await settle();
  return {
    rerender: async () => {
      view.rerender(<PrivacyScreen />);
      await settle();
    },
  };
}

async function toggle(label: string, value: boolean) {
  fireEvent(screen.getByLabelText(label), 'valueChange', value);
  await settle();
}

const sent = () =>
  mockXhr.mock.calls
    .filter(([command]) => command !== READ)
    .map(([command, {enabled, hidden}]) => [command, enabled ?? hidden]);
const countReads = () =>
  mockXhr.mock.calls.filter(([command]) => command === READ).length;

/** What the server has to say about the user's suggestions. */
const answerRead = (value: FriendSuggestions) =>
  mockXhr.mockImplementation(command =>
    Promise.resolve({
      jsonCode: 200,
      onyxData:
        command === READ
          ? [{onyxMethod: 'set', key: ONYXKEYS.FRIEND_SUGGESTIONS, value}]
          : [],
    }),
  );

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  mockFlags = {FRIEND_SUGGESTIONS: true};
  mockIsOffline = false;
  accounts++;
  mockUserID = `me-${accounts}`;
  mockXhr.mockReset().mockResolvedValue({jsonCode: 200, onyxData: []});
  SequentialQueue.resetQueue();
  await Onyx.clear();
});

it('aren’t there with the feature off', async () => {
  mockFlags = {};
  await renderScreen();
  expect(screen.queryByLabelText(SHOW_ME)).toBeNull();
  expect(screen.queryByLabelText(SUGGEST_ME)).toBeNull();
  expect(
    screen.getByLabelText('privacyScreen.hideFromAllFriends.label'),
  ).toBeTruthy();
});

it('are on until somebody says no', async () => {
  await renderScreen();
  expect([isOn(SHOW_ME), isOn(SUGGEST_ME)]).toEqual([true, true]);
});

it('follow what the server says', async () => {
  await Onyx.multiSet({
    [ONYXKEYS.FRIEND_SUGGESTIONS]: {is_off: true},
    [ONYXKEYS.DATA_VISIBILITY]: {hide_from_suggestions: true},
  });
  await renderScreen();
  expect([isOn(SHOW_ME), isOn(SUGGEST_ME)]).toEqual([false, false]);
});

// "Off" comes only with the answer to who to suggest, and Home doesn't ask for
// that on a new phone, nor while it holds "off".
describe('opening the screen', () => {
  it('learns on a new phone that suggestions are off', async () => {
    answerRead({is_off: true, fetched_at: 1000});
    await renderScreen();
    expect(countReads()).toBe(1);
    expect(isOn(SHOW_ME)).toBe(false);
  });

  it('learns that they’re on again', async () => {
    await Onyx.set(ONYXKEYS.FRIEND_SUGGESTIONS, {
      is_off: true,
      fetched_at: 1000,
    });
    answerRead({fetched_at: 2000});
    await renderScreen();
    expect(countReads()).toBe(1);
    expect(isOn(SHOW_ME)).toBe(true);
  });

  it('asks nothing while the device holds an answer and it says on', async () => {
    await Onyx.set(ONYXKEYS.FRIEND_SUGGESTIONS, {fetched_at: 1000});
    await renderScreen();
    expect(countReads()).toBe(0);
  });

  // Like at launch: it's stored, and has yet to be read into memory.
  it('waits for what the device holds before it asks', async () => {
    await Onyx.set(ONYXKEYS.FRIEND_SUGGESTIONS, {fetched_at: 1000});
    OnyxCache.drop(ONYXKEYS.FRIEND_SUGGESTIONS);
    OnyxCache.addKey(ONYXKEYS.FRIEND_SUGGESTIONS);
    await renderScreen();
    expect(countReads()).toBe(0);
  });

  it('asks nothing with the feature off', async () => {
    mockFlags = {};
    await renderScreen();
    expect(countReads()).toBe(0);
  });

  it('waits for the connection, and asks once', async () => {
    mockIsOffline = true;
    const view = await renderScreen();
    expect(countReads()).toBe(0);
    mockIsOffline = false;
    await view.rerender();
    expect(countReads()).toBe(1);
    // The user's own switch needs no question.
    await toggle(SHOW_ME, false);
    await toggle(SHOW_ME, true);
    expect(countReads()).toBe(1);
  });
});

it('change one thing each, there and back', async () => {
  await renderScreen();
  await toggle(SHOW_ME, false);
  expect([isOn(SHOW_ME), isOn(SUGGEST_ME)]).toEqual([false, true]);
  await toggle(SHOW_ME, true);
  await toggle(SUGGEST_ME, false);
  expect([isOn(SHOW_ME), isOn(SUGGEST_ME)]).toEqual([true, false]);
  await toggle(SUGGEST_ME, true);
  expect([isOn(SHOW_ME), isOn(SUGGEST_ME)]).toEqual([true, true]);
  expect(sent()).toEqual([
    ['SetFriendSuggestionsEnabled', false],
    ['SetFriendSuggestionsEnabled', true],
    ['SetHideFromSuggestions', true],
    ['SetHideFromSuggestions', false],
  ]);
});

it.each([SHOW_ME, SUGGEST_ME])(
  '%s goes back and says so when the server refuses, until it is dismissed',
  async label => {
    mockXhr.mockRejectedValue(
      new HttpsError({message: 'Bad Request', status: '400'}),
    );
    await renderScreen();
    await toggle(label, false);

    expect(isOn(label)).toBe(true);
    fireEvent.press(screen.getByText(ERROR));
    await settle();
    expect(screen.queryByText(ERROR)).toBeNull();
  },
);
