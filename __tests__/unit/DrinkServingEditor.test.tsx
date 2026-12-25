/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The serving in a logged drink's sheet: the row of presets with its last slot
 * for anything else, and the editor that slot opens.
 *
 * What this pins down is when the drink changes. A preset applies as it is
 * tapped. In the editor nothing does until Save, which writes once.
 */
import React from 'react';
import {StyleSheet} from 'react-native';
import type {StyleProp, ViewStyle} from 'react-native';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import {
  getServingEditorMaxHeight,
  getServingEditorPadLayout,
} from '@components/DrinkingSessionWindow/DrinkServingEditor';
import DrinkSheet from '@components/DrinkingSessionWindow/DrinkSheet';
import ServingPad from '@components/DrinkingSessionWindow/ServingPad';
import type {ServingPadProps} from '@components/DrinkingSessionWindow/ServingPad';
import {getSessionEntries} from '@libs/SessionEntries';
import {getOwnRoundEntries, getSessionListItems} from '@libs/SessionRounds';
import variables from '@styles/variables';
import * as DS from '@userActions/DrinkingSession';
import * as SharedSessionOps from '@userActions/SharedSessionOps';
import CONST from '@src/CONST';
import type {
  DrinkingSession,
  DrinkingSessionList,
  SharedSession,
} from '@src/types/onyx';
import type {SessionEntry} from '@src/types/onyx/SessionEntries';

const UID = 'uid-A';
const JANA = 'uid-jana';
const START = Date.UTC(2023, 10, 14, 20, 0, 0);
const MINUTE = 60_000;
const DAY = 86_400_000;

jest.mock('@userActions/DrinkingSession', () => ({
  editSessionEntry: jest.fn(),
}));
jest.mock('@userActions/SharedSessionOps', () => ({
  editSharedEntry: jest.fn(),
}));

// Every session the app holds: where "Typed before" is read from.
let mockSessions: DrinkingSessionList | undefined;
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => mockSessions,
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'uid-A'}}}),
}));
jest.mock('@hooks/useAndroidBackButtonHandler', () => ({
  __esModule: true,
  default: () => {},
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
// The heights are kept: they are what the pad's own height is made of.
jest.mock('@hooks/useStyleUtils', () => ({
  __esModule: true,
  default: () =>
    new Proxy(
      {},
      {
        get: (_target, name) => (height: number) =>
          name === 'getHeight' ? {height} : {},
      },
    ),
}));
jest.mock('@hooks/useTheme', () => ({
  __esModule: true,
  default: () => ({text: '#000000', icon: '#000000'}),
}));
// The key plus its params, so an assertion can name the string shown without
// depending on the English copy.
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}));
// The pad's rise and the caret's blink are looks only.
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
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/TimeOfDayInput', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/ProfileImage', () => ({
  __esModule: true,
  default: () => null,
}));

type TouchableProps = {
  onPress?: () => void;
  testID?: string;
  accessibilityLabel?: string;
  accessibilityRole?: string;
  accessibilityState?: {selected?: boolean};
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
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
      accessibilityState,
      disabled,
      style,
      children,
    }: Omit<TouchableProps, 'accessibilityRole'>) => (
      <TouchableOpacity
        accessibilityRole="button"
        onPress={onPress}
        testID={testID}
        accessibilityLabel={accessibilityLabel}
        accessibilityState={accessibilityState}
        disabled={disabled}
        style={style}>
        {children}
      </TouchableOpacity>
    ),
  };
});
jest.mock('@components/Button', () => {
  const {Text, TouchableOpacity} = require('react-native') as {
    Text: React.ComponentType<{children?: React.ReactNode}>;
    TouchableOpacity: React.ComponentType<TouchableProps>;
  };
  return {
    __esModule: true,
    default: ({
      text,
      onPress,
      isDisabled,
      testID,
    }: {
      text: string;
      onPress: () => void;
      isDisabled?: boolean;
      testID?: string;
    }) => (
      <TouchableOpacity
        accessibilityRole="button"
        onPress={onPress}
        disabled={isDisabled}
        testID={testID}>
        <Text>{text}</Text>
      </TouchableOpacity>
    ),
  };
});

