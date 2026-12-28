/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) and RTDB-shaped fields are dictated elsewhere */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly, the way app open delivers it */

/**
 * The palette picker shows a tap at once, and goes back with the stored value
 * when the server refuses the change. Real Onyx and the real write queue, with
 * only HTTP stubbed.
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import HttpsError from '@libs/Errors/HttpsError';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import {PALETTES} from '@libs/SessionColorPalettes';
import ColorPaletteScreen from '@screens/Settings/Preferences/ColorPaletteScreen';
import ONYXKEYS from '@src/ONYXKEYS';

jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

const mockXhr = jest.fn();
jest.mock('@libs/HttpUtils', () => ({
  __esModule: true,
  default: {
    xhr: (): Promise<unknown> => mockXhr() as Promise<unknown>,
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
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn(), navigate: jest.fn()},
}));

const mockAnyStyle = () => new Proxy({}, {get: () => () => ({})});
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useStyleUtils', () => ({
  __esModule: true,
  default: () => mockAnyStyle(),
}));
jest.mock('@hooks/useTheme', () => ({__esModule: true, default: () => ({})}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
jest.mock('@hooks/useFeatureAccess', () => ({
  __esModule: true,
  default: () => ({isAvailable: true, isLocked: false}),
}));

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
jest.mock('@components/ScreenWrapper', () => mockChildren());
jest.mock('@components/ScrollView', () => mockChildren());
jest.mock('@components/Section', () => mockNothing());
jest.mock('@components/HeaderWithBackButton', () => mockNothing());
jest.mock('@components/Icon', () => mockNothing());
jest.mock('@components/Icon/KirokuIcons', () => ({}));
jest.mock('@components/PlusBadge', () => mockNothing());
jest.mock('@components/Text', () => mockNothing());
jest.mock('@screens/Settings/Preferences/PaletteWeekPreview', () =>
  mockNothing(),
);
// What there is with Kiroku Plus on has a test of its own (PlusPalettes).
jest.mock('@screens/Settings/Preferences/PlusPaletteSection', () =>
  mockNothing(),
);
jest.mock('@screens/Settings/Preferences/KeepPaletteBar', () => mockNothing());
jest.mock('@components/Pressable', () => ({
  PressableWithFeedback: jest.requireActual<{Pressable: unknown}>(
    'react-native',
  ).Pressable,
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

const CLASSIC = 'colorPaletteScreen.palettes.classic';
const CUSTOM = 'colorPaletteScreen.custom.select';
const USE_OWN = 'colorPaletteScreen.useOwnPaletteForOthers.label';

const custom = {
  green: '#111111',
  yellow: '#222222',
  orange: '#333333',
  red: '#444444',
  black: '#555555',
};

let refuse: () => void = () => {};

async function settle() {
  await act(async () => {
    for (let i = 0; i < 10; i++) {
      // eslint-disable-next-line no-await-in-loop -- sequential tick flush
      await new Promise<void>(resolve => {
        setTimeout(resolve, 0);
      });
    }
  });
}

const isSelected = (label: string) =>
  (
    screen.getByLabelText(label).props as {
      accessibilityState?: {selected?: boolean};
    }
  ).accessibilityState?.selected;
const isUsingOwn = () =>
  (screen.getByLabelText(USE_OWN).props as {value?: boolean}).value;

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  mockXhr.mockReset().mockImplementation(
    () =>
      new Promise((_, reject) => {
        refuse = () =>
          reject(new HttpsError({message: 'Bad Request', status: '400'}));
      }),
  );
  SequentialQueue.resetQueue();
  await Onyx.clear();
  await Onyx.set(ONYXKEYS.PREFERENCES, {
    first_day_of_week: 'Monday',
    units_to_colors: {yellow: 5, orange: 10},
    drinks_to_units: {},
    session_color_palette: PALETTES.classic,
    custom_session_color_palette: custom,
  });
  render(<ColorPaletteScreen />);
  await settle();
});

it('selects the tapped palette, and the old one again after a refusal', async () => {
  fireEvent.press(screen.getByLabelText(CUSTOM));
  await settle();
  expect(isSelected(CUSTOM)).toBe(true);
  expect(isSelected(CLASSIC)).toBe(false);

  refuse();
  await settle();
  expect(isSelected(CUSTOM)).toBe(false);
  expect(isSelected(CLASSIC)).toBe(true);
});

it('turns the switch back after a refusal', async () => {
  fireEvent(screen.getByLabelText(USE_OWN), 'valueChange', true);
  await settle();
  expect(isUsingOwn()).toBe(true);

  refuse();
  await settle();
  expect(isUsingOwn()).toBe(false);
});
