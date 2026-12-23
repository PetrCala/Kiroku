/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) and flag names are dictated by their modules */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds preferences, sessions and the config the way app open delivers them */

/**
 * The stored pick of usual drinks on its way to the screen, against real Onyx:
 * who gets to read it (`useUsualDrinks`), what it does to the user's own order
 * (`useDrinkProfile`), and when the wheel's frozen order moves because of it
 * (`useRankedDrinkKeys`).
 */
import {act, renderHook, waitFor} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import useDrinkProfile from '@hooks/useDrinkProfile';
import useRankedDrinkKeys from '@hooks/useRankedDrinkKeys';
import useUsualDrinks from '@hooks/useUsualDrinks';
import {buildDrinkProfile, rankDrinkKeys} from '@libs/DrinkRanking';
import {GENERAL_DRINK_ORDER, putPickedFirst} from '@libs/UsualDrinks';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  DrinkingSessionList,
  Preferences,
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

jest.mock('@react-navigation/native', () => {
  const {useEffect} = require('react') as {
    useEffect: (effect: () => void, deps: unknown[]) => void;
  };
  return {
    __esModule: true,
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});

jest.mock('@hooks/useAppFocusEvent', () => ({
  __esModule: true,
  default: jest.fn(),
}));

const {KEYS} = CONST.DRINKS;
const START = Date.UTC(2026, 5, 1, 19);
const PICKED_AT = START + 60_000;
const WINE_200 = {key: KEYS.WINE, volume_ml: 200, abv: 0.12};

function usual(overrides: Partial<UsualDrinks> = {}): UsualDrinks {
  return {
    order: [KEYS.WINE, KEYS.COCKTAIL],
    order_at: PICKED_AT,
    servings: [],
    ...overrides,
  };
}

/** A finished evening of shots, before the pick. */
const SESSIONS: DrinkingSessionList = {
  evening: {
    start_time: START,
    timezone: 'UTC' as DrinkingSession['timezone'],
    drinks: {[START]: {strong_shot: 2}},
  },
};

const LIVE: DrinkingSession = {
  id: 'live',
  start_time: START,
  timezone: 'UTC' as DrinkingSession['timezone'],
  ongoing: true,
};

async function setFlag(value: boolean): Promise<void> {
  await act(async () => {
    await Onyx.set(ONYXKEYS.CONFIG, {
      app_settings: {},
      maintenance: {maintenance_mode: false},
      feature_flags: {FIRST_RUN_SETUP: value},
    });
  });
}

async function setPreferences(preferences: unknown): Promise<void> {
  await act(async () => {
    await Onyx.set(ONYXKEYS.PREFERENCES, preferences as Preferences);
  });
}

async function mergePreferences(
  preferences: Partial<Preferences>,
): Promise<void> {
  await act(async () => {
    await Onyx.merge(ONYXKEYS.PREFERENCES, preferences);
  });
}

async function setSessions(sessions: DrinkingSessionList): Promise<void> {
  await act(async () => {
    await Onyx.set(ONYXKEYS.CACHED_DRINKING_SESSIONS, {[UID]: sessions});
  });
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  await act(async () => {
    await Onyx.clear();
  });
});

describe('useUsualDrinks', () => {
  it('leaves a stored pick alone while the flag is off', async () => {
    await setPreferences({usual_drinks: usual()});
    const {result} = renderHook(() => useUsualDrinks());
    expect(result.current).toBeUndefined();

    await setFlag(true);
    await waitFor(() => expect(result.current).toEqual(usual()));

    await setFlag(false);
    await waitFor(() => expect(result.current).toBeUndefined());
  });

  it('hands out a clean pick, whatever is stored', async () => {
    await setFlag(true);
    await setPreferences({
      usual_drinks: {order: ['wine', 'cider', 'wine'], order_at: PICKED_AT},
    });
    const {result} = renderHook(() => useUsualDrinks());
    await waitFor(() =>
      expect(result.current).toEqual(usual({order: [KEYS.WINE]})),
    );
  });

  it('is undefined for somebody who was never asked', async () => {
    await setFlag(true);
    await setPreferences({first_day_of_week: 'Monday'});
    const {result} = renderHook(() => useUsualDrinks());
    expect(result.current).toBeUndefined();
  });

  it('keeps the same object while other preferences change', async () => {
    await setFlag(true);
    await setPreferences({usual_drinks: usual()});
    const {result} = renderHook(() => useUsualDrinks());
    await waitFor(() => expect(result.current).toEqual(usual()));
    const before = result.current;

    await mergePreferences({first_day_of_week: 'Sunday'});
    expect(result.current).toBe(before);
  });
});

