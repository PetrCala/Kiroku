/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * What a drink's sheet offers in a shared session: who a round was for, the
 * way to take a round back, "Not mine" on a drink someone else logged, and
 * "Give to the table" on the user's own.
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import DrinkSheet from '@components/DrinkingSessionWindow/DrinkSheet';
import type {TimeOfDayInputProps} from '@components/TimeOfDayInput';
import {getSessionEntries} from '@libs/SessionEntries';
import {getOwnRoundEntries, getSessionListItems} from '@libs/SessionRounds';
import * as DS from '@userActions/DrinkingSession';
import * as SharedSessionOps from '@userActions/SharedSessionOps';
import CONST from '@src/CONST';
import type {DrinkingSession, SharedSession} from '@src/types/onyx';
import type {SessionEntry} from '@src/types/onyx/SessionEntries';

const UID = 'uid-me';
const JANA = 'uid-jana';
const SAM = 'uid-sam';
const START = Date.UTC(2023, 10, 14, 20, 0, 0);
const ROUND = 'round-1';

jest.mock('@userActions/DrinkingSession', () => ({
  editSessionEntry: jest.fn(),
}));
jest.mock('@userActions/SharedSessionOps', () => ({
  editSharedEntry: jest.fn(),
}));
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
      // The one that's a date pattern
      (key === 'sessionTimesScreen.dayFormat' && 'EEE, MMM d') ||
      (params ? `${key}:${JSON.stringify(params)}` : key),
    preferredLocale: 'en',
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
// Has its own fields; here it's what the sheet does with a time typed in it.
const mockTimeOfDayInput = jest.fn<null, [TimeOfDayInputProps]>(() => null);
jest.mock('@components/TimeOfDayInput', () => ({
  __esModule: true,
  default: (props: TimeOfDayInputProps) => mockTimeOfDayInput(props),
}));
// Has its own test.
jest.mock('@components/DrinkingSessionWindow/DrinkServingEditor', () => ({
  __esModule: true,
  default: () => null,
  getServingEditorMaxHeight: () => 0,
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
  hostID: string,
): SharedSession {
  const status = CONST.SESSION.MEMBER_STATUS.ACTIVE;
  return {
    ...meta,
    visibility: CONST.SESSION.VISIBILITY.FRIENDS,
    ongoing,
    admin_uid: hostID,
    members: Object.fromEntries(
      [UID, JANA, SAM].map(id => [
        id,
        {
          role:
            id === hostID
              ? CONST.SESSION.MEMBER_ROLE.ADMIN
              : CONST.SESSION.MEMBER_ROLE.MEMBER,
          status,
        },
      ]),
    ),
    member_profiles: {
      [UID]: {display_name: 'Me', photo_url: ''},
      [JANA]: {display_name: 'Jana', photo_url: ''},
      [SAM]: {display_name: 'Sam', photo_url: ''},
    },
    entries,
  };
}

/** Opens the sheet for the one row `entries` make. */
function openSheet(
  entries: Record<string, SessionEntry>,
  {
    isLive = true,
    hostID = UID,
    endTime = START,
  }: {isLive?: boolean; hostID?: string; endTime?: number} = {},
) {
  const session = {
    id: 'session-1',
    ...meta,
    end_time: endTime,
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
    onClaim: jest.fn(),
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
      sharedSession={sharedDoc(entries, isLive, hostID)}
      userID={UID}
      onClose={handlers.onClose}
      onRemove={handlers.onRemove}
      onRemoveRound={handlers.onRemoveRound}
      onHandOn={handlers.onHandOn}
      onClaim={handlers.onClaim}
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
    const {onHandOn, onRemove} = openSheet(roundBy(JANA, [UID, JANA]), {
      hostID: JANA,
    });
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

  it('puts a typed time on its side of midnight, and says which day that is', () => {
    // 21:00 to 02:00 in Prague, and a drink at the start
    openSheet(
      {one: drink()},
      {isLive: false, endTime: Date.parse('2023-11-15T02:00:00+01:00')},
    );
    expect(screen.getByText('liveSessionScreen.whenLabel')).toBeTruthy();

    const [input] = mockTimeOfDayInput.mock.lastCall ?? [];
    const placed = input?.placeTime({hours: 1, minutes: 0});
    expect(placed).toBe(Date.parse('2023-11-15T01:00:00+01:00'));
    act(() => input?.onChange(Number(placed)));
    expect(
      screen.getByText('liveSessionScreen.whenLabel · Wed, Nov 15'),
    ).toBeTruthy();
    expect(mockTimeOfDayInput.mock.lastCall?.[0].value).toBe(placed);
  });

  describe('giving a drink to someone who isn’t here yet', () => {
    it('isn’t offered once the session has ended', () => {
      openSheet({one: drink()}, {isLive: false});
      expect(screen.queryByTestId('drink-sheet-give')).toBeNull();
    });

    it('hands on the user’s own drink', () => {
      const {onHandOn} = openSheet({one: drink()});
      fireEvent.press(screen.getByTestId('drink-sheet-give'));
      expect(onHandOn).toHaveBeenCalledWith(
        expect.objectContaining({id: 'one'}),
        'drinkGiven',
      );
    });

    it('isn’t offered for a drink someone else logged, which has "Not mine"', () => {
      openSheet({one: drink({author_uid: JANA})});
      expect(screen.queryByTestId('drink-sheet-give')).toBeNull();
      expect(screen.getByTestId('drink-sheet-decline')).toBeTruthy();
    });
  });

  describe('for a drink that isn’t the user’s', () => {
    const editedID = () =>
      jest.mocked(SharedSessionOps.editSharedEntry).mock.calls.at(-1)?.[1];

    it('lets whoever logged it change it and take it back', () => {
      const {onRemove} = openSheet(
        {one: drink({target_uid: JANA})},
        {hostID: JANA},
      );
      expect(
        screen.getByText('sharedSessionClaims.drinkFor:{"displayName":"Jana"}'),
      ).toBeTruthy();
      fireEvent.press(screen.getByTestId('drink-sheet-count-3'));
      expect(SharedSessionOps.editSharedEntry).toHaveBeenCalledWith(
        'session-1',
        'one',
        {count: 3},
      );
      expect(DS.editSessionEntry).not.toHaveBeenCalled();
      fireEvent.press(screen.getByTestId('drink-sheet-remove'));
      expect(onRemove).toHaveBeenCalledWith(
        expect.objectContaining({id: 'one'}),
      );
    });

    it('lets the host remove it and nothing more', () => {
      const {onRemove} = openSheet({
        one: drink({author_uid: JANA, target_uid: JANA}),
      });
      expect(screen.queryByTestId('drink-sheet-serving-0')).toBeNull();
      expect(screen.queryByTestId('drink-sheet-claim')).toBeNull();
      expect(screen.queryByTestId('drink-sheet-give')).toBeNull();
      fireEvent.press(screen.getByTestId('drink-sheet-remove'));
      expect(onRemove).toHaveBeenCalledTimes(1);
    });

    it('lets anyone claim one nobody has, and only that', () => {
      const {onClaim} = openSheet(
        {one: drink({author_uid: JANA, target_uid: UNCLAIMED_TARGET})},
        {hostID: JANA},
      );
      expect(screen.queryByTestId('drink-sheet-remove')).toBeNull();
      expect(screen.queryByTestId('drink-sheet-serving-0')).toBeNull();
      fireEvent.press(screen.getByTestId('drink-sheet-claim'));
      expect(onClaim).toHaveBeenCalledWith(
        expect.objectContaining({id: 'one'}),
      );
    });

    it('opens one person’s drink in the user’s round', () => {
      const {onRemove} = openSheet(roundBy(UID, [UID, JANA, SAM]), {
        hostID: JANA,
      });
      expect(
        screen.getByText(
          'sharedSessionTable.ownDrinkNote sharedSessionClaims.tapName',
        ),
      ).toBeTruthy();
      fireEvent.press(screen.getByTestId(`round-person-${SAM}`));
      expect(
        screen.getByText(
          'sharedSessionClaims.personDrinkNote:{"displayName":"Sam"}',
        ),
      ).toBeTruthy();
      fireEvent.press(screen.getByTestId('drink-sheet-count-2'));
      expect(editedID()).toBe(`for-${SAM}`);
      expect(screen.getByText('liveSessionScreen.removeDrink')).toBeTruthy();
      fireEvent.press(screen.getByTestId('drink-sheet-remove'));
      expect(onRemove).toHaveBeenCalledWith(
        expect.objectContaining({id: `for-${SAM}`}),
      );
    });

    it('goes back to the user’s own drink in the round', () => {
      openSheet(roundBy(UID, [UID, JANA]));
      fireEvent.press(screen.getByTestId(`round-person-${JANA}`));
      fireEvent.press(screen.getByTestId(`round-person-${UID}`));
      fireEvent.press(screen.getByTestId('drink-sheet-count-2'));
      expect(DS.editSessionEntry).toHaveBeenCalledWith(
        'session-1',
        `for-${UID}`,
        {count: 2},
      );
      expect(SharedSessionOps.editSharedEntry).not.toHaveBeenCalled();
    });

    it('lets the host take out one person’s drink, or a whole round, of anyone', () => {
      const {onRemove, onRemoveRound} = openSheet(roundBy(JANA, [JANA, SAM]));
      expect(screen.queryByTestId('drink-sheet-remove')).toBeNull();
      fireEvent.press(screen.getByTestId(`round-person-${SAM}`));
      expect(screen.queryByTestId('drink-sheet-serving-0')).toBeNull();
      fireEvent.press(screen.getByTestId('drink-sheet-remove'));
      expect(onRemove).toHaveBeenCalledWith(
        expect.objectContaining({id: `for-${SAM}`}),
      );
      fireEvent.press(screen.getByTestId('round-remove'));
      expect(onRemoveRound).toHaveBeenCalledTimes(1);
    });

    it('offers a member only the free drink of someone else’s round', () => {
      const {onClaim} = openSheet(
        roundBy(JANA, [JANA, SAM, UNCLAIMED_TARGET]),
        {
          hostID: JANA,
        },
      );
      fireEvent.press(screen.getByTestId(`round-person-${SAM}`));
      expect(screen.queryByTestId('drink-sheet-remove')).toBeNull();
      expect(screen.queryByTestId('drink-sheet-claim')).toBeNull();
      fireEvent.press(screen.getByTestId('round-unclaimed'));
      fireEvent.press(screen.getByTestId('drink-sheet-claim'));
      expect(onClaim).toHaveBeenCalledWith(
        expect.objectContaining({id: `for-${UNCLAIMED_TARGET}`}),
      );
    });

    it('offers none of it once the session has ended', () => {
      openSheet(roundBy(UID, [UID, JANA]), {isLive: false});
      fireEvent.press(screen.getByTestId(`round-person-${JANA}`));
      fireEvent.press(screen.getByTestId('drink-sheet-count-2'));
      expect(SharedSessionOps.editSharedEntry).not.toHaveBeenCalled();
      expect(DS.editSessionEntry).toHaveBeenCalledTimes(1);
    });
  });
});
