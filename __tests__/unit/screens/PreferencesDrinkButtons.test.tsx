/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * "Drink buttons: Rows or Tiles" in Preferences (docs/one-tap-logging.md): there
 * only while one-tap logging is on, rows until somebody picks tiles, and kept on
 * the device.
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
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
jest.mock('@components/Switch', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Pressable', () => {
  const {TouchableOpacity} = require('react-native') as {
    TouchableOpacity: React.ComponentType<Record<string, unknown>>;
  };
  return {__esModule: true, PressableWithFeedback: TouchableOpacity};
});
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

type ScreenProps = React.ComponentProps<typeof PreferencesScreen>;

async function renderScreen() {
  // The screen reads nothing from its route but what a link may add.
  const route = {params: undefined} as unknown as ScreenProps['route'];
  const navigation = {} as ScreenProps['navigation'];
  render(<PreferencesScreen route={route} navigation={navigation} />);
  await settleTurns(3);
}

const isChosen = (layout: string) =>
  !!screen.queryByRole('radio', {
    name: `preferencesScreen.drinkButtons.${layout}`,
    checked: true,
  });

beforeAll(() => Onyx.init({keys: ONYXKEYS}));

beforeEach(async () => {
  mockFlags = {ONE_TAP_LOGGING: true};
  await act(async () => {
    await Onyx.clear();
  });
});

describe('the drink buttons row in Preferences', () => {
  it('is not there while the flag is off', async () => {
    mockFlags = {};
    await renderScreen();

    expect(screen.queryByTestId('drink-buttons-row')).toBeNull();
  });

  it('starts on rows and keeps what is picked', async () => {
    await renderScreen();
    expect(isChosen('rows')).toBe(true);
    expect(isChosen('tiles')).toBe(false);

    fireEvent.press(screen.getByTestId('drink-buttons-tiles'));
    await settleTurns(3);
    expect(isChosen('tiles')).toBe(true);

    screen.unmount();
    await renderScreen();
    expect(isChosen('tiles')).toBe(true);
    expect(isChosen('rows')).toBe(false);
  });
});
