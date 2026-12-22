/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * What a drink's sheet offers in a shared session: who a round was for, the
 * way to take a round back, "Not mine" on a drink someone else logged, and
 * "Give to the table" while that variant is on.
 */
import React from 'react';
import {fireEvent, render, screen} from '@testing-library/react-native';
import DrinkSheet from '@components/DrinkingSessionWindow/DrinkSheet';
import {getSessionEntries} from '@libs/SessionEntries';
import {getOwnRoundEntries, getSessionListItems} from '@libs/SessionRounds';
import * as DS from '@userActions/DrinkingSession';
import CONST from '@src/CONST';
import type {
  DrinkingSession,
  RoundVariants,
  SharedSession,
} from '@src/types/onyx';
import type {SessionEntry} from '@src/types/onyx/SessionEntries';

const UID = 'uid-me';
const JANA = 'uid-jana';
const START = Date.UTC(2023, 10, 14, 20, 0, 0);
const ROUND = 'round-1';

let mockVariants: Required<RoundVariants> = {
  roundControl: 'button',
  absentDrinks: 'step',
};
jest.mock('@hooks/useRoundVariants', () => ({
  __esModule: true,
  default: () => mockVariants,
}));
jest.mock('@userActions/DrinkingSession', () => ({
  editSessionEntry: jest.fn(),
}));
jest.mock('@userActions/SharedSessionOps', () => ({}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
jest.mock('@hooks/useStyleUtils', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => () => ({})}),
}));
jest.mock('@hooks/useTheme', () => ({
  __esModule: true,
  default: () => ({text: '#000000', icon: '#000000'}),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}));
