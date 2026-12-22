/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The session screen's add panel: a wheel that picks the drink, a stepper each
 * for its size and strength, and one button that logs it.
 *
 * What this pins down is what the button logs, since it asks nothing: the
 * drink in the middle of the wheel, at the serving the steppers show, once
 * per tap. The wheel itself is a gesture on animated views and is stood in
 * for by plain buttons.
 */
import React from 'react';
import {render, screen, fireEvent} from '@testing-library/react-native';
import AddDrinkPanel from '@components/DrinkingSessionWindow/AddDrinkPanel';
import CONST from '@src/CONST';
import type {
  DrinkingSession,
  DrinkKey,
  RoundVariants,
  SharedSession,
} from '@src/types/onyx';
import type {SessionEntry} from '@src/types/onyx/SessionEntries';

const mockAddDrinks = jest.fn();
jest.mock('@hooks/useAddDrinks', () => ({
  __esModule: true,
  default: () => mockAddDrinks,
}));

// A round goes out through its own action, which the panel owes the drink, the
// serving and how many are for people who aren't here yet.
const mockAddRound = jest.fn();
jest.mock('@hooks/useAddRound', () => ({
  __esModule: true,
  default: () => mockAddRound,
}));

const mockHasRoom = jest.fn(() => true);
jest.mock('@userActions/DrinkingSession', () => ({
  hasRoomForDrink: () => mockHasRoom(),
}));

// Which of the round controls being compared is on.
let mockVariants: Required<RoundVariants>;
jest.mock('@hooks/useRoundVariants', () => ({
  __esModule: true,
  default: () => mockVariants,
}));

// The sheet of the "not here yet" step is a modal: here it shows its children
// while it is up.
jest.mock('@components/Modal', () => ({
  __esModule: true,
  default: ({
    isVisible,
    children,
  }: {
    isVisible: boolean;
    children?: React.ReactNode;
  }) => (isVisible ? children : null),
}));
jest.mock('@components/ScrollView', () => ({
  __esModule: true,
  default: ({children}: {children?: React.ReactNode}) => children,
}));
jest.mock('@components/ProfileImage', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Button', () => {
  const {TouchableOpacity, Text} = require('react-native') as {
    TouchableOpacity: React.ComponentType<TouchableProps>;
    Text: React.ComponentType<{children?: React.ReactNode}>;
  };
  return {
    __esModule: true,
    default: ({
      text,
      onPress,
      testID,
    }: {
      text: string;
      onPress: () => void;
      testID: string;
    }) => (
      <TouchableOpacity
        accessibilityRole="button"
        onPress={onPress}
        testID={testID}>
        <Text>{text}</Text>
      </TouchableOpacity>
    ),
  };
});

