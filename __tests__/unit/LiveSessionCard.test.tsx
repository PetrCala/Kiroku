/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) and flag names are dictated by their modules */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds the live session, preferences and config the way app open delivers them */

/**
 * The quick-add row of the Home live card, against real Onyx: what a tap logs,
 * and when the row changes its order. With `FIRST_RUN_SETUP` off both have to
 * stay what they were without a pick.
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import LiveSessionCard from '@components/LiveSessionCard';
import useAppFocusEvent from '@hooks/useAppFocusEvent';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  DrinkKey,
  Preferences,
  UsualDrinks,
} from '@src/types/onyx';
import type {SessionEntry} from '@src/types/onyx/SessionEntries';

// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

const mockAddDrinks = jest.fn();
jest.mock('@hooks/useAddDrinks', () => ({
  __esModule: true,
  default: () => mockAddDrinks,
}));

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

jest.mock('@userActions/DrinkingSession', () => ({
  navigateToOngoingSessionScreen: jest.fn(),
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

jest.mock('@hooks/useTheme', () => ({
  __esModule: true,
  default: () => ({text: '#000000'}),
}));

jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));

jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));

jest.mock('@components/ElapsedTime', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('@components/ScrollView', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<{children?: React.ReactNode}>;
  };
  return {
    __esModule: true,
    default: ({children}: {children?: React.ReactNode}) => (
      <View>{children}</View>
    ),
  };
});

jest.mock('@components/Pressable', () => {
  const {TouchableOpacity} = require('react-native') as {
    TouchableOpacity: React.ComponentType<{
      onPress?: () => void;
      testID?: string;
      accessibilityRole?: string;
      children?: React.ReactNode;
    }>;
  };
  return {
    __esModule: true,
    PressableWithFeedback: ({
      onPress,
      testID,
      children,
    }: {
      onPress?: () => void;
      testID?: string;
      children?: React.ReactNode;
    }) => (
      <TouchableOpacity
        accessibilityRole="button"
        onPress={onPress}
        testID={testID}>
        {children}
      </TouchableOpacity>
    ),
  };
});

const START = Date.UTC(2026, 5, 1, 19);
const WEEK = 7 * 24 * 60 * 60_000;
const ADD_PREFIX = 'live-session-card-add-';

const USUAL: UsualDrinks = {
  order: ['wine', 'cocktail'],
  order_at: START,
  servings: [{key: 'wine', volume_ml: 200, abv: 0.12}],
};

function entry(key: DrinkKey, overrides: Partial<SessionEntry> = {}) {
  return {
    ts: START,
    key,
    count: 1,
    source: CONST.SESSION.ENTRY_SOURCE.PHONE,
    author_uid: 'uid-A',
    target_uid: 'uid-A',
    created_at: START,
    ...overrides,
  };
}

const V2_SESSION: DrinkingSession = {
  id: 'v2',
  schema_version: CONST.SESSION.SCHEMA_VERSION,
  start_time: START,
  ongoing: true,
  entries: {},
};
const LEGACY_SESSION: DrinkingSession = {
  id: 'legacy',
  start_time: START,
  ongoing: true,
  drinks: {},
};

async function show(
  session: DrinkingSession,
  flags: {FIRST_RUN_SETUP?: boolean; SESSIONS_V2_SCHEMA?: boolean},
  usualDrinks: UsualDrinks | null = USUAL,
) {
  await act(async () => {
    await Onyx.multiSet({
      [ONYXKEYS.CONFIG]: {
        app_settings: {},
        maintenance: {maintenance_mode: false},
        feature_flags: flags,
      },
      [ONYXKEYS.PREFERENCES]: {usual_drinks: usualDrinks ?? undefined},
      [ONYXKEYS.ONGOING_SESSION_DATA]: session,
    });
  });
  render(<LiveSessionCard />);
  await act(async () => {
    await Promise.resolve();
  });
}

async function mergePreferences(preferences: Partial<Preferences>) {
  await act(async () => {
    await Onyx.merge(ONYXKEYS.PREFERENCES, preferences);
  });
}

/** The drinks of the row, in the order they are drawn. */
function row(): string[] {
  return screen
    .getAllByTestId(new RegExp(`^${ADD_PREFIX}`))
    .map(chip => String(chip.props.testID).replace(ADD_PREFIX, ''));
}

function tap(drinkKey: DrinkKey) {
  fireEvent.press(screen.getByTestId(`${ADD_PREFIX}${drinkKey}`));
}

const ON = {FIRST_RUN_SETUP: true, SESSIONS_V2_SCHEMA: true};

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  jest.clearAllMocks();
  await act(async () => {
    await Onyx.clear();
  });
});