describe('useDrinkProfile', () => {
  it('is the same as without the feature while the flag is off', async () => {
    await setSessions(SESSIONS);
    await setPreferences({usual_drinks: usual()});
    const {result} = renderHook(() => useDrinkProfile());
    await waitFor(() => expect(result.current.session_count).toBe(1));

    expect(result.current).toEqual(
      buildDrinkProfile(SESSIONS, {now: result.current.computed_at}),
    );
  });

  it('ranks by the pick with the flag on, and by the general order without one', async () => {
    await setFlag(true);
    const {result} = renderHook(() => useDrinkProfile());
    await waitFor(() =>
      expect(rankDrinkKeys(result.current)).toEqual(GENERAL_DRINK_ORDER),
    );

    await setPreferences({usual_drinks: usual()});
    await waitFor(() =>
      expect(rankDrinkKeys(result.current)).toEqual(
        putPickedFirst(usual().order, GENERAL_DRINK_ORDER),
      ),
    );
  });
});

describe('useRankedDrinkKeys', () => {
  it('ranks again when the order of the pick changes', async () => {
    await setFlag(true);
    await setPreferences({usual_drinks: usual()});
    const {result} = renderHook(() => useRankedDrinkKeys(LIVE));
    await waitFor(() =>
      expect(result.current.slice(0, 2)).toEqual([KEYS.WINE, KEYS.COCKTAIL]),
    );

    await mergePreferences({
      usual_drinks: usual({order: [KEYS.COCKTAIL, KEYS.WINE]}),
    });
    await waitFor(() =>
      expect(result.current.slice(0, 2)).toEqual([KEYS.COCKTAIL, KEYS.WINE]),
    );
  });

  it('ranks again when the same drinks are picked anew', async () => {
    await setFlag(true);
    await setSessions({
      ...SESSIONS,
      second: {
        start_time: START + 1000,
        timezone: 'UTC' as DrinkingSession['timezone'],
        drinks: {[START]: {strong_shot: 2}},
      },
    });
    // Both evenings are newer than the pick, so they outweigh it.
    await setPreferences({usual_drinks: usual({order_at: START - 1000})});
    const {result} = renderHook(() => useRankedDrinkKeys(LIVE));
    await waitFor(() => expect(result.current.at(0)).toBe(KEYS.STRONG_SHOT));

    await mergePreferences({usual_drinks: usual()});
    await waitFor(() => expect(result.current.at(0)).toBe(KEYS.WINE));
  });

  it('holds still when something else changes under it', async () => {
    await setFlag(true);
    await setSessions(SESSIONS);
    await setPreferences({usual_drinks: usual()});
    const {result} = renderHook(() => useRankedDrinkKeys(LIVE));
    await waitFor(() => expect(result.current.at(0)).toBe(KEYS.WINE));
    const before = result.current;

    // Enough new evenings to change the order, had it been ranked again.
    const later: DrinkingSessionList = Object.fromEntries(
      Array.from({length: 6}, (_, index) => [
        `later${index}`,
        {
          start_time: PICKED_AT + (index + 1) * 1000,
          timezone: 'UTC' as DrinkingSession['timezone'],
          drinks: {[PICKED_AT]: {other: 1}},
        },
      ]),
    );
    const profile = buildDrinkProfile(later, {
      personalPrior: {usualDrinks: usual()},
    });
    expect(rankDrinkKeys(profile, LIVE).at(0)).toBe(KEYS.OTHER);
    await setSessions(later);
    await mergePreferences({usual_drinks: usual({servings: [WINE_200]})});
    await mergePreferences({first_day_of_week: 'Sunday'});

    expect(result.current).toBe(before);
  });

  it('ignores the pick while the flag is off', async () => {
    await setPreferences({usual_drinks: usual()});
    const {result} = renderHook(() => useRankedDrinkKeys(LIVE));
    const before = result.current;
    expect(before).toEqual(rankDrinkKeys(buildDrinkProfile(undefined), LIVE));

    await mergePreferences({usual_drinks: usual({order: [KEYS.OTHER]})});
    expect(result.current).toBe(before);
  });
});