// What the modal hears besides the sheet's own buttons: back or Escape, and a
// tap outside. Closed, it is gone at once, unless a test lets it slide away.
const mockModal = {
  goBack: () => {},
  pressOutside: () => {},
  isSlidingAway: false,
  finishHiding: () => {},
};
jest.mock('@components/Modal', () => ({
  __esModule: true,
  default: ({
    isVisible,
    onClose,
    onBackdropPress,
    onModalHide,
    children,
  }: {
    isVisible: boolean;
    onClose: () => void;
    onBackdropPress?: () => void;
    onModalHide?: () => void;
    children: React.ReactNode;
  }) => {
    mockModal.goBack = onClose;
    mockModal.pressOutside = onBackdropPress ?? onClose;
    mockModal.finishHiding = () => {
      mockModal.isSlidingAway = false;
      onModalHide?.();
    };
    return isVisible || mockModal.isSlidingAway ? children : null;
  },
}));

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

function session(
  entries: Record<string, SessionEntry>,
  ongoing = true,
): DrinkingSession {
  return {
    id: 'session-1',
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    start_time: START,
    end_time: START,
    blackout: false,
    note: '',
    timezone: 'Europe/Prague',
    type: CONST.SESSION.TYPES.LIVE,
    ongoing,
    entries,
  };
}

