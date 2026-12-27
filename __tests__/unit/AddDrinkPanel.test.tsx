/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The session screen's add panel: a wheel that picks the drink, a stepper each
 * for its size and strength, a number pad for a value between two steps, and
 * one button that logs it.
 *
 * What this pins down is what the button logs, since it asks nothing: the
 * drink in the middle of the wheel, at the serving on screen, once per tap.
 * The wheel itself is a gesture on animated views and is stood in for by plain
 * buttons.
 */
import React from 'react';
import Onyx from 'react-native-onyx';
import {act, render, screen, fireEvent} from '@testing-library/react-native';
import AddDrinkPanel from '@components/DrinkingSessionWindow/AddDrinkPanel';
import {getServingPadLayout} from '@components/DrinkingSessionWindow/ServingPad';
import {HOLD_DELAY_MS, REPEAT_INTERVAL_MS} from '@hooks/useHoldToRepeat';
import {setServingDetailsExpanded} from '@userActions/ServingDetails';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  DrinkingSessionList,
  DrinkKey,
  JoinedSession,
  SharedSession,
  UsualDrinks,
} from '@src/types/onyx';
import type {SessionEntry} from '@src/types/onyx/SessionEntries';
import waitForBatchedUpdates from '../utils/waitForBatchedUpdates';

const mockAddDrinks = jest.fn();
jest.mock('@hooks/useAddDrinks', () => ({
  __esModule: true,
  default: () => mockAddDrinks,
}));

// A round goes out through its own action, which the panel owes the drink and
// the serving.
const mockAddRound = jest.fn();
jest.mock('@hooks/useAddRound', () => ({
  __esModule: true,
  default: () => mockAddRound,
}));

// The same in a session joined with others', whose link says who is still out.
const mockAddJoinedRound = jest.fn();
jest.mock('@hooks/useAddJoinedRound', () => ({
  __esModule: true,
  default: () => mockAddJoinedRound,
}));
let mockJoinedSession: JoinedSession | undefined;
jest.mock('@hooks/useJoinedSession', () => ({
  __esModule: true,
  default: (joinedID: string | undefined) =>
    joinedID ? mockJoinedSession : undefined,
}));

const mockHasRoom = jest.fn(() => true);
jest.mock('@userActions/DrinkingSession', () => ({
  hasRoomForDrink: () => mockHasRoom(),
}));

// The order comes from the user's history; the panel only has to follow it.
const mockRankedDrinkKeys: DrinkKey[] = [
  'wine',
  'beer',
  'cocktail',
  'strong_shot',
];
jest.mock('@hooks/useRankedDrinkKeys', () => ({
  __esModule: true,
  default: () => mockRankedDrinkKeys,
}));

let mockUsualDrinks: UsualDrinks | undefined;
jest.mock('@hooks/useUsualDrinks', () => ({
  __esModule: true,
  default: () => mockUsualDrinks,
}));

// Every session the app holds: where a type's serving on other nights and the
// values typed before are read from.
let mockSessions: DrinkingSessionList | undefined;
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => mockSessions,
}));

jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'uid-A'}}}),
}));

// Android back, as the pad hears it: the handler of the pad that is open.
const mockBackHandler = jest.fn();
jest.mock('@hooks/useAndroidBackButtonHandler', () => ({
  __esModule: true,
  default: (handler: () => boolean) => {
    mockBackHandler.mockImplementation(handler);
  },
}));

jest.mock('@hooks/useStyleUtils', () => ({
  __esModule: true,
  default: () => ({
    getBackgroundColorWithOpacityStyle: () => ({}),
    getFontSizeStyle: () => ({}),
    getHeight: () => ({}),
  }),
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
  default: () => ({text: '#000000', textDark: '#000000'}),
}));

// Localize is stubbed to the key plus its params, so an assertion can name the
// string shown without depending on the English copy.
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}));

// The pad's rise and the caret's blink are looks only: animated views stand
// still here.
jest.mock('react-native-reanimated', () => {
  const {View} = require('react-native') as {View: React.ComponentType};
  return {
    __esModule: true,
    default: {View},
    Easing: {out: () => undefined, quad: undefined},
    cancelAnimation: () => {},
    useAnimatedStyle: () => ({}),
    useReducedMotion: () => true,
    useSharedValue: () => ({get: () => 0, set: () => {}}),
    withTiming: () => 0,
  };
});

jest.mock('@components/Icon', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<{testID?: string}>;
  };
  return {__esModule: true, default: () => <View />};
});

