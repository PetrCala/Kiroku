/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) and flag names are dictated by their modules */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds preferences, sessions and the config the way app open delivers them */

/**
 * Settings > Preferences > Your usual drinks, against real Onyx: what the
 * screen starts from, what Save stores, and when leaving asks first.
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import showAlert from '@components/Alert';
import Navigation from '@libs/Navigation/Navigation';
import type {UsualDrinksPick} from '@libs/UsualDrinks';
import UsualDrinksScreen from '@screens/Settings/Preferences/UsualDrinksScreen';
import * as Preferences from '@userActions/Preferences';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  DrinkingSessionList,
  DrinkKey,
  UsualDrinks,
} from '@src/types/onyx';

// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

const UID = 'uid-A';
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'uid-A'}}}),
}));

let mockIsOffline = false;
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: mockIsOffline}),
}));
jest.mock('@libs/DeviceLocale', () => ({getDeviceCountryCode: () => 'CZ'}));
jest.mock('@userActions/Preferences', () => ({saveUsualDrinks: jest.fn()}));
jest.mock('@components/Alert', () => ({__esModule: true, default: jest.fn()}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn(), dismissModal: jest.fn()},
}));

// Says whether leaving would ask, by the rule the screen gives the guard.
const mockGuard: {current: () => boolean} = {current: () => false};
jest.mock('@hooks/useDiscardChangesGuard', () => ({
  __esModule: true,
  default: (hasUnsavedChanges: () => boolean) => {
    mockGuard.current = hasUnsavedChanges;
    return null;
  },
}));

jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
jest.mock('@components/ScreenWrapper', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/BottomActionBar', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/HeaderWithBackButton', () => ({
  __esModule: true,
  default: () => null,
}));

type MarkerProps = {testID: string};
function mockMarker(testID: string) {
  const {View} = require('react-native') as {
    View: React.ComponentType<MarkerProps>;
  };
  return {__esModule: true, default: () => <View testID={testID} />};
}
jest.mock('@components/FullscreenLoadingIndicator', () =>
  mockMarker('loading'),
);
jest.mock('@screens/ErrorScreen/NotFoundScreen', () => mockMarker('not-found'));

jest.mock('@components/Button', () => {
  const {Pressable} = require('react-native') as {
    Pressable: React.ComponentType<Record<string, unknown>>;
  };
  return {
    __esModule: true,
    default: ({onPress, testID}: {onPress: () => void; testID: string}) => (
      <Pressable accessibilityRole="button" onPress={onPress} testID={testID} />
    ),
  };
});

// The rows have their own test; this only needs what they are given and answer.
const mockPicker: {
  current: {
    pick: UsualDrinksPick;
    onChange: (pick: UsualDrinksPick) => void;
  } | null;
} = {current: null};
jest.mock('@components/UsualDrinksPicker', () => ({
  __esModule: true,
  default: (props: NonNullable<typeof mockPicker.current>) => {
    mockPicker.current = props;
    return null;
  },
}));

const mockedSave = jest.mocked(Preferences.saveUsualDrinks);

const START = Date.UTC(2026, 5, 1, 19);
const SAVED: UsualDrinks = {
  order: ['wine', 'beer'],
  order_at: START,
  servings: [{key: 'wine', volume_ml: 200, abv: 0.12}],
};

/** Finished sessions, each with one drink of each of `drinkKeys` in it. */
function sessionsWith(...logged: DrinkKey[][]): DrinkingSessionList {
  return Object.fromEntries(
    logged.map((drinkKeys, index): [string, DrinkingSession] => {
      const id = `s${index}`;
      return [
        id,
        {
          id,
          start_time: START + index,
          end_time: START + index + 1,
          drinks: {
            [START + index]: Object.fromEntries(drinkKeys.map(key => [key, 1])),
          },
        },
      ];
    }),
  );
}

