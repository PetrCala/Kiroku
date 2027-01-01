/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) and flag names are dictated by their modules */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds preferences, sessions and the config the way app open delivers them */

/**
 * Home before the first session, against real Onyx: which drinks it offers, and
 * that a tap starts one session with exactly that drink in it, whatever kind of
 * session it is and whatever goes wrong.
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import showAlert from '@components/Alert';
import FirstDrinkList from '@components/FirstDrinkList';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import * as ErrorUtils from '@libs/ErrorUtils';
import Navigation from '@libs/Navigation/Navigation';
import * as App from '@userActions/App';
import * as DS from '@userActions/DrinkingSession';
import CONST from '@src/CONST';
import ERRORS from '@src/ERRORS';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession, DrinkKey, UsualDrinks} from '@src/types/onyx';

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
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => ({timezone: {selected: 'Europe/Prague'}}),
}));
jest.mock('@hooks/useIsLeavingSession', () => ({
  useIsLeavingLiveSession: () => false,
}));
jest.mock('@components/Alert', () => ({__esModule: true, default: jest.fn()}));
jest.mock('@libs/ErrorUtils', () => ({raiseAppError: jest.fn()}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn()},
}));
jest.mock('@userActions/App', () => ({
  setLoadingText: jest.fn(() => Promise.resolve()),
}));
jest.mock('@userActions/SessionLocations', () => ({
  captureForTimestamp: jest.fn(() => Promise.resolve()),
}));
jest.mock('@userActions/DrinkingSession', () => ({
  startLiveDrinkingSession: jest.fn(),
  navigateToOngoingSessionScreen: jest.fn(),
  addSessionEntry: jest.fn(),
  updateDrinks: jest.fn(),
  setIsCreatingNewSession: jest.fn(() => Promise.resolve()),
  getNewSessionToEdit: jest.fn(),
}));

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
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}));
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/Button', () => {
  const {Pressable, Text} = require('react-native') as {
    Pressable: React.ComponentType<Record<string, unknown>>;
    Text: React.ComponentType<Record<string, unknown>>;
  };
  return {
    __esModule: true,
    default: ({
      onPress,
      testID,
      text,
    }: {
      onPress: () => void;
      testID: string;
      text: string;
    }) => (
      <Pressable accessibilityRole="button" onPress={onPress} testID={testID}>
        <Text>{text}</Text>
      </Pressable>
    ),
  };
});
jest.mock('@components/Pressable', () => {
  const {Pressable} = require('react-native') as {
    Pressable: React.ComponentType<Record<string, unknown>>;
  };
  return {
    __esModule: true,
    PressableWithFeedback: ({
      onPress,
      testID,
      accessibilityLabel,
      children,
    }: {
      onPress: () => void;
      testID: string;
      accessibilityLabel: string;
      children: React.ReactNode;
    }) => (
      <Pressable
        role="button"
        onPress={onPress}
        testID={testID}
        accessibilityLabel={accessibilityLabel}>
        {children}
      </Pressable>
    ),
  };
});

const START = Date.UTC(2026, 5, 1, 19);
const V2_SESSION: DrinkingSession = {
  id: 'new',
  schema_version: CONST.SESSION.SCHEMA_VERSION,
  start_time: START,
  ongoing: true,
  entries: {},
};
const LEGACY_SESSION: DrinkingSession = {
  id: 'new',
  start_time: START,
  ongoing: true,
  drinks: {},
};
const USUAL: UsualDrinks = {
  order: ['wine', 'beer'],
  order_at: START,
  servings: [{key: 'wine', volume_ml: 200, abv: 0.12}],
};
const DRINKS_TO_UNITS = {
  beer: 1,
  cocktail: 1.5,
  other: 1,
  strong_shot: 1,
  weak_shot: 0.5,
  wine: 1,
  small_beer: 0.5,
};

const mockedStart = jest.mocked(DS.startLiveDrinkingSession);
const mockedAddEntry = jest.mocked(DS.addSessionEntry);
const mockedUpdateDrinks = jest.mocked(DS.updateDrinks);
const mockedOpen = jest.mocked(DS.navigateToOngoingSessionScreen);
const mockedLoadingText = jest.mocked(App.setLoadingText);

/**
 * Starts `session` the way the real action does: it's in the live cache by the
 * time its id is back.
 */