// The order comes from the user's history; the panel only has to follow it.
const mockRankedDrinkKeys: DrinkKey[] = ['wine', 'beer', 'cocktail'];
jest.mock('@hooks/useRankedDrinkKeys', () => ({
  __esModule: true,
  default: () => mockRankedDrinkKeys,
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

jest.mock('@components/Icon', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<{testID?: string}>;
  };
  return {__esModule: true, default: () => <View />};
});

type TouchableProps = {
  onPress?: () => void;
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
      testID,
      accessibilityLabel,
      disabled,
      children,
    }: {
      onPress?: () => void;
      testID?: string;
      accessibilityLabel?: string;
      disabled?: boolean;
      children?: React.ReactNode;
    }) => (
      <TouchableOpacity
        accessibilityRole="button"
        onPress={onPress}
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

beforeEach(() => {
  jest.clearAllMocks();
  mockAddDrinks.mockReturnValue({entryId: 'new-entry', ts: START});
  mockAddRound.mockReturnValue({
    roundId: 'new-round',
    entryIds: ['round-entry'],
    ts: START,
  });
  mockVariants = {roundControl: 'button', absentDrinks: 'step'};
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
    expect(sizeShown(400, 7)).toBeTruthy();
    fireEvent.press(screen.getByTestId('session-add-drink'));

    expect(mockAddDrinks).toHaveBeenCalledWith('beer', 1, {
      volume_ml: 400,
      abv: 0.07,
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
        session={session({a: drinkEntry({volume_ml: 500, abv: 0.04})})}
      />,
    );

    // 500 ml is the largest beer and 4% the weakest.
    fireEvent.press(screen.getByTestId('serving-size-more'));
    fireEvent.press(screen.getByTestId('serving-strength-less'));
    expect(sizeShown(500, 4)).toBeTruthy();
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
    const panel = (memberIDs: string[], live = true) => (
      <AddDrinkPanel
        session={{...session(), ongoing: live}}
        sharedSession={sharedDoc(memberIDs)}
        userID={UID}
        onRoundAdded={onRoundAdded}
        onRoundRefused={onRoundRefused}
      />
    );
    const press = (testID: string) =>
      fireEvent.press(screen.getByTestId(testID));
    const VARIANTS: Array<Required<RoundVariants>> = [
      {roundControl: 'button', absentDrinks: 'step'},
      {roundControl: 'button', absentDrinks: 'give'},
      {roundControl: 'scope', absentDrinks: 'step'},
      {roundControl: 'scope', absentDrinks: 'give'},
    ];

    /** No control of a round, whichever variant is on. */
    function expectNoRoundControls() {
      expect(screen.queryByTestId('session-add-round')).toBeNull();
      expect(screen.queryByTestId('session-round-scope')).toBeNull();
      expect(screen.queryByTestId('session-round-absent')).toBeNull();
    }

    it.each(VARIANTS)(
      'changes nothing alone in a shared session, or once it has ended (%p)',
      variants => {
        mockVariants = variants;
        const {rerender} = render(panel([UID]));
        expectNoRoundControls();
        rerender(panel([UID, JANA], false));
        expectNoRoundControls();
      },
    );

    it.each(VARIANTS)(
      'still logs one drink for the user with one tap on Add (%p)',
      variants => {
        mockVariants = variants;
        render(panel([UID, JANA, TOM]));

        press('session-add-drink');

        expect(mockAddDrinks).toHaveBeenCalledTimes(1);
        expect(mockAddDrinks).toHaveBeenCalledWith('wine', 1, {});
        expect(mockAddRound).not.toHaveBeenCalled();
      },
    );

    it('logs a round of the drink on the wheel, at its serving, with one tap', () => {
      render(panel([UID, JANA, TOM]));
      press('wheel-pick-beer');
      press('serving-size-less');

      expect(screen.getByTestId('session-round-count').props.children).toBe(3);
      press('session-add-round');

      expect(mockAddRound).toHaveBeenCalledTimes(1);
      expect(mockAddRound).toHaveBeenCalledWith('beer', 0, {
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

    it('tells a screen reader how many drinks the round is, absent people included', () => {
      render(panel([UID, JANA]));
      press('session-round-absent');
      press('round-absent-more');
      expect(
        screen.getByLabelText(/roundButtonLabel:.*"count":3/),
      ).toBeTruthy();
      expect(screen.getByTestId('session-round-count').props.children).toBe(2);
    });

    it('logs a round once the switch is on the whole table, then goes back to the user', () => {
      mockVariants = {roundControl: 'scope', absentDrinks: 'give'};
      render(panel([UID, JANA, TOM]));

      press('round-scope-table');
      expect(
        screen.getByText(/sharedSessionTable\.addForCount:.*"count":3/),
      ).toBeTruthy();
      press('session-add-drink');
      expect(mockAddRound).toHaveBeenCalledWith('wine', 0, {});
      expect(mockAddDrinks).not.toHaveBeenCalled();

      press('session-add-drink');
      expect(mockAddRound).toHaveBeenCalledTimes(1);
      expect(mockAddDrinks).toHaveBeenCalledTimes(1);
    });

    it.each(['button', 'scope'] as const)(
      'puts a drink on the table for everyone who is not here yet (%s)',
      roundControl => {
        mockVariants = {roundControl, absentDrinks: 'step'};
        render(panel([UID, JANA]));

        // The step only opens a sheet: a tap that misses Round logs nothing.
        press('session-round-absent');
        expect(mockAddRound).not.toHaveBeenCalled();
        press('round-absent-more');
        press('round-absent-more');
        expect(
          screen.getByText('sharedSessionTable.logRoundFor:{"count":4}'),
        ).toBeTruthy();
        press('round-sheet-log');

        expect(mockAddRound).toHaveBeenCalledTimes(1);
        expect(mockAddRound).toHaveBeenCalledWith('wine', 2, {});
        expect(onRoundAdded).toHaveBeenCalledWith(
          expect.objectContaining({count: 4}),
        );
        expect(screen.queryByTestId('round-sheet')).toBeNull();
      },
    );

    it('keeps the number for the next round, less whoever has joined since', () => {
      const {rerender} = render(panel([UID, JANA]));
      press('session-round-absent');
      press('round-absent-more');
      press('round-absent-more');
      press('round-sheet-log');

      press('session-add-round');
      expect(mockAddRound).toHaveBeenLastCalledWith('wine', 2, {});

      rerender(panel([UID, JANA, TOM]));
      expect(screen.getByText('+1')).toBeTruthy();
      press('session-add-round');
      expect(mockAddRound).toHaveBeenLastCalledWith('wine', 1, {});
    });

    it('has no such step while drinks are given to the table instead', () => {
      mockVariants = {roundControl: 'button', absentDrinks: 'give'};
      render(panel([UID, JANA]));
      expect(screen.getByTestId('session-add-round')).toBeTruthy();
      expect(screen.queryByTestId('session-round-absent')).toBeNull();
    });
  });
});