jest.mock('@components/Pressable', () => {
  const {TouchableOpacity} = require('react-native') as {
    TouchableOpacity: React.ComponentType<{
      onPress?: () => void;
      testID?: string;
      accessibilityRole?: string;
      accessibilityLabel?: string;
      children?: React.ReactNode;
    }>;
  };
  return {
    __esModule: true,
    PressableWithFeedback: ({
      onPress,
      testID,
      accessibilityLabel,
      children,
    }: {
      onPress?: () => void;
      testID?: string;
      accessibilityLabel?: string;
      children?: React.ReactNode;
    }) => (
      <TouchableOpacity
        accessibilityRole="button"
        onPress={onPress}
        testID={testID}
        accessibilityLabel={accessibilityLabel}>
        {children}
      </TouchableOpacity>
    ),
  };
});
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/TimeOfDayInput', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/ProfileImage', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Modal', () => ({
  __esModule: true,
  default: ({
    isVisible,
    children,
  }: {
    isVisible: boolean;
    children: React.ReactNode;
  }) => (isVisible ? children : null),
}));
jest.mock('@components/Button', () => {
  const {Text, TouchableOpacity} = require('react-native') as {
    Text: React.ComponentType<{children?: React.ReactNode}>;
    TouchableOpacity: React.ComponentType<{
      onPress?: () => void;
      testID?: string;
      accessibilityRole?: string;
      children?: React.ReactNode;
    }>;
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
      testID?: string;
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

function drink(overrides: Partial<SessionEntry> = {}): SessionEntry {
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

const meta = {
  schema_version: CONST.SESSION.SCHEMA_VERSION,
  start_time: START,
  end_time: START,
  timezone: 'Europe/Prague',
} as const;

function sharedDoc(
  entries: Record<string, SessionEntry>,
  ongoing: boolean,
): SharedSession {
  const status = CONST.SESSION.MEMBER_STATUS.ACTIVE;
  return {
    ...meta,
    visibility: CONST.SESSION.VISIBILITY.FRIENDS,
    ongoing,
    admin_uid: UID,
    members: {
      [UID]: {role: CONST.SESSION.MEMBER_ROLE.ADMIN, status},
      [JANA]: {role: CONST.SESSION.MEMBER_ROLE.MEMBER, status},
    },
    member_profiles: {
      [UID]: {display_name: 'Me', photo_url: ''},
      [JANA]: {display_name: 'Jana', photo_url: ''},
    },
    entries,
  };
}

/** Opens the sheet for the one row `entries` make. */
function openSheet(
  entries: Record<string, SessionEntry>,
  {isLive = true}: {isLive?: boolean} = {},
) {
  const session = {
    id: 'session-1',
    ...meta,
    ongoing: isLive,
    entries,
  } as unknown as DrinkingSession;
  const [item] = getSessionListItems(getSessionEntries(session));
  const round = item.kind === 'round' ? item.round : undefined;
  const handlers = {
    onClose: jest.fn(),
    onRemove: jest.fn(),
    onRemoveRound: jest.fn(),
    onHandOn: jest.fn(),
  };
  render(
    <DrinkSheet
      isVisible
      entries={
        item.kind === 'round'
          ? getOwnRoundEntries(item.round, UID)
          : [item.entry]
      }
      round={round}
      session={session}
      sharedSession={sharedDoc(entries, isLive)}
      userID={UID}
      onClose={handlers.onClose}
      onRemove={handlers.onRemove}
      onRemoveRound={handlers.onRemoveRound}
      onHandOn={handlers.onHandOn}
    />,
  );
  return handlers;
}

const roundBy = (
  authorID: string,
  targets: string[],
): Record<string, SessionEntry> =>
  Object.fromEntries(
    targets.map(target => [
      `for-${target}`,
      drink({author_uid: authorID, target_uid: target, round_id: ROUND}),
    ]),
  );

const {UNCLAIMED_TARGET} = CONST.SHARED_SESSION;

describe('DrinkSheet in a shared session', () => {
  beforeEach(() => {
    mockVariants = {roundControl: 'button', absentDrinks: 'step'};
    jest.clearAllMocks();
  });

  it('says who the user’s round was for, and takes all of it back', () => {
    const {onRemoveRound, onRemove} = openSheet(
      roundBy(UID, [UID, JANA, UNCLAIMED_TARGET]),
    );
    expect(screen.getByText('sharedSessionTable.yourRound')).toBeTruthy();
    expect(screen.getByText('Jana')).toBeTruthy();
    expect(
      screen.getByText('sharedSessionTable.unclaimedCount:{"count":1}'),
    ).toBeTruthy();

    fireEvent.press(screen.getByTestId('round-remove'));
    expect(onRemoveRound).toHaveBeenCalledTimes(1);
    expect(onRemoveRound).toHaveBeenCalledWith(
      expect.objectContaining({id: ROUND}),
    );
    expect(onRemove).not.toHaveBeenCalled();
  });

  it('removes only the user’s own drink of a round from the button below', () => {
    const {onRemove, onRemoveRound} = openSheet(roundBy(UID, [UID, JANA]));
    expect(screen.getByText('sharedSessionTable.removeMyDrink')).toBeTruthy();
    fireEvent.press(screen.getByTestId('drink-sheet-remove'));
    expect(onRemove).toHaveBeenCalledWith(
      expect.objectContaining({id: `for-${UID}`}),
    );
    expect(onRemoveRound).not.toHaveBeenCalled();
  });

  it('lets the user say no to a drink in someone else’s round, and nothing more', () => {
    const {onHandOn, onRemove} = openSheet(roundBy(JANA, [UID, JANA]));
    expect(
      screen.getByText('sharedSessionTable.roundBy:{"displayName":"Jana"}'),
    ).toBeTruthy();
    expect(screen.queryByTestId('round-remove')).toBeNull();
    expect(screen.queryByTestId('drink-sheet-remove')).toBeNull();

    fireEvent.press(screen.getByTestId('drink-sheet-decline'));
    expect(onHandOn).toHaveBeenCalledWith(
      expect.objectContaining({id: `for-${UID}`}),
      'drinkDeclined',
    );
    expect(onRemove).not.toHaveBeenCalled();
  });

  describe('with two of the user’s drinks in one round', () => {
    // Jana's round: one was logged for the user, the other they claimed.
    const twoOfMine = () => ({
      ...roundBy(JANA, [UID, JANA]),
      claimed: drink({author_uid: JANA, round_id: ROUND, count: 2}),
    });

    it('opens on one of them, and reaches the other', () => {
      const {onHandOn} = openSheet(twoOfMine());
      const [first, second] = ['drink-sheet-pick-0', 'drink-sheet-pick-1'];
      expect(screen.getByTestId(first)).toBeTruthy();

      fireEvent.press(screen.getByTestId('drink-sheet-count-3'));
      fireEvent.press(screen.getByTestId(second));
      fireEvent.press(screen.getByTestId('drink-sheet-count-3'));
      const edited = jest
        .mocked(DS.editSessionEntry)
        .mock.calls.map(([, entryId]) => entryId);
      expect(new Set(edited)).toEqual(new Set([`for-${UID}`, 'claimed']));

      fireEvent.press(screen.getByTestId('drink-sheet-decline'));
      expect(onHandOn).toHaveBeenCalledWith(
        expect.objectContaining({id: edited[1]}),
        'drinkDeclined',
      );
    });

    it('removes the picked one alone, and says so', () => {
      const {onRemove, onRemoveRound} = openSheet({
        ...roundBy(UID, [UID, JANA]),
        claimed: drink({round_id: ROUND}),
      });
      expect(screen.queryByText('sharedSessionTable.removeMyDrink')).toBeNull();
      fireEvent.press(screen.getByTestId('drink-sheet-pick-1'));
      fireEvent.press(screen.getByTestId('drink-sheet-remove'));
      expect(onRemove).toHaveBeenCalledTimes(1);
      expect(onRemoveRound).not.toHaveBeenCalled();
    });

    it('has nothing to pick with only one', () => {
      openSheet(roundBy(JANA, [UID, JANA]));
      expect(screen.queryByTestId('drink-sheet-picker')).toBeNull();
    });
  });

  it('names who logged a single drink for the user, with the same way out', () => {
    openSheet({one: drink({author_uid: JANA})});
    expect(
      screen.getByText('sharedSessionTable.loggedBy:{"displayName":"Jana"}'),
    ).toBeTruthy();
    expect(screen.getByTestId('drink-sheet-decline')).toBeTruthy();
  });

  it('only shows a round the user has no drink in', () => {
    openSheet(roundBy(JANA, [JANA, UNCLAIMED_TARGET]));
    expect(screen.getByTestId('round-section')).toBeTruthy();
    expect(screen.queryByTestId('drink-sheet-serving-0')).toBeNull();
    expect(screen.queryByTestId('drink-sheet-decline')).toBeNull();
    expect(screen.getByTestId('drink-sheet-done')).toBeTruthy();
  });

  it('keeps a drink of the user’s own as it was', () => {
    openSheet({one: drink()});
    expect(screen.queryByTestId('round-section')).toBeNull();
    expect(screen.queryByTestId('drink-logged-by')).toBeNull();
    expect(screen.queryByTestId('drink-sheet-decline')).toBeNull();
    expect(screen.getByText('liveSessionScreen.removeDrink')).toBeTruthy();
  });

  // Edits of an ended session wait for Save, which an op sent now would race.
  it('neither declines nor removes a round once the session has ended', () => {
    openSheet(roundBy(UID, [UID, JANA]), {isLive: false});
    expect(screen.getByTestId('round-section')).toBeTruthy();
    expect(screen.queryByTestId('round-remove')).toBeNull();
    screen.unmount();

    openSheet({one: drink({author_uid: JANA})}, {isLive: false});
    expect(screen.queryByTestId('drink-sheet-decline')).toBeNull();
  });

  describe('giving a drink to someone who isn’t here yet', () => {
    it('isn’t offered while a round has its own step for that', () => {
      openSheet({one: drink()});
      expect(screen.queryByTestId('drink-sheet-give')).toBeNull();
    });

    it('hands on the user’s own drink', () => {
      mockVariants = {roundControl: 'button', absentDrinks: 'give'};
      const {onHandOn} = openSheet({one: drink()});
      fireEvent.press(screen.getByTestId('drink-sheet-give'));
      expect(onHandOn).toHaveBeenCalledWith(
        expect.objectContaining({id: 'one'}),
        'drinkGiven',
      );
    });

    it('isn’t offered for a drink someone else logged, which has "Not mine"', () => {
      mockVariants = {roundControl: 'button', absentDrinks: 'give'};
      openSheet({one: drink({author_uid: JANA})});
      expect(screen.queryByTestId('drink-sheet-give')).toBeNull();
      expect(screen.getByTestId('drink-sheet-decline')).toBeTruthy();
    });
  });
});
