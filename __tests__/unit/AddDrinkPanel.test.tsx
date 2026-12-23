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
import type {DrinkingSession, DrinkKey, SharedSession} from '@src/types/onyx';
import type {SessionEntry} from '@src/types/onyx/SessionEntries';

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

const mockHasRoom = jest.fn(() => true);
jest.mock('@userActions/DrinkingSession', () => ({
  hasRoomForDrink: () => mockHasRoom(),
}));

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
        onRoundAdded={onRoundAdded}
        onRoundRefused={onRoundRefused}
      />
    );
    const press = (testID: string) =>
      fireEvent.press(screen.getByTestId(testID));

    it('changes nothing alone in a shared session, or once it has ended', () => {
      const {rerender} = render(panel([UID]));
      expect(screen.queryByTestId('session-add-round')).toBeNull();
      rerender(panel([UID, JANA], false));
      expect(screen.queryByTestId('session-add-round')).toBeNull();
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
  });
});