type TouchableProps = {
  onPress?: () => void;
  onPressIn?: () => void;
  onPressOut?: () => void;
  testID?: string;
  accessibilityLabel?: string;
  accessibilityRole?: string;
  disabled?: boolean;
  children?: React.ReactNode;
};

jest.mock('@components/Pressable', () => {
  const {TouchableOpacity} = require('react-native') as {
    TouchableOpacity: React.ComponentType<TouchableProps>;
  };
  return {
    __esModule: true,
    PressableWithFeedback: ({
      onPress,
      onPressIn,
      onPressOut,
      testID,
      accessibilityLabel,
      disabled,
      children,
    }: Omit<TouchableProps, 'accessibilityRole'>) => (
      <TouchableOpacity
        accessibilityRole="button"
        onPress={onPress}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        testID={testID}
        accessibilityLabel={accessibilityLabel}
        disabled={disabled}>
        {children}
      </TouchableOpacity>
    ),
  };
});

// A button per drink type stands in for turning the wheel to it, and a marker
// says which type is in the middle.
jest.mock('@components/DrinkingSessionWindow/DrinkWheel', () => {
  const {TouchableOpacity, View} = require('react-native') as {
    TouchableOpacity: React.ComponentType<TouchableProps>;
    View: React.ComponentType<{testID?: string; children?: React.ReactNode}>;
  };
  return {
    __esModule: true,
    default: ({
      drinkKeys,
      selectedKey,
      onSelect,
      counts,
    }: {
      drinkKeys: string[];
      selectedKey: string;
      onSelect: (drinkKey: string) => void;
      counts: Record<string, number>;
    }) => (
      <View>
        <View testID={`wheel-on-${selectedKey}`} />
        {drinkKeys.map(drinkKey => (
          <TouchableOpacity
            key={drinkKey}
            accessibilityRole="button"
            testID={`wheel-pick-${drinkKey}`}
            onPress={() => onSelect(drinkKey)}>
            <View testID={`wheel-count-${drinkKey}-${counts[drinkKey] ?? 0}`} />
          </TouchableOpacity>
        ))}
      </View>
    ),
  };
});

const UID = 'uid-A';
const START = Date.UTC(2023, 10, 14, 20, 0, 0);
const MINUTE = 60_000;
const DAY = 86_400_000;

function drinkEntry(overrides: Partial<SessionEntry> = {}): SessionEntry {
  return {
    ts: START,
    key: 'beer',
    count: 1,
    source: CONST.SESSION.ENTRY_SOURCE.PHONE,
    author_uid: UID,
    target_uid: UID,
    created_at: START,
    ...overrides,
  };
}

function session(entries: Record<string, SessionEntry> = {}): DrinkingSession {
  return {
    id: '-Nsession1',
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    start_time: START,
    end_time: START,
    blackout: false,
    note: '',
    timezone: 'Europe/Prague',
    type: CONST.SESSION.TYPES.LIVE,
    ongoing: true,
    entries,
  };
}

function sizeShown(ml: number, abv: number) {
  return screen.getByText(
    `liveSessionScreen.servingVolume:${JSON.stringify({ml, abv})}`,
  );
}

function press(testID: string) {
  fireEvent.press(screen.getByTestId(testID));
}

/** Tap the keys of "4.4<" one by one: `.` is the decimal key, `<` deletes. */
function type(keys: string) {
  const names: Record<string, string> = {'.': 'decimal', '<': 'delete'};
  for (const key of keys) {
    press(`serving-pad-key-${names[key] ?? key}`);
  }
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  jest.clearAllMocks();
  // The steppers are out, as someone who uses them leaves them.
  setServingDetailsExpanded(true);
  await waitForBatchedUpdates();
  mockSessions = undefined;
  mockUsualDrinks = undefined;
  mockAddDrinks.mockReturnValue({entryId: 'new-entry', ts: START});
  mockAddRound.mockReturnValue({
    roundId: 'new-round',
    entryIds: ['round-entry'],
    ts: START,
  });
  mockJoinedSession = undefined;
  mockAddJoinedRound.mockReturnValue({
    entryId: 'own-entry',
    roundId: 'new-round',
    ts: START,
    targetIDs: ['uid-jana', 'uid-tom'],
  });
});