describe('what a quick add logs', () => {
  it('names no serving while the flag is off, whatever is stored', async () => {
    await show(
      {
        ...V2_SESSION,
        entries: {a: entry('beer', {volume_ml: 300, abv: 0.05})},
      },
      {SESSIONS_V2_SCHEMA: true},
    );
    tap('wine');
    tap('beer');

    // Exactly the two arguments: no serving, not even an empty one.
    expect(mockAddDrinks.mock.calls).toEqual([
      ['wine', 1],
      ['beer', 1],
    ]);
  });

  it("stamps the usual serving before the session's first drink of the type", async () => {
    await show(V2_SESSION, ON);
    tap('wine');
    expect(mockAddDrinks).toHaveBeenLastCalledWith('wine', 1, {
      volume_ml: 200,
      abv: 0.12,
    });
  });

  it("names no serving for a drink at its type's default", async () => {
    await show(V2_SESSION, ON);
    tap('beer');
    expect(mockAddDrinks).toHaveBeenLastCalledWith('beer', 1, {});
  });

  it('repeats the serving of an earlier night over the usual one', async () => {
    await act(async () => {
      await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
        'uid-A': {
          earlier: {
            id: 'earlier',
            schema_version: CONST.SESSION.SCHEMA_VERSION,
            start_time: START - WEEK,
            end_time: START - WEEK,
            entries: {
              a: entry('wine', {ts: START - WEEK, volume_ml: 100, abv: 0.12}),
              b: entry('beer', {ts: START - WEEK, volume_ml: 400, abv: 0.05}),
            },
          },
        },
      });
    });
    await show(V2_SESSION, ON);
    tap('wine');
    expect(mockAddDrinks).toHaveBeenLastCalledWith('wine', 1, {
      volume_ml: 100,
      abv: 0.12,
    });
    tap('beer');
    expect(mockAddDrinks).toHaveBeenLastCalledWith('beer', 1, {
      volume_ml: 400,
      abv: 0.05,
    });
  });

  it('repeats the latest serving of the type over the usual one', async () => {
    await show(
      {
        ...V2_SESSION,
        entries: {
          a: entry('wine', {volume_ml: 100, abv: 0.14}),
          b: entry('cocktail'),
        },
      },
      ON,
    );
    tap('wine');
    expect(mockAddDrinks).toHaveBeenLastCalledWith('wine', 1, {
      volume_ml: 100,
      abv: 0.14,
    });
  });

  it('names no serving on a legacy session, which has none', async () => {
    await show(LEGACY_SESSION, ON);
    tap('wine');
    expect(mockAddDrinks.mock.calls).toEqual([['wine', 1]]);
  });

  it('names no serving where the session screen shows none', async () => {
    await show(V2_SESSION, {FIRST_RUN_SETUP: true, SESSIONS_V2_SCHEMA: false});
    tap('wine');
    expect(mockAddDrinks.mock.calls).toEqual([['wine', 1]]);
  });
});

describe('the order of the row', () => {
  it('follows the pick, also when that loads after the card', async () => {
    await show(V2_SESSION, ON, null);
    expect(row().at(0)).toBe('beer');

    await mergePreferences({usual_drinks: USUAL});
    expect(row().slice(0, 2)).toEqual(['wine', 'cocktail']);
  });

  it('takes up a pick changed on another device only when the app comes back', async () => {
    await show(V2_SESSION, ON);
    const before = row();

    await mergePreferences({
      usual_drinks: {
        ...USUAL,
        order: ['small_beer', 'wine'],
        order_at: START + 1,
      },
    });
    expect(row()).toEqual(before);

    act(() => jest.mocked(useAppFocusEvent).mock.calls.at(-1)?.[0]());
    expect(row().slice(0, 2)).toEqual(['small_beer', 'wine']);
  });

  it('holds still when a drink is logged or a serving changes', async () => {
    await show(V2_SESSION, ON);
    const before = row();

    await act(async () => {
      await Onyx.merge(ONYXKEYS.ONGOING_SESSION_DATA, {
        entries: {a: entry('other')},
      });
    });
    await mergePreferences({usual_drinks: {...USUAL, servings: []}});

    expect(row()).toEqual(before);
  });

  it('ignores the pick while the flag is off', async () => {
    await show(V2_SESSION, {SESSIONS_V2_SCHEMA: true});
    const before = row();
    expect(before.at(0)).toBe('beer');

    await mergePreferences({
      usual_drinks: {...USUAL, order: ['small_beer']},
    });
    expect(row()).toEqual(before);
  });
});