function startWith(session: DrinkingSession) {
  mockedStart.mockImplementation(async () => {
    DSUtils.setLocalSessionCache(ONYXKEYS.ONGOING_SESSION_DATA, session);
    return 'new';
  });
}

type Account = {
  usualDrinks?: UsualDrinks;
  hasServings?: boolean;
  hasSessionsLoaded?: boolean;
};

async function show({
  usualDrinks,
  hasServings = true,
  hasSessionsLoaded = true,
}: Account = {}) {
  await act(async () => {
    await Onyx.multiSet({
      [ONYXKEYS.CONFIG]: {
        app_settings: {},
        maintenance: {maintenance_mode: false},
        feature_flags: {
          FIRST_RUN_SETUP: true,
          SESSIONS_V2_SCHEMA: hasServings,
        },
      },
      [ONYXKEYS.PREFERENCES]: {
        usual_drinks: usualDrinks,
        drinks_to_units: DRINKS_TO_UNITS,
      },
      ...(hasSessionsLoaded
        ? {[ONYXKEYS.CACHED_DRINKING_SESSIONS]: {[UID]: {}}}
        : {}),
    });
  });
  render(<FirstDrinkList />);
  await act(async () => {
    await Promise.resolve();
  });
}

/** The drinks offered, in the order they are drawn. */
function offered(): string[] {
  return screen
    .getAllByTestId(/^first-drink-(?!something-else|past-night)/)
    .map(({props}) => String(props.testID).replace('first-drink-', ''));
}

const press = (name: string) =>
  fireEvent.press(screen.getByTestId(`first-drink-${name}`));

/** Let the promise chain of a start run out. */
async function settle() {
  await act(async () => {
    await new Promise(resolve => {
      setImmediate(resolve);
    });
  });
}

async function tap(drinkKey: DrinkKey) {
  press(drinkKey);
  await settle();
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  jest.clearAllMocks();
  DSUtils.setLocalSessionCache(ONYXKEYS.ONGOING_SESSION_DATA, undefined);
  startWith(V2_SESSION);
  await act(async () => {
    await Onyx.clear();
  });
});

describe('what it offers', () => {
  it('lists the picked drinks in the order picked, with their servings', async () => {
    await show({usualDrinks: USUAL});

    expect(offered()).toEqual(['wine', 'beer']);
    expect(screen.getByTestId('first-drink-wine')).toHaveTextContent(
      /"ml":200,"abv":12/,
    );
    expect(screen.getByTestId('first-drink-beer')).toHaveTextContent(
      /"ml":500,"abv":5/,
    );
  });

  it('stops at four', async () => {
    await show({
      usualDrinks: {
        order: ['other', 'cocktail', 'wine', 'beer', 'weak_shot'],
        order_at: START,
        servings: [],
      },
    });
    expect(offered()).toEqual(['other', 'cocktail', 'wine', 'beer']);
  });

  it.each([
    ['nobody was asked', undefined],
    ['the step was skipped', {order: [], order_at: START, servings: []}],
  ])('guesses at three when %s', async (_case, usualDrinks) => {
    await show({usualDrinks});
    expect(offered()).toEqual(['beer', 'strong_shot', 'wine']);
  });

  it('names no serving where sessions have none', async () => {
    await show({usualDrinks: USUAL, hasServings: false});
    expect(offered()).toEqual(['wine', 'beer']);
    expect(screen.queryByText(/usualDrinks\.serving/)).toBeNull();
  });
});

