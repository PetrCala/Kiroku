/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * "Replay sessions when I open them" in Preferences (docs/session-replay.md,
 * 3): there only while the replay's flag is on, on until somebody turns it
 * off, and kept on the device.
 */
import React from 'react';
import {act, render, screen} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import PreferencesScreen from '@screens/Settings/Preferences/PreferencesScreen';
import ONYXKEYS from '@src/ONYXKEYS';
import settleTurns from '../../utils/settleTurns';

let mockFlags: Record<string, boolean> = {};
jest.mock('@hooks/useFeatureFlag', () => ({
  __esModule: true,
  default: (flag: string) => !!mockFlags[flag],
}));
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => ({theme: 'light'}),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (key: string) => key,
    preferredLocale: 'en',
  }),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
jest.mock('@hooks/useWaitForNavigation', () => ({
  __esModule: true,
  default: () => (navigate: () => void) => navigate,
}));
jest.mock('@hooks/useSingleExecution', () => ({
  __esModule: true,
  default: () => ({singleExecution: (action: () => void) => action}),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn(), goBack: jest.fn()},
}));

type PassThroughProps = {children?: React.ReactNode};

jest.mock('@components/ScreenWrapper', () => ({
  __esModule: true,
  default: ({children}: PassThroughProps) => children,
}));
jest.mock('@components/HeaderWithBackButton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/ScrollView', () => ({
  __esModule: true,
  default: ({children}: PassThroughProps) => children,
}));
jest.mock('@components/MenuItemGroup', () => ({
  __esModule: true,
  default: ({children}: PassThroughProps) => children,
}));
jest.mock('@components/Section', () => ({
  __esModule: true,
  default: ({children}: PassThroughProps) => children,
}));
jest.mock('@components/MenuItem', () => ({
  __esModule: true,
  default: () => null,
}));

// The other row of the screen that's behind a flag. Its buttons reach native
// haptics.
jest.mock('@screens/Settings/Preferences/DrinkButtonsRow', () => ({
  __esModule: true,
  default: () => null,
}));

type SwitchProps = {
  isOn: boolean;
  onToggle: (isOn: boolean) => void;
  accessibilityLabel: string;
};

const mockSwitch = jest.fn((props: SwitchProps) => (props.isOn ? null : null));
jest.mock('@components/Switch', () => ({
  __esModule: true,
  default: (props: SwitchProps) => mockSwitch(props),
}));

const LABEL = 'preferencesScreen.sessionReplay.label';
const DESCRIPTION = 'preferencesScreen.sessionReplay.description';

function readChoice(): Promise<boolean | undefined> {
  return new Promise(resolve => {
    const connection = Onyx.connectWithoutView({
      key: ONYXKEYS.SESSION_REPLAY_AUTOPLAY,
      callback: value => {
        Onyx.disconnect(connection);
        resolve(value);
      },
    });
  });
}

type ScreenProps = React.ComponentProps<typeof PreferencesScreen>;

async function renderScreen() {
  // The screen reads nothing from its route but what a link may add.
  const route = {params: undefined} as unknown as ScreenProps['route'];
  const navigation = {} as ScreenProps['navigation'];
  render(<PreferencesScreen route={route} navigation={navigation} />);
  await settleTurns(3);
}

const theSwitch = () => mockSwitch.mock.calls.at(-1)?.[0];

async function toggle(isOn: boolean) {
  act(() => theSwitch()?.onToggle(isOn));
  await settleTurns(3);
}

beforeAll(() => Onyx.init({keys: ONYXKEYS}));

beforeEach(async () => {
  mockFlags = {SESSION_REPLAY: true};
  mockSwitch.mockClear();
  await act(async () => {
    await Onyx.clear();
  });
});

describe('the session replay switch in Preferences', () => {
  it('is not there while the flag is off', async () => {
    mockFlags = {};

    await renderScreen();

    expect(screen.queryByTestId('session-replay-row')).toBeNull();
    expect(screen.queryByText(LABEL)).toBeNull();
    expect(mockSwitch).not.toHaveBeenCalled();
  });

  it('is on until somebody turns it off, and says what it does', async () => {
    await renderScreen();

    expect(screen.getByText(LABEL)).toBeTruthy();
    expect(screen.getByText(DESCRIPTION)).toBeTruthy();
    expect(theSwitch()?.isOn).toBe(true);
    expect(theSwitch()?.accessibilityLabel).toBe(LABEL);
    // Nothing is written by looking at it.
    expect(await readChoice()).toBeUndefined();
  });

  it('keeps the choice on the device, both ways', async () => {
    await renderScreen();

    await toggle(false);
    expect(theSwitch()?.isOn).toBe(false);
    expect(await readChoice()).toBe(false);

    await toggle(true);
    expect(theSwitch()?.isOn).toBe(true);
    expect(await readChoice()).toBe(true);
  });

  it('opens with the choice somebody made before', async () => {
    await renderScreen();
    await toggle(false);
    screen.unmount();
    mockSwitch.mockClear();

    await renderScreen();

    expect(theSwitch()?.isOn).toBe(false);
  });
});