function sharedSession(entries: Record<string, SessionEntry>): SharedSession {
  const status = CONST.SESSION.MEMBER_STATUS.ACTIVE;
  return {
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    start_time: START,
    end_time: START,
    timezone: 'Europe/Prague',
    visibility: CONST.SESSION.VISIBILITY.FRIENDS,
    ongoing: true,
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

type SheetState = {
  /** The drinks in the sheet: the user's own, or a round's */
  drinks: Record<string, SessionEntry>;

  isVisible: boolean;
  isShared: boolean;

  /** Whether the session still runs */
  isLive: boolean;
};

const onClose = jest.fn();
let sheet: SheetState = {
  drinks: {},
  isVisible: false,
  isShared: false,
  isLive: true,
};

function getSheet() {
  const current = session(sheet.drinks, sheet.isLive);
  const entries = getSessionEntries(current);
  const item = getSessionListItems(entries).at(0);
  const round = item?.kind === 'round' ? item.round : undefined;
  return (
    <DrinkSheet
      isVisible={sheet.isVisible}
      entries={round ? getOwnRoundEntries(round, UID) : entries}
      round={round}
      session={current}
      sharedSession={sheet.isShared ? sharedSession(sheet.drinks) : undefined}
      userID={UID}
      onHandOn={() => {}}
      onClose={() => {
        onClose();
        // eslint-disable-next-line @typescript-eslint/no-use-before-define -- the two draw each other
        updateSheet({isVisible: false});
      }}
      onRemove={() => {}}
    />
  );
}

/** Draws the sheet over something else, as the app does after a change. */
function updateSheet(changes: Partial<SheetState>) {
  sheet = {...sheet, ...changes};
  screen.rerender(getSheet());
}

function changeDrink(id: string, fields: Partial<SessionEntry>) {
  updateSheet({
    drinks: {...sheet.drinks, [id]: {...sheet.drinks[id], ...fields}},
  });
}

function removeDrink(id: string) {
  const {[id]: removed, ...drinks} = sheet.drinks;
  updateSheet({drinks});
}

function openSheet(
  overrides: Partial<SessionEntry> = {},
  others: Record<string, SessionEntry> = {},
  isShared = false,
) {
  sheet = {
    drinks: {one: drinkEntry(overrides), ...others},
    isVisible: true,
    isShared,
    isLive: true,
  };
  render(getSheet());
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

const CUSTOM = 'drink-sheet-serving-custom';
const SAVE = 'drink-sheet-serving-save';
const CANCEL = 'drink-sheet-serving-cancel';
const SELECTED_STRENGTH = 'drink-sheet-strength-value-selected';

function getState(testID: string) {
  return screen.getByTestId(testID).props.accessibilityState as
    {selected?: boolean; disabled?: boolean} | undefined;
}
const isSelected = (testID: string) => !!getState(testID)?.selected;
const isDisabled = (testID: string) => !!getState(testID)?.disabled;
const isEditorOpen = () => !!screen.queryByTestId('drink-serving-editor');
const isPadOpen = () => !!screen.queryByTestId('serving-pad');
const getHeight = (testID: string) => {
  const element = screen.queryByTestId(testID);
  return element
    ? StyleSheet.flatten(element.props.style as StyleProp<ViewStyle>).height
    : undefined;
};
/** What differs in height from pad to pad; no `row` where it has none. */
const getPadHeights = () => ({
  row: getHeight('serving-pad-typed-before'),
  key: getHeight('serving-pad-key-5'),
});
const TYPED_BEFORE = 'liveSessionScreen.typedBefore';
const getSlots = () =>
  screen
    .getAllByTestId(/^drink-sheet-serving-/)
    .map(slot => slot.props.testID as string);
const strengthShown = (abv: number) =>
  screen.queryByText(
    `liveSessionScreen.servingStrength:${JSON.stringify({ml: 500, abv})}`,
  );

beforeEach(() => {
  jest.clearAllMocks();
  mockSessions = undefined;
  mockModal.isSlidingAway = false;
  // A write reaches the sheet at once, as it does in the app.
  jest
    .mocked(DS.editSessionEntry)
    .mockImplementation((_sessionID, id, fields) => changeDrink(id, fields));
});

describe('the serving row of a drink sheet', () => {
  const FIVE_SLOTS = [
    'drink-sheet-serving-0',
    'drink-sheet-serving-1',
    'drink-sheet-serving-2',
    'drink-sheet-serving-3',
    CUSTOM,
  ];

  it('has four presets and a slot for anything else', () => {
    openSheet();
    expect(getSlots()).toEqual(FIVE_SLOTS);
    expect(getSlots().filter(isSelected)).toEqual(['drink-sheet-serving-0']);
    expect(screen.getByText('liveSessionScreen.customServing')).toBeTruthy();
    expect(
      screen.getByText('liveSessionScreen.customServingUnits'),
    ).toBeTruthy();
    expect(
      screen.getByLabelText('liveSessionScreen.customServingLabel'),
    ).toBeTruthy();
  });

  it('shows a serving that is no preset in that slot, until a preset is picked', () => {
    openSheet({volume_ml: 450, abv: 0.044});
    expect(getSlots()).toEqual(FIVE_SLOTS);
    expect(getSlots().filter(isSelected)).toEqual([CUSTOM]);
    expect(
      screen.getByLabelText(
        `liveSessionScreen.customServingValueLabel:${JSON.stringify({ml: 450, abv: 4.4})}`,
      ),
    ).toBeTruthy();
    expect(screen.queryByText('liveSessionScreen.customServing')).toBeNull();

    press('drink-sheet-serving-1');
    expect(DS.editSessionEntry).toHaveBeenCalledTimes(1);
    expect(DS.editSessionEntry).toHaveBeenCalledWith('session-1', 'one', {
      volume_ml: 400,
      abv: 0.05,
    });
    expect(getSlots()).toEqual(FIVE_SLOTS);
    expect(getSlots().filter(isSelected)).toEqual(['drink-sheet-serving-1']);
    expect(screen.getByText('liveSessionScreen.customServing')).toBeTruthy();
  });

  it('writes nothing for the preset the drink is on', () => {
    openSheet();
    press('drink-sheet-serving-0');
    expect(DS.editSessionEntry).not.toHaveBeenCalled();
  });
});

describe('the serving editor of a drink sheet', () => {
  it('has the sheet to itself, and gives it back', () => {
    openSheet();
    const others = [
      'drink-sheet-serving-0',
      'drink-sheet-when-0',
      'drink-sheet-count-1',
      'drink-sheet-remove',
      'drink-sheet-done',
    ];
    press(CUSTOM);
    expect(isEditorOpen()).toBe(true);
    for (const testID of others) {
      expect(screen.queryByTestId(testID)).toBeNull();
    }
    expect(screen.getByLabelText('common.close')).toBeTruthy();

    press(CANCEL);
    expect(isEditorOpen()).toBe(false);
    for (const testID of others) {
      expect(screen.getByTestId(testID)).toBeTruthy();
    }
  });

  describe('in a shared session', () => {
    const roundOfJana = {author_uid: JANA, round_id: 'round-1'};

    it.each<{
      what: string;
      drink: Partial<SessionEntry>;
      others: Record<string, SessionEntry>;
      testIDs: string[];
    }>([
      {
        what: 'a round, with the choice between two own drinks in it',
        drink: roundOfJana,
        others: {
          two: drinkEntry(roundOfJana),
          forJana: drinkEntry({...roundOfJana, target_uid: JANA}),
        },
        testIDs: ['round-section', 'drink-sheet-picker', 'drink-sheet-decline'],
      },
      {
        what: 'who logged the drink, and the way to say no to it',
        drink: {author_uid: JANA},
        others: {},
        testIDs: ['drink-logged-by', 'drink-sheet-decline'],
      },
      {
        what: 'the way to give the drink to the table',
        drink: {},
        others: {},
        testIDs: ['drink-sheet-give'],
      },
    ])('hides $what', ({drink, others, testIDs}) => {
      openSheet(drink, others, true);
      const shown = () => testIDs.filter(id => !!screen.queryByTestId(id));
      expect(shown()).toEqual(testIDs);
      press(CUSTOM);
      expect(isEditorOpen()).toBe(true);
      expect(shown()).toEqual([]);
      press(CANCEL);
      expect(shown()).toEqual(testIDs);
    });
  });

  it('opens on the strength of the drink, selected', () => {
    openSheet({volume_ml: 450, abv: 0.044});
    press(CUSTOM);
    expect(isPadOpen()).toBe(true);
    expect(screen.getByTestId(SELECTED_STRENGTH)).toHaveTextContent('4.4');
    expect(screen.queryByTestId('drink-sheet-size-value-selected')).toBeNull();
  });

  it('writes a step once, with both fields', () => {
    openSheet({key: 'strong_shot'});
    press(CUSTOM);
    press('drink-sheet-strength-less');
    expect(DS.editSessionEntry).not.toHaveBeenCalled();

    press(SAVE);
    expect(DS.editSessionEntry).toHaveBeenCalledTimes(1);
    expect(DS.editSessionEntry).toHaveBeenCalledWith('session-1', 'one', {
      volume_ml: 40,
      abv: 0.35,
    });
    expect(isEditorOpen()).toBe(false);
  });

  it('writes a value that is still being typed', () => {
    openSheet();
    press(CUSTOM);
    type('4.4');
    press(SAVE);
    expect(DS.editSessionEntry).toHaveBeenCalledTimes(1);
    expect(DS.editSessionEntry).toHaveBeenCalledWith('session-1', 'one', {
      volume_ml: 500,
      abv: 0.044,
    });
    expect(isSelected(CUSTOM)).toBe(true);
    expect(strengthShown(4.4)).toBeTruthy();
  });

  it('sets the size with the pad moved to its field', () => {
    openSheet();
    press(CUSTOM);
    press('drink-sheet-size-value');
    type('450');
    press(SAVE);
    expect(DS.editSessionEntry).toHaveBeenCalledWith('session-1', 'one', {
      volume_ml: 450,
      abv: 0.05,
    });
  });

  it('keeps the steppers once the pad is done with', () => {
    openSheet();
    press(CUSTOM);
    type('4.4');
    press('serving-pad-done');
    expect(isPadOpen()).toBe(false);
    expect(strengthShown(4.4)).toBeTruthy();

    press('drink-sheet-strength-value');
    expect(isPadOpen()).toBe(true);
    press('drink-sheet-strength-value');
    expect(isPadOpen()).toBe(false);
    expect(isEditorOpen()).toBe(true);
  });

  it('writes nothing on Cancel, nor on Save when nothing changed', () => {
    openSheet();
    press(CUSTOM);
    type('4.4');
    press(CANCEL);
    expect(isSelected('drink-sheet-serving-0')).toBe(true);

    press(CUSTOM);
    expect(screen.getByTestId(SELECTED_STRENGTH)).toHaveTextContent('5');
    press(SAVE);
    expect(isEditorOpen()).toBe(false);

    press(CUSTOM);
    type('5');
    press(SAVE);
    expect(isEditorOpen()).toBe(false);
    expect(DS.editSessionEntry).not.toHaveBeenCalled();
  });

  it('saves nothing out of range, nor while the field is empty', () => {
    openSheet();
    press(CUSTOM);
    type('99');
    expect(screen.getByTestId('serving-pad-dimension')).toHaveTextContent(
      `liveSessionScreen.strengthRange:${JSON.stringify({min: 0, max: 96})}`,
    );
    expect(isDisabled(SAVE)).toBe(true);
    press(SAVE);
    type('<<');
    expect(isDisabled(SAVE)).toBe(true);
    press(SAVE);
    expect(isEditorOpen()).toBe(true);
    expect(DS.editSessionEntry).not.toHaveBeenCalled();

    type('6');
    expect(isDisabled(SAVE)).toBe(false);
  });

  describe('the values typed before', () => {
    const getChips = () =>
      screen
        .queryAllByTestId(/^serving-pad-typed-\d/)
        .map(chip => chip.props.testID as string);
    const lastWeek = (...servings: Array<Partial<SessionEntry>>) => {
      const entries = servings.map((serving, index) => [
        `last-${index}`,
        drinkEntry({ts: START - 7 * DAY + index * MINUTE, ...serving}),
      ]);
      mockSessions = {
        lastWeek: {
          ...session(
            Object.fromEntries(entries) as Record<string, SessionEntry>,
          ),
          id: 'lastWeek',
        },
      };
    };

    it('leave out what the drink has', () => {
      lastWeek({abv: 0.044}, {abv: 0.052});
      openSheet({abv: 0.044});
      press(CUSTOM);
      expect(getChips()).toEqual(['serving-pad-typed-0.052']);
      press('serving-pad-typed-0.052');
      expect(isPadOpen()).toBe(true);
      press(SAVE);
      expect(DS.editSessionEntry).toHaveBeenCalledWith('session-1', 'one', {
        volume_ml: 500,
        abv: 0.052,
      });
    });

    // The row would push the steppers from under the finger.
    it('don’t show up once the drink’s own value is stepped or typed away', () => {
      openSheet({abv: 0.044});
      press(CUSTOM);
      expect(getChips()).toEqual([]);
      press('drink-sheet-strength-more');
      expect(screen.getByTestId(SELECTED_STRENGTH)).toHaveTextContent('4.5');
      expect(getChips()).toEqual([]);
      type('6');
      expect(getChips()).toEqual([]);
    });

    it('don’t go once one of them is on screen', () => {
      lastWeek({abv: 0.052}, {volume_ml: 450, abv: 0.05});
      openSheet();
      press(CUSTOM);
      const chips = ['serving-pad-typed-0.052'];
      expect(getChips()).toEqual(chips);
      press(chips[0]);
      expect(getChips()).toEqual(chips);
      type('5.2');
      expect(getChips()).toEqual(chips);

      // The size has a list of its own, and the strength keeps its own.
      press('drink-sheet-size-value');
      expect(getChips()).toEqual(['serving-pad-typed-450']);
      press('drink-sheet-strength-value');
      expect(getChips()).toEqual(chips);
    });

    it('stay as they were when the drink and the history change', () => {
      lastWeek({abv: 0.052});
      openSheet();
      press(CUSTOM);
      const chips = ['serving-pad-typed-0.052'];
      expect(getChips()).toEqual(chips);

      // Read now, the list would be 6.3 and 4.4, and the size would have one.
      lastWeek({abv: 0.044});
      changeDrink('one', {volume_ml: 450, abv: 0.063});
      expect(getChips()).toEqual(chips);
      press('drink-sheet-size-value');
      expect(getChips()).toEqual([]);
      press('drink-sheet-strength-value');
      expect(getChips()).toEqual(chips);
    });

    it.each([
      {has: 'strength', last: {abv: 0.044}, chip: 'serving-pad-typed-0.044'},
      {has: 'size', last: {volume_ml: 450}, chip: 'serving-pad-typed-450'},
    ])(
      'keep their place on both fields when only the $has has any',
      ({has, last, chip}) => {
        lastWeek(last);
        openSheet();
        press(CUSTOM);
        const other = has === 'size' ? 'strength' : 'size';
        // Once around, so that each field is come to from the other.
        for (const field of ['size', 'strength', 'size']) {
          press(`drink-sheet-${field}-value`);
          expect(getPadHeights()).toEqual({row: 40, key: 44});
          expect(getChips()).toEqual(field === other ? [] : [chip]);
          expect(!!screen.queryByText(TYPED_BEFORE)).toBe(field !== other);
        }
      },
    );

    it('have no place when neither field has any', () => {
      lastWeek({});
      openSheet();
      press(CUSTOM);
      expect(getPadHeights()).toEqual({row: undefined, key: 44});
      press('drink-sheet-size-value');
      expect(getPadHeights()).toEqual({row: undefined, key: 44});
    });

    it('are read again the next time', () => {
      openSheet({abv: 0.044});
      press(CUSTOM);
      type('6');
      press(SAVE);
      changeDrink('two', drinkEntry({ts: START - MINUTE, abv: 0.044}));
      press(CUSTOM);
      expect(getChips()).toEqual(['serving-pad-typed-0.044']);
    });
  });

  describe('leaving it', () => {
    it('goes back one level at a time', () => {
      openSheet();
      press(CUSTOM);
      type('4.4');

      act(() => mockModal.goBack());
      expect(isPadOpen()).toBe(false);
      expect(isEditorOpen()).toBe(true);
      act(() => mockModal.goBack());
      expect(isEditorOpen()).toBe(false);
      expect(onClose).not.toHaveBeenCalled();
      act(() => mockModal.goBack());
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(DS.editSessionEntry).not.toHaveBeenCalled();
    });

    it.each([
      ['a tap outside', () => act(() => mockModal.pressOutside())],
      [
        'the close button',
        () => fireEvent.press(screen.getByLabelText('common.close')),
      ],
    ])('closes the sheet on %s, and drops the draft', (_name, closeSheet) => {
      openSheet();
      press(CUSTOM);
      type('4.4');
      closeSheet();
      expect(onClose).toHaveBeenCalledTimes(1);

      updateSheet({isVisible: true});
      expect(isEditorOpen()).toBe(false);
      expect(isSelected('drink-sheet-serving-0')).toBe(true);
      expect(DS.editSessionEntry).not.toHaveBeenCalled();
    });
  });

  it('stays on the second drink of a round while the sheet slides away', () => {
    const round = {round_id: 'round-1'};
    openSheet(round, {
      two: drinkEntry({...round, ts: START + MINUTE, abv: 0.044}),
    });
    press('drink-sheet-pick-1');
    press(CUSTOM);
    mockModal.isSlidingAway = true;
    act(() => mockModal.pressOutside());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId(SELECTED_STRENGTH)).toHaveTextContent('4.4');

    act(() => mockModal.finishHiding());
    updateSheet({isVisible: true});
    expect(isEditorOpen()).toBe(false);
    expect(isSelected('drink-sheet-pick-0')).toBe(true);
  });

  describe('for a drink the user logged for someone else', () => {
    const forJana = {target_uid: JANA};

    it('saves it as the shared session’s, from the row and from the editor', () => {
      openSheet(forJana, {}, true);
      press('drink-sheet-serving-1');
      expect(SharedSessionOps.editSharedEntry).toHaveBeenLastCalledWith(
        'session-1',
        'one',
        {volume_ml: 400, abv: 0.05},
      );

      press(CUSTOM);
      type('4.4');
      press(SAVE);
      expect(isEditorOpen()).toBe(false);
      expect(SharedSessionOps.editSharedEntry).toHaveBeenCalledTimes(2);
      expect(SharedSessionOps.editSharedEntry).toHaveBeenLastCalledWith(
        'session-1',
        'one',
        {volume_ml: 500, abv: 0.044},
      );
      expect(DS.editSessionEntry).not.toHaveBeenCalled();
    });

    it('closes once the session has ended and the drink can’t be changed', () => {
      openSheet(forJana, {}, true);
      press(CUSTOM);
      updateSheet({isLive: false});
      expect(isEditorOpen()).toBe(false);
      expect(screen.queryByTestId(CUSTOM)).toBeNull();
      expect(screen.getByTestId('drink-sheet-done')).toBeTruthy();

      // Nothing of the editor is left for back to leave first.
      act(() => mockModal.goBack());
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('stays on the person picked in a round while the sheet slides away', () => {
      const round = {round_id: 'round-1'};
      openSheet(
        round,
        {two: drinkEntry({...round, ...forJana, abv: 0.044})},
        true,
      );
      press(`round-person-${JANA}`);
      press(CUSTOM);
      mockModal.isSlidingAway = true;
      act(() => mockModal.pressOutside());
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId(SELECTED_STRENGTH)).toHaveTextContent('4.4');

      act(() => mockModal.finishHiding());
      updateSheet({isVisible: true});
      press(CUSTOM);
      expect(screen.getByTestId(SELECTED_STRENGTH)).toHaveTextContent('5');
    });
  });

  describe('when the drink changes elsewhere', () => {
    it('keeps the draft, and saves it over the change', () => {
      openSheet();
      press(CUSTOM);
      changeDrink('one', {volume_ml: 400, abv: 0.07});
      expect(screen.getByTestId(SELECTED_STRENGTH)).toHaveTextContent('5');

      type('4.4');
      press(SAVE);
      expect(DS.editSessionEntry).toHaveBeenCalledTimes(1);
      expect(DS.editSessionEntry).toHaveBeenCalledWith('session-1', 'one', {
        volume_ml: 500,
        abv: 0.044,
      });
    });

    it('leaves the change alone when nothing was set here', () => {
      openSheet();
      press(CUSTOM);
      changeDrink('one', {volume_ml: 400, abv: 0.07});
      press('drink-sheet-strength-more');
      press('drink-sheet-strength-less');
      press(SAVE);
      expect(isEditorOpen()).toBe(false);
      expect(DS.editSessionEntry).not.toHaveBeenCalled();
    });

    it('writes nothing when both came to the same serving', () => {
      openSheet();
      press(CUSTOM);
      changeDrink('one', {volume_ml: 500, abv: 0.044});
      type('4.4');
      press(SAVE);
      expect(isEditorOpen()).toBe(false);
      expect(DS.editSessionEntry).not.toHaveBeenCalled();
    });

    it('goes with a drink that is removed', () => {
      openSheet();
      press(CUSTOM);
      removeDrink('one');
      expect(isEditorOpen()).toBe(false);

      // The way an undo on the other device brings it back.
      changeDrink('one', drinkEntry());
      expect(screen.getByTestId(CUSTOM)).toBeTruthy();
      expect(isEditorOpen()).toBe(false);
      expect(DS.editSessionEntry).not.toHaveBeenCalled();
    });

    it('is not passed on to another drink of the round', () => {
      openSheet({}, {two: drinkEntry({ts: START + MINUTE})});
      press(CUSTOM);
      // A drink that now sorts ahead of it doesn't take its place.
      changeDrink('two', {ts: START - MINUTE});
      expect(isEditorOpen()).toBe(true);

      removeDrink('one');
      expect(isEditorOpen()).toBe(false);
      expect(screen.getByTestId(CUSTOM)).toBeTruthy();
    });
  });
});

describe('the place of the values typed before', () => {
  const renderPad = (props: Partial<ServingPadProps>) =>
    render(
      <ServingPad
        drinkKey="beer"
        dimension="ml"
        isOutOfRange={false}
        decimalMark="."
        typedBefore={[]}
        onKey={() => {}}
        onPickValue={() => {}}
        onDone={() => {}}
        // eslint-disable-next-line react/jsx-props-no-spreading -- what a test is about
        {...props}
      />,
    );

  // Nothing moves there: the pad floats and grows upward.
  it('is not kept on the Add tab', () => {
    renderPad({tabHeight: 700});
    expect(getPadHeights()).toEqual({row: undefined, key: 44});
    renderPad({tabHeight: 700, typedBefore: [450]});
    expect(getPadHeights()).toEqual({row: 40, key: 44});
  });

  it('is not kept where the row doesn’t fit', () => {
    const inFlowLayout = {hasRoomForTypedBefore: false, keyHeight: 42};
    renderPad({inFlowLayout, shouldReserveTypedBefore: true});
    expect(getPadHeights()).toEqual({row: undefined, key: 42});
  });
});

describe('how much of the pad fits in the sheet', () => {
  const NO_INSETS = {top: 0, bottom: 0};
  const getLayout = (windowHeight: number) =>
    getServingEditorPadLayout(
      getServingEditorMaxHeight(windowHeight, NO_INSETS),
    );
  const ALL = {hasRoomForTypedBefore: true, keyHeight: 44};
  const WITHOUT_TYPED_BEFORE = {hasRoomForTypedBefore: false, keyHeight: 44};

  it('grows first, then drops the values typed before, then lowers the keys', () => {
    // How high the editor is without the values typed before: 516, unless the
    // phone's text is so large that the drink's name is higher than the close
    // button. With them it is 48 more.
    const height = 480 + Math.max(36, variables.lineHeightXXXLarge);
    expect(getServingEditorPadLayout(height + 48)).toEqual(ALL);
    expect(getServingEditorPadLayout(height + 47)).toEqual(
      WITHOUT_TYPED_BEFORE,
    );
    expect(getServingEditorPadLayout(height)).toEqual(WITHOUT_TYPED_BEFORE);
    expect(getServingEditorPadLayout(height - 1).keyHeight).toBe(43);
    expect(getServingEditorPadLayout(height - 96).keyHeight).toBe(40);
  });

  it('has all of it at 360 by 640, and the full keys at 320 by 568', () => {
    expect(getLayout(812)).toEqual(ALL);
    expect(getLayout(640)).toEqual(ALL);
    expect(getLayout(568)).toEqual(WITHOUT_TYPED_BEFORE);
  });

  it('never grows under the status bar', () => {
    // Besides that, the modal pads the sheet by 16 on top, and as much at the
    // bottom where the phone has nothing of its own there.
    expect(getServingEditorMaxHeight(568, NO_INSETS)).toBe(536);
    expect(getServingEditorMaxHeight(568, {top: 20, bottom: 0})).toBe(516);
    expect(getServingEditorMaxHeight(812, {top: 47, bottom: 30})).toBe(728);
  });
});