type Account = {
  usualDrinks?: UsualDrinks;
  sessions?: DrinkingSessionList | null;
  isEnabled?: boolean;
  hasServings?: boolean;
};

async function show({
  usualDrinks,
  sessions = {},
  isEnabled = true,
  hasServings = true,
}: Account = {}) {
  await act(async () => {
    await Onyx.multiSet({
      [ONYXKEYS.CONFIG]: {
        app_settings: {},
        maintenance: {maintenance_mode: false},
        feature_flags: {
          FIRST_RUN_SETUP: isEnabled,
          SESSIONS_V2_SCHEMA: hasServings,
        },
      },
      [ONYXKEYS.PREFERENCES]: {theme: 'dark', usual_drinks: usualDrinks},
      ...(sessions
        ? {[ONYXKEYS.CACHED_DRINKING_SESSIONS]: {[UID]: sessions}}
        : {}),
    });
  });
  render(<UsualDrinksScreen />);
  await settle();
}

async function settle() {
  await act(async () => {
    await new Promise(resolve => {
      setImmediate(resolve);
    });
  });
}

function currentPick(): UsualDrinksPick {
  if (!mockPicker.current) {
    throw new Error('The picker is not on screen');
  }
  return mockPicker.current.pick;
}

function answer(change: Partial<UsualDrinksPick>) {
  act(() => {
    mockPicker.current?.onChange({...currentPick(), ...change});
  });
}

async function save() {
  fireEvent.press(screen.getByTestId('usual-drinks-save'));
  await settle();
}

const asksBeforeLeaving = () => mockGuard.current();

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  jest.clearAllMocks();
  mockIsOffline = false;
  mockPicker.current = null;
  mockedSave.mockResolvedValue(undefined);
  await act(async () => {
    await Onyx.clear();
  });
});

describe('what it starts from', () => {
  it('is the saved pick', async () => {
    await show({
      usualDrinks: SAVED,
      sessions: sessionsWith(['cocktail'], ['cocktail'], ['cocktail']),
    });
    expect(currentPick().order).toEqual(['wine', 'beer']);
    expect(currentPick().servings.wine).toEqual({ml: 200, abv: 0.12});
  });

  it('is what somebody who never picked logs', async () => {
    await show({
      sessions: sessionsWith(['cocktail'], ['cocktail'], ['cocktail']),
    });
    expect(currentPick().order).toEqual(['cocktail']);
  });

  it('waits for the sessions, unless there is no connection', async () => {
    await show({sessions: null});
    expect(screen.getByTestId('loading')).toBeTruthy();
    expect(mockPicker.current).toBeNull();

    screen.unmount();
    mockIsOffline = true;
    await show({sessions: null});
    expect(screen.queryByTestId('loading')).toBeNull();
    expect(currentPick().order).toEqual([]);
  });

  it('stays open, with its changes, when the connection comes back first', async () => {
    mockIsOffline = true;
    await show({sessions: null});
    answer({order: ['wine']});

    mockIsOffline = false;
    screen.rerender(<UsualDrinksScreen />);
    await settle();

    expect(screen.queryByTestId('loading')).toBeNull();
    expect(currentPick().order).toEqual(['wine']);
    expect(asksBeforeLeaving()).toBe(true);
  });

  it('is nothing at all while the flag is off', async () => {
    await show({usualDrinks: SAVED, isEnabled: false});
    expect(screen.getByTestId('not-found')).toBeTruthy();
    expect(mockPicker.current).toBeNull();
  });
});

