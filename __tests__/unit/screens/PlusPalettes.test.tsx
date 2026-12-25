/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) and RTDB-shaped fields are dictated elsewhere */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly, the way app open and the lab deliver it */

/**
 * The palettes that come with Kiroku Plus (docs/premium.md, 3.2): trying one on,
 * keeping it, and what stays when Plus is gone. Real Onyx and the real plan.
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import * as FeatureFlags from '@libs/FeatureFlags';
import {PALETTES, PLUS_PALETTES} from '@libs/SessionColorPalettes';
import ColorPaletteScreen from '@screens/Settings/Preferences/ColorPaletteScreen';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {PlusLab, Preferences} from '@src/types/onyx';

jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

const mockUpdate = jest.fn();
// Shown at once, like the real one, but nothing is sent.
jest.mock('@userActions/Preferences', () => ({
  updatePreferences: (change: Partial<Preferences>) => {
    mockUpdate(change);
    Onyx.merge(ONYXKEYS.PREFERENCES, change);
  },
}));
const mockNavigate = jest.fn();
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {
    goBack: jest.fn(),
    navigate: (route: string) => mockNavigate(route) as unknown,
  },
}));

const mockNetwork = {isOffline: false};
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => mockNetwork,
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
jest.mock('@hooks/useSafeAreaInsets', () => ({
  __esModule: true,
  default: () => ({top: 0, bottom: 0, left: 0, right: 0}),
}));

function mockNothing() {
  return {__esModule: true, default: () => null};
}
function mockChildren() {
  return {
    __esModule: true,
    default: ({children}: {children?: React.ReactNode}) => children ?? null,
  };
}
const mockPreview = jest.fn();
jest.mock('@screens/Settings/Preferences/PaletteWeekPreview', () => ({
  __esModule: true,
  default: ({palette}: {palette: unknown}) => {
    mockPreview(palette);
    return null;
  },
}));
jest.mock('@components/ScreenWrapper', () => mockChildren());
jest.mock('@components/ScrollView', () => mockChildren());
jest.mock('@components/Section', () => mockNothing());
jest.mock('@components/HeaderWithBackButton', () => mockNothing());
jest.mock('@components/Icon', () => mockNothing());
jest.mock('@components/Icon/KirokuIcons', () => ({}));
jest.mock('@components/Plus/PlusCoin', () => mockNothing());
jest.mock('@components/PlusBadge', () => mockNothing());
jest.mock('@components/Switch', () => mockNothing());
jest.mock('@components/Text', () => mockNothing());
jest.mock('@components/Pressable', () => ({
  PressableWithFeedback: jest.requireActual<{Pressable: unknown}>(
    'react-native',
  ).Pressable,
}));
jest.mock('@components/Button', () => {
  const {Pressable} = jest.requireActual<{
    Pressable: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({text, onPress}: {text: string; onPress: () => void}) => (
      <Pressable accessibilityLabel={text} onPress={onPress} />
    ),
  };
});

const KEEP = 'plus.palettes.keepIt';
const OLD_CUSTOM = 'colorPaletteScreen.custom.label';
const own = {
  green: '#111111',
  yellow: '#222222',
  orange: '#333333',
  red: '#444444',
  black: '#555555',
};

async function setLab(lab: PlusLab) {
  await act(async () => {
    await Onyx.set(ONYXKEYS.PLUS_LAB, lab);
  });
}

async function open(
  lab: PlusLab,
  preferences: Partial<Preferences> = {},
  isLoaded = true,
) {
  await act(async () => {
    await Onyx.multiSet({
      [ONYXKEYS.PLUS_LAB]: lab,
      [ONYXKEYS.USER_DATA_HYDRATED]: isLoaded,
      [ONYXKEYS.PREFERENCES]: {
        first_day_of_week: 'Monday',
        units_to_colors: {yellow: 5, orange: 10},
        drinks_to_units: {},
        ...preferences,
      },
    });
  });
  render(<ColorPaletteScreen />);
  await act(async () => {
    await Promise.resolve();
  });
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  mockUpdate.mockReset();
  mockNavigate.mockReset();
  mockPreview.mockReset();
  mockNetwork.isOffline = false;
  await act(async () => {
    await Onyx.clear();
    FeatureFlags.setAccountID('account-a');
  });
});

it('shows none of them with the plan off, and the custom row where it was', async () => {
  await open({plan: 'off'});
  expect(screen.queryByTestId('plus-palettes')).toBeNull();
  expect(screen.getByLabelText(OLD_CUSTOM)).toBeTruthy();
});

describe('without Plus', () => {
  it('tries one on without saving it, and offers to keep it', async () => {
    await open({plan: 'on', identity: 'free'});
    expect(screen.queryByTestId('keep-palette')).toBeNull();

    fireEvent.press(screen.getByTestId('plus-palette-merlot'));
    expect(mockPreview).toHaveBeenLastCalledWith(PLUS_PALETTES.merlot);
    expect(screen.getByTestId('plus-palette-merlot')).toBeChecked();
    expect(screen.getByTestId('keep-palette')).toBeTruthy();
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('goes to the plan to keep it, and saves it once they have Plus', async () => {
    await open({plan: 'on', identity: 'free'});
    fireEvent.press(screen.getByTestId('plus-palette-merlot'));
    fireEvent.press(screen.getByLabelText(KEEP));
    expect(mockNavigate).toHaveBeenCalledWith(
      ROUTES.SETTINGS_PLUS.getRoute('palettes'),
    );
    expect(mockUpdate).not.toHaveBeenCalled();

    await setLab({plan: 'on', identity: 'plus'});
    expect(mockUpdate).toHaveBeenCalledTimes(1);
    expect(mockUpdate).toHaveBeenCalledWith({
      session_color_palette: PLUS_PALETTES.merlot,
    });
    expect(screen.queryByTestId('keep-palette')).toBeNull();
  });

  it('saves nothing by itself when they never asked to keep it', async () => {
    await open({plan: 'on', identity: 'free'});
    fireEvent.press(screen.getByTestId('plus-palette-merlot'));
    await setLab({plan: 'on', identity: 'plus'});
    expect(mockUpdate).not.toHaveBeenCalled();

    // The bar is still up, and now it simply keeps it.
    fireEvent.press(screen.getByLabelText(KEEP));
    await setLab({plan: 'on', identity: 'plus'});
    expect(mockUpdate).toHaveBeenCalledWith({
      session_color_palette: PLUS_PALETTES.merlot,
    });
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('forgets the one tried on when a free one is chosen', async () => {
    await open({plan: 'on', identity: 'free'});
    fireEvent.press(screen.getByTestId('plus-palette-merlot'));
    fireEvent.press(
      screen.getByLabelText('colorPaletteScreen.palettes.classic'),
    );
    expect(screen.queryByTestId('keep-palette')).toBeNull();
    expect(mockPreview).toHaveBeenLastCalledWith(PALETTES.classic);
  });

  it('leaves on the one they put on with Plus', async () => {
    await open(
      {plan: 'on', identity: 'expired'},
      {session_color_palette: PLUS_PALETTES.spritz},
    );
    expect(screen.getByTestId('plus-palette-spritz')).toBeChecked();
    expect(mockPreview).toHaveBeenLastCalledWith(PLUS_PALETTES.spritz);
    expect(screen.queryByTestId('keep-palette')).toBeNull();
  });

  it('can choose the palette they mixed, but not change it', async () => {
    await open(
      {plan: 'on', identity: 'free'},
      {custom_session_color_palette: own},
    );
    fireEvent.press(screen.getByTestId('plus-palette-own'));
    expect(mockUpdate).toHaveBeenCalledWith({session_color_palette: own});

    fireEvent.press(screen.getByLabelText('colorPaletteScreen.custom.edit'));
    expect(mockNavigate).toHaveBeenCalledWith(
      ROUTES.SETTINGS_PLUS.getRoute('custom_palette'),
    );
  });
});

describe('with Plus', () => {
  it('saves one with a tap', async () => {
    await open({plan: 'on', identity: 'plus'});
    fireEvent.press(screen.getByTestId('plus-palette-aviation'));
    expect(mockUpdate).toHaveBeenCalledWith({
      session_color_palette: PLUS_PALETTES.aviation,
    });
    expect(screen.queryByTestId('keep-palette')).toBeNull();
  });

  it('opens the editor', async () => {
    await open({plan: 'on', identity: 'plus'});
    fireEvent.press(screen.getByTestId('plus-palette-mix'));
    expect(mockNavigate).toHaveBeenCalledWith(
      ROUTES.SETTINGS_COLOR_PALETTE_CUSTOM,
    );
  });
});

describe('without a connection', () => {
  beforeEach(() => {
    mockNetwork.isOffline = true;
  });

  it('opens the plan instead of an editor that would wait for ever', async () => {
    await open({plan: 'on'}, {}, false);
    fireEvent.press(screen.getByTestId('plus-palette-mix'));
    expect(mockNavigate).toHaveBeenCalledWith(
      ROUTES.SETTINGS_PLUS.getRoute('custom_palette'),
    );
  });

  it('opens the editor for whoever is known to have Plus', async () => {
    await act(async () => {
      await Onyx.merge(ONYXKEYS.USER_PRIVATE_DATA, {
        plus: {status: 'active', never_ends: true},
      });
    });
    await open({plan: 'on'}, {}, false);
    fireEvent.press(screen.getByTestId('plus-palette-mix'));
    expect(mockNavigate).toHaveBeenCalledWith(
      ROUTES.SETTINGS_COLOR_PALETTE_CUSTOM,
    );
  });
});

it('saves one with a tap for everybody while they are free', async () => {
  await open({
    plan: 'on',
    identity: 'free',
    treatments: {EXTRA_PALETTES: 'free'},
  });
  fireEvent.press(screen.getByTestId('plus-palette-aviation'));
  expect(mockUpdate).toHaveBeenCalledTimes(1);
  expect(screen.queryByTestId('keep-palette')).toBeNull();
});

it('selects no other row for a Plus palette while the plan is off', async () => {
  await open(
    {plan: 'off'},
    {
      session_color_palette: PLUS_PALETTES.spritz,
      custom_session_color_palette: own,
    },
  );
  const selected = screen
    .getAllByLabelText(/colorPaletteScreen\.(palettes|custom)/)
    .filter(
      ({props}: {props: {accessibilityState?: {selected?: boolean}}}) =>
        props.accessibilityState?.selected,
    );
  expect(selected).toEqual([]);
  expect(screen.getByLabelText(OLD_CUSTOM)).toBeTruthy();
  expect(mockPreview).toHaveBeenLastCalledWith(PLUS_PALETTES.spritz);
});