describe('AddDrinkPanel', () => {
  it("starts on the first drink of the user's order, at its default serving", () => {
    render(<AddDrinkPanel session={session()} />);

    expect(screen.getByTestId('wheel-on-wine')).toBeTruthy();
    expect(sizeShown(150, 12)).toBeTruthy();
  });

  it('starts on the latest drink, with the serving it was had in', () => {
    render(
      <AddDrinkPanel
        session={session({
          a: drinkEntry({key: 'wine'}),
          b: drinkEntry({ts: START + MINUTE, volume_ml: 400, abv: 0.05}),
        })}
      />,
    );

    expect(screen.getByTestId('wheel-on-beer')).toBeTruthy();
    expect(sizeShown(400, 5)).toBeTruthy();
    expect(screen.getByTestId('wheel-count-beer-1')).toBeTruthy();
  });

  it('logs one drink per tap and says which, without stamping the default serving', () => {
    const onDrinkAdded = jest.fn();
    render(<AddDrinkPanel session={session()} onDrinkAdded={onDrinkAdded} />);

    fireEvent.press(screen.getByTestId('session-add-drink'));

    expect(mockAddDrinks).toHaveBeenCalledTimes(1);
    expect(mockAddDrinks).toHaveBeenCalledWith('wine', 1, {});
    expect(onDrinkAdded).toHaveBeenCalledWith({
      entryId: 'new-entry',
      drinkKey: 'wine',
    });
  });

  it("starts from the user's usual serving and stamps it on the drink", () => {
    mockUsualDrinks = {
      order: ['wine'],
      order_at: START,
      servings: [{key: 'wine', volume_ml: 200, abv: 0.12}],
    };
    render(<AddDrinkPanel session={session()} />);

    expect(sizeShown(200, 12)).toBeTruthy();
    fireEvent.press(screen.getByTestId('session-add-drink'));
    expect(mockAddDrinks).toHaveBeenCalledWith('wine', 1, {
      volume_ml: 200,
      abv: 0.12,
    });

    // A drink without a usual serving stays at its type's default.
    fireEvent.press(screen.getByTestId('wheel-pick-beer'));
    expect(sizeShown(500, 5)).toBeTruthy();
  });

  it('starts from the serving of an earlier night over the usual one', () => {
    mockUsualDrinks = {
      order: ['wine'],
      order_at: START,
      servings: [{key: 'wine', volume_ml: 200, abv: 0.12}],
    };
    mockSessions = {
      earlier: session({
        a: drinkEntry({key: 'wine', ts: START - 7 * DAY, volume_ml: 100}),
      }),
    };
    render(<AddDrinkPanel session={session()} />);

    expect(sizeShown(100, 12)).toBeTruthy();
  });

  it("follows tonight's drink over the usual serving", () => {
    mockUsualDrinks = {
      order: ['wine'],
      order_at: START,
      servings: [{key: 'wine', volume_ml: 200, abv: 0.12}],
    };
    render(<AddDrinkPanel session={session({a: drinkEntry({key: 'wine'})})} />);

    expect(sizeShown(150, 12)).toBeTruthy();
    fireEvent.press(screen.getByTestId('session-add-drink'));
    expect(mockAddDrinks).toHaveBeenCalledWith('wine', 1, {});
  });

  it('logs the drink the wheel was turned to', () => {
    render(<AddDrinkPanel session={session()} />);

    fireEvent.press(screen.getByTestId('wheel-pick-cocktail'));
    expect(screen.getByTestId('wheel-on-cocktail')).toBeTruthy();
    fireEvent.press(screen.getByTestId('session-add-drink'));

    expect(mockAddDrinks).toHaveBeenCalledWith('cocktail', 1, {});
  });

  it('logs the serving the steppers were moved to', () => {
    render(<AddDrinkPanel session={session()} />);

    fireEvent.press(screen.getByTestId('wheel-pick-beer'));
    fireEvent.press(screen.getByTestId('serving-size-less'));
    fireEvent.press(screen.getByTestId('serving-strength-more'));
    expect(sizeShown(400, 5.5)).toBeTruthy();
    fireEvent.press(screen.getByTestId('session-add-drink'));

    expect(mockAddDrinks).toHaveBeenCalledWith('beer', 1, {
      volume_ml: 400,
      abv: 0.055,
    });
  });

  it('keeps a serving with its drink while the wheel is elsewhere', () => {
    render(<AddDrinkPanel session={session()} />);

    fireEvent.press(screen.getByTestId('wheel-pick-beer'));
    fireEvent.press(screen.getByTestId('serving-size-less'));
    fireEvent.press(screen.getByTestId('wheel-pick-wine'));
    expect(sizeShown(150, 12)).toBeTruthy();
    fireEvent.press(screen.getByTestId('wheel-pick-beer'));
    expect(sizeShown(400, 5)).toBeTruthy();
  });

  it('goes back to following the session once a drink of the type is logged', () => {
    const {rerender} = render(<AddDrinkPanel session={session()} />);

    fireEvent.press(screen.getByTestId('wheel-pick-beer'));
    fireEvent.press(screen.getByTestId('serving-size-less'));
    fireEvent.press(screen.getByTestId('session-add-drink'));
    // The drink arrives, and is then changed from its own sheet.
    rerender(
      <AddDrinkPanel
        session={session({a: drinkEntry({volume_ml: 300, abv: 0.04})})}
      />,
    );

    expect(screen.getByTestId('wheel-on-beer')).toBeTruthy();
    expect(sizeShown(300, 4)).toBeTruthy();
  });

  it('has no step past either end', () => {
    render(
      <AddDrinkPanel
        session={session({a: drinkEntry({volume_ml: 1000, abv: 0})})}
      />,
    );

    // 1000 ml is the largest beer and 0% the weakest.
    fireEvent.press(screen.getByTestId('serving-size-more'));
    fireEvent.press(screen.getByTestId('serving-strength-less'));
    expect(sizeShown(1000, 0)).toBeTruthy();
  });

  it('stays on the drink it added when a later drink comes in from elsewhere', () => {
    const {rerender} = render(<AddDrinkPanel session={session()} />);

    fireEvent.press(screen.getByTestId('session-add-drink'));
    rerender(
      <AddDrinkPanel
        session={session({
          a: drinkEntry({key: 'wine'}),
          b: drinkEntry({key: 'cocktail', ts: START + MINUTE}),
        })}
      />,
    );

    expect(screen.getByTestId('wheel-on-wine')).toBeTruthy();
  });

  describe('the bar over the steppers', () => {
    const beer = () => session({a: drinkEntry()});

    /** Press the bar, and let what it stored reach the panel. */
    async function pressBar() {
      await act(async () => {
        press('serving-details-bar');
        await waitForBatchedUpdates();
      });
    }

    function isExpanded(): boolean {
      return screen.queryByTestId('serving-size-value') !== null;
    }

    function servingOnBar(ml: number, abv: number) {
      return screen.getByText(
        `liveSessionScreen.serving:${JSON.stringify({ml, abv})}`,
      );
    }

    it('is closed until it is first opened, says the serving, and leaves Add one tap away', async () => {
      await Onyx.clear();
      render(<AddDrinkPanel session={beer()} />);

      expect(isExpanded()).toBe(false);
      expect(servingOnBar(500, 5)).toBeTruthy();
      press('session-add-drink');
      expect(mockAddDrinks).toHaveBeenCalledWith('beer', 1, {});
    });

    it('is left open or closed for the next session', async () => {
      await Onyx.clear();
      const first = render(<AddDrinkPanel session={beer()} />);
      await pressBar();
      expect(isExpanded()).toBe(true);
      first.unmount();

      const second = render(<AddDrinkPanel session={session()} />);
      expect(isExpanded()).toBe(true);
      await pressBar();
      expect(isExpanded()).toBe(false);
      second.unmount();

      render(<AddDrinkPanel session={session()} />);
      expect(isExpanded()).toBe(false);
    });

    it('keeps the serving set under it, and says it once closed', async () => {
      render(<AddDrinkPanel session={beer()} />);
      press('serving-size-less');
      await pressBar();

      expect(isExpanded()).toBe(false);
      expect(servingOnBar(400, 5)).toBeTruthy();
      press('session-add-drink');
      expect(mockAddDrinks).toHaveBeenCalledWith('beer', 1, {
        volume_ml: 400,
        abv: 0.05,
      });
    });

    it('takes the number pad with it, and a value that was not finished', async () => {
      render(<AddDrinkPanel session={beer()} />);
      press('serving-strength-value');
      type('<');
      await pressBar();

      expect(screen.queryByTestId('serving-pad')).toBeNull();
      expect(servingOnBar(500, 5)).toBeTruthy();
      press('session-add-drink');
      expect(mockAddDrinks).toHaveBeenCalledWith('beer', 1, {});
    });
  });

  describe('other nights', () => {
    it('starts a type from the serving it was last had in', () => {
      mockSessions = {
        lastWeek: session({
          a: drinkEntry({key: 'strong_shot', ts: START - 7 * DAY, abv: 0.35}),
        }),
      };
      render(<AddDrinkPanel session={session()} />);

      press('wheel-pick-strong_shot');
      expect(sizeShown(40, 35)).toBeTruthy();
      press('session-add-drink');

      expect(mockAddDrinks).toHaveBeenCalledWith('strong_shot', 1, {
        volume_ml: 40,
        abv: 0.35,
      });
    });
  });

  describe('holding plus or minus', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms));
    const hold = (testID: string) =>
      fireEvent(screen.getByTestId(testID), 'pressIn');
    /** What a button gets when the finger comes off it. */
    const release = (testID: string) => {
      fireEvent(screen.getByTestId(testID), 'pressOut');
      press(testID);
    };

    beforeEach(() => {
      render(<AddDrinkPanel session={session({a: drinkEntry()})} />);
    });

    it('keeps stepping, and the release adds no step', () => {
      hold('serving-strength-more');
      wait(HOLD_DELAY_MS - 1);
      expect(sizeShown(500, 5)).toBeTruthy();
      wait(1);
      expect(sizeShown(500, 5.5)).toBeTruthy();
      wait(REPEAT_INTERVAL_MS);
      expect(sizeShown(500, 6)).toBeTruthy();
      wait(REPEAT_INTERVAL_MS);
      expect(sizeShown(500, 6.5)).toBeTruthy();

      release('serving-strength-more');
      wait(1000);
      expect(sizeShown(500, 6.5)).toBeTruthy();

      // The next tap is a tap again.
      hold('serving-strength-more');
      release('serving-strength-more');
      expect(sizeShown(500, 7)).toBeTruthy();
    });

    it('stops at the end of the steps', () => {
      hold('serving-size-more');
      wait(HOLD_DELAY_MS + 5 * REPEAT_INTERVAL_MS);
      expect(sizeShown(1000, 5)).toBeTruthy();
      release('serving-size-more');
      expect(
        screen.getByTestId('serving-size-more').props.accessibilityState,
      ).toMatchObject({disabled: true});
    });

    it('stops when the drink type changes', () => {
      hold('serving-strength-more');
      wait(HOLD_DELAY_MS);
      press('wheel-pick-wine');
      wait(5 * REPEAT_INTERVAL_MS);
      expect(sizeShown(150, 12)).toBeTruthy();
      press('wheel-pick-beer');
      expect(sizeShown(500, 5.5)).toBeTruthy();
    });
  });

  describe('the number pad', () => {
    const isAddDisabled = () =>
      !!(
        screen.getByTestId('session-add-drink').props.accessibilityState as
          {disabled?: boolean} | undefined
      )?.disabled;
    const isPadOpen = () => !!screen.queryByTestId('serving-pad');
    const beer = () => session({a: drinkEntry()});

    it('logs a typed strength, and closes', () => {
      render(<AddDrinkPanel session={beer()} />);

      press('serving-strength-value');
      expect(
        screen.getByTestId('serving-strength-value-selected'),
      ).toBeTruthy();
      type('4.4');
      press('session-add-drink');

      expect(mockAddDrinks).toHaveBeenCalledTimes(1);
      expect(mockAddDrinks).toHaveBeenCalledWith('beer', 1, {
        volume_ml: 500,
        abv: 0.044,
      });
      expect(isPadOpen()).toBe(false);
    });

    it('logs nothing past the limit, and Done takes the old value back', () => {
      render(<AddDrinkPanel session={beer()} />);

      press('serving-strength-value');
      type('99');
      expect(isAddDisabled()).toBe(true);
      expect(
        screen.getByText(
          `liveSessionScreen.strengthRange:${JSON.stringify({min: 0, max: 96})}`,
        ),
      ).toBeTruthy();

      press('serving-pad-done');
      expect(isPadOpen()).toBe(false);
      expect(isAddDisabled()).toBe(false);
      expect(sizeShown(500, 5)).toBeTruthy();
    });

    it('asks for no range while the field is empty', () => {
      render(<AddDrinkPanel session={beer()} />);

      press('serving-size-value');
      type('<');
      expect(isAddDisabled()).toBe(true);
      expect(screen.queryByText(/sizeRange/)).toBeNull();
    });

    it('takes no decimal for a size', () => {
      render(<AddDrinkPanel session={beer()} />);

      press('serving-size-value');
      expect(
        screen.getByTestId('serving-pad-key-decimal').props.accessibilityState,
      ).toMatchObject({disabled: true});
      type('440');
      press('serving-pad-done');
      expect(sizeShown(440, 5)).toBeTruthy();
    });

    it('leaves no trace when nothing was changed', () => {
      const {rerender} = render(<AddDrinkPanel session={beer()} />);

      press('serving-strength-value');
      press('serving-pad-done');
      // The drink is changed in its own sheet: the same entry, another serving.
      rerender(
        <AddDrinkPanel
          session={session({a: drinkEntry({volume_ml: 330, abv: 0.07})})}
        />,
      );
      expect(sizeShown(330, 7)).toBeTruthy();
      press('session-add-drink');

      expect(mockAddDrinks).toHaveBeenCalledWith('beer', 1, {
        volume_ml: 330,
        abv: 0.07,
      });
    });

    it('starts from an earlier night that arrives after a look at the pad', () => {
      const {rerender} = render(<AddDrinkPanel session={session()} />);
      press('serving-strength-value');
      press('serving-pad-done');

      mockSessions = {
        lastWeek: session({
          a: drinkEntry({key: 'wine', ts: START - 7 * DAY, abv: 0.135}),
        }),
      };
      rerender(<AddDrinkPanel session={session()} />);
      expect(sizeShown(150, 13.5)).toBeTruthy();
    });

    it('holds the wheel only while it is open', () => {
      const withWine = () =>
        session({
          a: drinkEntry(),
          // Logged on the watch in the meantime.
          b: drinkEntry({key: 'wine', ts: START + MINUTE}),
        });
      const {rerender} = render(<AddDrinkPanel session={beer()} />);

      press('serving-strength-value');
      rerender(<AddDrinkPanel session={withWine()} />);
      expect(screen.getByTestId('wheel-on-beer')).toBeTruthy();
      type('4.4');
      press('serving-pad-done');
      expect(screen.getByTestId('wheel-on-wine')).toBeTruthy();
      // What was typed is still beer's.
      press('wheel-pick-beer');
      expect(sizeShown(500, 4.4)).toBeTruthy();
    });

    it('leaves the wheel on the drink it added', () => {
      const {rerender} = render(<AddDrinkPanel session={beer()} />);

      press('serving-strength-value');
      press('session-add-drink');
      rerender(
        <AddDrinkPanel
          session={session({
            a: drinkEntry(),
            b: drinkEntry({key: 'wine', ts: START + MINUTE}),
          })}
        />,
      );
      expect(screen.getByTestId('wheel-on-beer')).toBeTruthy();
    });

    it('goes without the values typed before where they do not fit', () => {
      mockSessions = {
        lastWeek: session({a: drinkEntry({ts: START - 7 * DAY, abv: 0.044})}),
      };
      render(<AddDrinkPanel session={beer()} />);
      const layOut = (y: number, height: number) =>
        fireEvent(screen.getByTestId('session-add-drink-panel'), 'layout', {
          nativeEvent: {layout: {x: 0, y, width: 320, height}},
        });

      press('serving-strength-value');
      layOut(200, 314);
      expect(screen.getByTestId('serving-pad-typed-before')).toBeTruthy();
      layOut(200, 242);
      expect(screen.queryByTestId('serving-pad-typed-before')).toBeNull();
      expect(screen.getByTestId('serving-pad-key-1')).toBeTruthy();
    });

    it('offers the values typed before', () => {
      mockSessions = {
        lastWeek: session({a: drinkEntry({ts: START - 7 * DAY, abv: 0.044})}),
      };
      render(<AddDrinkPanel session={beer()} />);

      press('serving-strength-value');
      press('serving-pad-typed-0.044');
      expect(isPadOpen()).toBe(true);
      // It is on screen now, so there is nothing left to offer.
      expect(screen.queryByTestId('serving-pad-typed-before')).toBeNull();
      press('session-add-drink');

      expect(mockAddDrinks).toHaveBeenCalledWith('beer', 1, {
        volume_ml: 500,
        abv: 0.044,
      });
    });

    it('closes on its own field, on back, with the wheel and with the tab', () => {
      const {rerender} = render(<AddDrinkPanel session={beer()} />);

      press('serving-strength-value');
      press('serving-strength-value');
      expect(isPadOpen()).toBe(false);

      press('serving-strength-value');
      act(() => {
        expect(mockBackHandler()).toBe(true);
      });
      expect(isPadOpen()).toBe(false);

      press('serving-strength-value');
      press('wheel-pick-wine');
      expect(isPadOpen()).toBe(false);
      press('wheel-pick-beer');
      expect(isPadOpen()).toBe(false);

      press('serving-strength-value');
      type('99');
      rerender(<AddDrinkPanel session={beer()} isActive={false} />);
      expect(isPadOpen()).toBe(false);
      rerender(<AddDrinkPanel session={beer()} />);
      expect(isPadOpen()).toBe(false);
      expect(sizeShown(500, 5)).toBeTruthy();
    });
  });

  describe('how much of the pad fits', () => {
    // With 44 high keys the pad is 264 high, 48 more with the values typed
    // before, and it stands 176 above the bottom of the tab.
    const below = 176;

    it('drops the values typed before first, then lowers the keys', () => {
      const full = {hasRoomForTypedBefore: true, keyHeight: 44};
      const without = {...full, hasRoomForTypedBefore: false};
      expect(getServingPadLayout(undefined)).toEqual(full);
      expect(getServingPadLayout(below + 312)).toEqual(full);
      expect(getServingPadLayout(below + 311)).toEqual(without);
      expect(getServingPadLayout(below + 264)).toEqual(without);
      expect(getServingPadLayout(below + 263)).toEqual({
        ...without,
        keyHeight: 43,
      });
    });

    it('leaves the keys big enough to hit', () => {
      expect(getServingPadLayout(below + 100).keyHeight).toBe(40);
    });
  });

  describe('rounds', () => {
    const JANA = 'uid-jana';
    const TOM = 'uid-tom';

    function sharedDoc(memberIDs: string[]): SharedSession {
      return {
        schema_version: CONST.SESSION.SCHEMA_VERSION,
        visibility: CONST.SESSION.VISIBILITY.FRIENDS,
        start_time: START,
        end_time: START,
        ongoing: true,
        timezone: 'Europe/Prague',
        admin_uid: UID,
        members: Object.fromEntries(
          memberIDs.map((memberID, index) => [
            memberID,
            {
              role:
                memberID === UID
                  ? CONST.SESSION.MEMBER_ROLE.ADMIN
                  : CONST.SESSION.MEMBER_ROLE.MEMBER,
              status: CONST.SESSION.MEMBER_STATUS.ACTIVE,
              joined_at: START + index,
            },
          ]),
        ),
        entries: {},
      };
    }

    const onRoundAdded = jest.fn();
    const onRoundRefused = jest.fn();
    /** The two buttons as they're read out and drawn, from the left. */
    const getButtonOrder = () =>
      screen
        .getAllByTestId(/^session-add-(drink|round)$/)
        .map(({props}) => (props as {testID: string}).testID);
    const panel = (memberIDs: string[], live = true) => (
      <AddDrinkPanel
        session={{...session(), ongoing: live}}
        sharedSession={sharedDoc(memberIDs)}
        onRoundAdded={onRoundAdded}
        onRoundRefused={onRoundRefused}
      />
    );
    it('changes nothing alone in a shared session, or once it has ended', () => {
      const {rerender} = render(panel([UID]));
      expect(screen.queryByTestId('session-add-round')).toBeNull();
      rerender(panel([UID, JANA], false));
      expect(screen.queryByTestId('session-add-round')).toBeNull();
    });

    it('has Round to the left of Add', () => {
      render(panel([UID, JANA]));
      expect(getButtonOrder()).toEqual([
        'session-add-round',
        'session-add-drink',
      ]);
    });

    it('still logs one drink for the user with one tap on Add', () => {
      render(panel([UID, JANA, TOM]));

      press('session-add-drink');

      expect(mockAddDrinks).toHaveBeenCalledTimes(1);
      expect(mockAddDrinks).toHaveBeenCalledWith('wine', 1, {});
      expect(mockAddRound).not.toHaveBeenCalled();
    });

    it('logs a round of the drink on the wheel, at its serving, with one tap', () => {
      render(panel([UID, JANA, TOM]));
      press('wheel-pick-beer');
      press('serving-size-less');

      expect(screen.getByTestId('session-round-count').props.children).toBe(3);
      press('session-add-round');

      expect(mockAddRound).toHaveBeenCalledTimes(1);
      expect(mockAddRound).toHaveBeenCalledWith('beer', {
        volume_ml: 400,
        abv: 0.05,
      });
      expect(mockAddDrinks).not.toHaveBeenCalled();
      // The round, and not a drink of it, is what the undo is about.
      expect(onRoundAdded).toHaveBeenCalledWith({
        id: 'new-round',
        entryIds: ['round-entry'],
        drinkKey: 'beer',
        count: 3,
      });
    });

    it('waits for the serving being typed, as Add does', () => {
      render(panel([UID, JANA]));
      press('serving-strength-value');
      type('<');
      press('session-add-round');
      expect(mockAddRound).not.toHaveBeenCalled();

      type('9');
      press('session-add-round');
      expect(mockAddRound).toHaveBeenCalledWith('wine', {
        volume_ml: 150,
        abv: 0.09,
      });
      expect(screen.queryByTestId('serving-pad')).toBeNull();
    });

    it('says when a round goes over the user’s own limit, and nothing is logged', () => {
      mockAddRound.mockReturnValueOnce(undefined);
      mockHasRoom.mockReturnValueOnce(false);
      render(panel([UID, JANA]));
      press('session-add-round');
      expect(onRoundAdded).not.toHaveBeenCalled();
      expect(onRoundRefused).toHaveBeenCalledTimes(1);

      press('session-add-round');
      expect(onRoundAdded).toHaveBeenCalledTimes(1);
      expect(onRoundRefused).toHaveBeenCalledTimes(1);
    });

    it('tells a screen reader how many people the round is for', () => {
      render(panel([UID, JANA]));
      expect(
        screen.getByLabelText(/roundButtonLabel:.*"count":2/),
      ).toBeTruthy();
    });

    describe('in a joined session', () => {
      const joined = (others: Record<string, number | undefined>) => ({
        id: 'link',
        members: Object.fromEntries(
          Object.entries({[UID]: undefined, ...others}).map(
            ([userID, endedAt], index) => [
              userID,
              {
                status: CONST.JOINED_SESSION.MEMBER_STATUS.ACTIVE,
                session_id: `session-of-${userID}`,
                joined_at: START + index,
                ...(endedAt !== undefined && {ended_at: endedAt}),
              },
            ],
          ),
        ),
      });
      const onDrinkAdded = jest.fn();
      const joinedPanel = (live = true) => (
        <AddDrinkPanel
          session={{...session(), ongoing: live, joined_id: 'link'}}
          onDrinkAdded={onDrinkAdded}
          onRoundAdded={onRoundAdded}
          onRoundRefused={onRoundRefused}
        />
      );

      it('has no Round while nobody else is out', () => {
        const {rerender} = render(joinedPanel());
        expect(screen.queryByTestId('session-add-round')).toBeNull();
        mockJoinedSession = joined({[JANA]: START + 1});
        rerender(joinedPanel());
        expect(screen.queryByTestId('session-add-round')).toBeNull();
        mockJoinedSession = joined({[JANA]: undefined});
        rerender(joinedPanel(false));
        expect(screen.queryByTestId('session-add-round')).toBeNull();
      });

      it('logs one for everybody still out, and hands over the own drink to undo it by', () => {
        mockJoinedSession = joined({
          [JANA]: undefined,
          [TOM]: undefined,
          'uid-gone': START + 1,
        });
        render(joinedPanel());
        expect(screen.getByTestId('session-round-count').props.children).toBe(
          3,
        );
        expect(getButtonOrder()).toEqual([
          'session-add-round',
          'session-add-drink',
        ]);
        press('session-add-round');

        expect(mockAddRound).not.toHaveBeenCalled();
        expect(mockAddJoinedRound).toHaveBeenCalledTimes(1);
        expect(mockAddJoinedRound).toHaveBeenCalledWith('wine', {});
        expect(onRoundAdded).toHaveBeenCalledWith({
          id: 'own-entry',
          entryIds: ['own-entry'],
          drinkKey: 'wine',
          count: 3,
          isJoined: true,
        });
      });

      it('is an ordinary drink when the others ended theirs a moment ago', () => {
        mockJoinedSession = joined({[JANA]: undefined});
        mockAddJoinedRound.mockReturnValueOnce({
          entryId: 'own-entry',
          ts: START,
          targetIDs: [],
        });
        render(joinedPanel());
        press('session-add-round');
        expect(onRoundAdded).not.toHaveBeenCalled();
        expect(onDrinkAdded).toHaveBeenCalledWith({
          entryId: 'own-entry',
          drinkKey: 'wine',
        });
      });

      it('says when it goes over the user’s own limit', () => {
        mockJoinedSession = joined({[JANA]: undefined});
        mockAddJoinedRound.mockReturnValueOnce(undefined);
        mockHasRoom.mockReturnValueOnce(false);
        render(joinedPanel());
        press('session-add-round');
        expect(onRoundAdded).not.toHaveBeenCalled();
        expect(onRoundRefused).toHaveBeenCalledTimes(1);
        expect(mockAddDrinks).not.toHaveBeenCalled();
      });

      it('logs the own drink when the session was left or ended elsewhere a moment ago', () => {
        mockJoinedSession = joined({[JANA]: undefined});
        mockAddJoinedRound.mockReturnValueOnce(undefined);
        render(joinedPanel());
        press('session-add-round');
        expect(mockAddDrinks).toHaveBeenCalledTimes(1);
        expect(mockAddDrinks).toHaveBeenCalledWith('wine', 1, {});
        expect(onRoundAdded).not.toHaveBeenCalled();
        expect(onRoundRefused).not.toHaveBeenCalled();
      });
    });
  });
});