describe('Save', () => {
  it('stores a changed order as a new answer, then goes back', async () => {
    await show({usualDrinks: SAVED});
    answer({order: ['beer', 'wine']});

    await save();

    const saved = mockedSave.mock.calls.at(0)?.[0];
    expect(saved).toEqual({
      order: ['beer', 'wine'],
      order_at: expect.any(Number) as number,
      servings: [{key: 'wine', volume_ml: 200, abv: 0.12}],
    });
    expect(saved?.order_at).toBeGreaterThan(START);
    expect(Navigation.goBack).toHaveBeenCalledTimes(1);
  });

  it('leaves the answer’s date alone when only a serving changed', async () => {
    await show({usualDrinks: SAVED});
    answer({
      servings: {...currentPick().servings, wine: {ml: 100, abv: 0.12}},
    });

    await save();

    expect(mockedSave).toHaveBeenCalledWith({
      order: SAVED.order,
      order_at: START,
      servings: [{key: 'wine', volume_ml: 100, abv: 0.12}],
    });
  });

  it('keeps the stored servings while the picker shows none', async () => {
    await show({usualDrinks: SAVED, hasServings: false});
    // Small beer comes with a Czech pour that nobody could have seen.
    answer({order: ['small_beer']});

    await save();

    expect(mockedSave).toHaveBeenCalledWith({
      order: ['small_beer'],
      order_at: expect.any(Number) as number,
      servings: SAVED.servings,
    });
  });

  it('keeps what another device saved meanwhile, untouched here', async () => {
    await show({usualDrinks: {order: ['beer'], order_at: START, servings: []}});
    await act(async () => {
      await Onyx.merge(ONYXKEYS.PREFERENCES, {
        usual_drinks: {...SAVED, order_at: START + 1},
      });
    });
    expect(currentPick().order).toEqual(['beer']);

    await save();

    expect(mockedSave).toHaveBeenCalledWith({...SAVED, order_at: START + 1});
  });

  it('saves and leaves once for a double tap', async () => {
    await show({usualDrinks: SAVED});

    fireEvent.press(screen.getByTestId('usual-drinks-save'));
    await save();
    await save();

    expect(mockedSave).toHaveBeenCalledTimes(1);
    expect(Navigation.goBack).toHaveBeenCalledTimes(1);
  });

  it('stays and says so when it fails, and the change is still unsaved', async () => {
    mockedSave.mockRejectedValueOnce(new Error('disk'));
    await show({usualDrinks: SAVED});
    answer({order: ['beer']});

    await save();

    expect(Navigation.goBack).not.toHaveBeenCalled();
    expect(showAlert).toHaveBeenCalledWith(
      'preferencesScreen.error.save',
      'disk',
    );
    expect(asksBeforeLeaving()).toBe(true);

    await save();
    expect(Navigation.goBack).toHaveBeenCalledTimes(1);
  });
});

describe('leaving without saving', () => {
  it('asks only when something would be lost', async () => {
    await show({usualDrinks: SAVED});
    expect(asksBeforeLeaving()).toBe(false);

    answer({order: ['wine']});
    expect(asksBeforeLeaving()).toBe(true);

    // Back to what is saved.
    answer({order: ['wine', 'beer']});
    expect(asksBeforeLeaving()).toBe(false);
  });

  it('asks about a serving too, but not one of a drink that isn’t picked', async () => {
    await show({usualDrinks: SAVED});
    const {servings} = currentPick();

    answer({servings: {...servings, cocktail: {ml: 100, abv: 0.1}}});
    expect(asksBeforeLeaving()).toBe(false);

    answer({servings: {...servings, beer: {ml: 300, abv: 0.05}}});
    expect(asksBeforeLeaving()).toBe(true);
  });

  it('doesn’t ask on the way out after Save', async () => {
    await show({usualDrinks: SAVED});
    answer({order: ['beer']});

    await save();

    expect(asksBeforeLeaving()).toBe(false);
  });

  it('isn’t disturbed by the same pick changing on another device', async () => {
    await show({usualDrinks: SAVED});
    await act(async () => {
      await Onyx.merge(ONYXKEYS.PREFERENCES, {
        usual_drinks: {order: ['beer'], order_at: START + 1, servings: []},
      });
    });

    expect(currentPick().order).toEqual(['wine', 'beer']);
    expect(asksBeforeLeaving()).toBe(false);
  });
});