describe('a tap on a drink', () => {
  it('starts a session, adds that drink as offered, then opens it', async () => {
    const calls: string[] = [];
    mockedStart.mockImplementation(async () => {
      calls.push('start');
      DSUtils.setLocalSessionCache(ONYXKEYS.ONGOING_SESSION_DATA, V2_SESSION);
      return 'new';
    });
    mockedAddEntry.mockImplementation(() => {
      calls.push('add');
      return {entryId: 'entry', ts: START};
    });
    mockedOpen.mockImplementation(() => {
      calls.push('open');
    });
    await show({usualDrinks: USUAL});

    await tap('wine');

    expect(calls).toEqual(['start', 'add', 'open']);
    expect(mockedStart.mock.lastCall?.[2]).toBe('first_drinks');
    expect(mockedAddEntry).toHaveBeenCalledWith('new', {
      drinkKey: 'wine',
      amount: 1,
      drinksToUnits: DRINKS_TO_UNITS,
      volume_ml: 200,
      abv: 0.12,
    });
    expect(mockedUpdateDrinks).not.toHaveBeenCalled();
    // The session screen takes the loading text away when it is up.
    expect(mockedLoadingText).not.toHaveBeenCalledWith(null);
  });

  it('names no serving for a drink at its type’s default', async () => {
    await show({usualDrinks: USUAL});

    await tap('beer');

    expect(mockedAddEntry).toHaveBeenCalledWith('new', {
      drinkKey: 'beer',
      amount: 1,
      drinksToUnits: DRINKS_TO_UNITS,
    });
  });

  it('writes no serving into a session of the old kind', async () => {
    startWith(LEGACY_SESSION);
    await show({usualDrinks: USUAL, hasServings: false});

    await tap('wine');

    expect(mockedAddEntry).not.toHaveBeenCalled();
    expect(mockedUpdateDrinks).toHaveBeenCalledTimes(1);
    expect(mockedUpdateDrinks).toHaveBeenCalledWith(
      'new',
      'wine',
      1,
      CONST.DRINKS.ACTIONS.ADD,
      DRINKS_TO_UNITS,
    );
    expect(mockedOpen).toHaveBeenCalledTimes(1);
  });

  it('logs one drink for a double tap, also across two rows', async () => {
    await show({usualDrinks: USUAL});

    press('wine');
    press('wine');
    press('beer');
    press('past-night');
    await settle();

    expect(mockedStart).toHaveBeenCalledTimes(1);
    expect(mockedAddEntry).toHaveBeenCalledTimes(1);
    expect(DS.getNewSessionToEdit).not.toHaveBeenCalled();
  });

  it('says so when the start fails, and can be tapped again', async () => {
    const error = new Error('no');
    mockedStart.mockRejectedValueOnce(error);
    await show({usualDrinks: USUAL});

    await tap('wine');

    expect(ErrorUtils.raiseAppError).toHaveBeenCalledWith(
      ERRORS.SESSION.START_FAILED,
      error,
    );
    expect(mockedAddEntry).not.toHaveBeenCalled();
    expect(mockedOpen).not.toHaveBeenCalled();
    // Nothing else would take the loading screen off Home.
    expect(mockedLoadingText).toHaveBeenLastCalledWith(null);

    await tap('wine');
    expect(mockedAddEntry).toHaveBeenCalledTimes(1);
    expect(mockedOpen).toHaveBeenCalledTimes(1);
  });

  it('starts nothing before the sessions have loaded', async () => {
    await show({usualDrinks: USUAL, hasSessionsLoaded: false});

    await tap('wine');

    expect(showAlert).toHaveBeenCalledWith(
      'startSession.unavailableTitle',
      'startSession.unavailableMessage',
    );
    expect(mockedStart).not.toHaveBeenCalled();
    expect(mockedAddEntry).not.toHaveBeenCalled();
  });
});

describe('the other two ways to begin', () => {
  it('starts a session with nothing in it', async () => {
    await show({usualDrinks: USUAL});

    press('something-else');
    await settle();

    expect(mockedStart).toHaveBeenCalledTimes(1);
    expect(mockedStart.mock.lastCall?.[2]).toBe('first_drinks');
    expect(mockedAddEntry).not.toHaveBeenCalled();
    expect(mockedUpdateDrinks).not.toHaveBeenCalled();
    expect(mockedOpen).toHaveBeenCalledTimes(1);
  });

  it('opens a past night on its date', async () => {
    jest
      .mocked(DS.getNewSessionToEdit)
      .mockResolvedValue({...LEGACY_SESSION, id: 'past', ongoing: false});
    await show({usualDrinks: USUAL});

    press('past-night');
    await settle();

    expect(mockedStart).not.toHaveBeenCalled();
    expect(jest.mocked(DS.getNewSessionToEdit).mock.lastCall?.[3]).toBe(
      'first_drinks',
    );
    expect(Navigation.navigate).toHaveBeenCalledTimes(1);
    expect(Navigation.navigate).toHaveBeenCalledWith(
      expect.stringContaining('past'),
    );
  });
});
