/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * What the live screen says of rounds in a joined session: whose a drink was or
 * who else got one, on its row and in its sheet, and the note when somebody
 * else's round lands. Every drink there is the user's own.
 */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import {AccessibilityInfo} from 'react-native';
import DrinkSheet from '@components/DrinkingSessionWindow/DrinkSheet';
import useShownPouredDrinks from '@components/DrinkingSessionWindow/useShownPouredDrinks';
import PouredDrinkNote from '@components/DrinkingSessionWindow/PouredDrinkNote';
import SessionListRow from '@components/DrinkingSessionWindow/SessionListRow';
import getPlatform from '@libs/getPlatform';
import {translate as mockTranslate} from '@libs/Localize';
import {getSessionEntries} from '@libs/SessionEntries';
import {getSessionListItems} from '@libs/SessionRounds';
import CONST from '@src/CONST';
import type {DrinkingSession, SessionEntry} from '@src/types/onyx';
import type SessionEntries from '@src/types/onyx/SessionEntries';

const UID = 'uid-me';
const KUBA = 'uid-kuba';
const JANA = 'uid-jana';
const TERKA = 'uid-terka';
const START = Date.UTC(2023, 10, 14, 20, 0, 0);

let mockLocale: 'en' | 'cs_cz' = 'en';
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (...args: [never]) => mockTranslate(mockLocale, ...args),
    preferredLocale: mockLocale,
  }),
}));
jest.mock('@userActions/DrinkingSession', () => ({
  editSessionEntry: jest.fn(),
}));
jest.mock('@userActions/SharedSessionOps', () => ({}));
jest.mock('@hooks/useJoinedSessionsEnabled', () => ({
  __esModule: true,
  default: () => true,
}));
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => ({}),
}));
let mockIsOnScreen = true;
jest.mock('@hooks/useIsOnScreen', () => ({
  __esModule: true,
  default: () => mockIsOnScreen,
}));
jest.mock('@libs/getPlatform', () => ({
  __esModule: true,
  default: jest.fn(() => 'web'),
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
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/ProfileImage', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/TimeOfDayInput', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkingSessionWindow/DrinkServingEditor', () => ({
  __esModule: true,
  default: () => null,
  getServingEditorMaxHeight: () => 0,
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

type PressableProps = {
  onPress?: () => void;
  testID?: string;
  accessibilityLabel?: string;
  children?: React.ReactNode;
};
jest.mock('@components/Pressable', () => {
  const {TouchableOpacity} = require('react-native') as {
    TouchableOpacity: React.ComponentType<
      PressableProps & {accessibilityRole?: string}
    >;
  };
  return {
    __esModule: true,
    PressableWithFeedback: ({
      onPress,
      testID,
      accessibilityLabel,
      children,
    }: PressableProps) => (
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
jest.mock('@components/Button', () => {
  const {Text, TouchableOpacity} = require('react-native') as {
    Text: React.ComponentType<{children?: React.ReactNode}>;
    TouchableOpacity: React.ComponentType<
      PressableProps & {accessibilityRole?: string}
    >;
  };
  return {
    __esModule: true,
    default: ({text, onPress, testID}: PressableProps & {text: string}) => (
      <TouchableOpacity
        accessibilityRole="button"
        onPress={onPress}
        testID={testID}>
        <Text>{text}</Text>
      </TouchableOpacity>
    ),
  };
});
// A gesture on an animated view. The label is what a swipe says it does.
jest.mock('@components/DrinkingSessionWindow/SwipeToRemoveRow', () => {
  const {TouchableOpacity} = require('react-native') as {
    TouchableOpacity: React.ComponentType<
      PressableProps & {accessibilityRole?: string}
    >;
  };
  return {
    __esModule: true,
    default: ({
      onPress,
      onRemove,
      removeLabel,
      accessibilityLabel,
      testID,
      children,
    }: PressableProps & {onRemove: () => void; removeLabel: string}) => (
      <>
        <TouchableOpacity
          accessibilityRole="button"
          onPress={onPress}
          testID={testID}
          accessibilityLabel={accessibilityLabel}>
          {children}
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="button"
          onPress={onRemove}
          accessibilityLabel={removeLabel}
        />
      </>
    ),
  };
});

const PROFILES = {
  member_profiles: {
    [KUBA]: {display_name: 'Kuba', photo_url: ''},
    [JANA]: {display_name: 'Jana', photo_url: ''},
    [TERKA]: {display_name: 'Terka', photo_url: ''},
  },
};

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

const poured = (by = KUBA, overrides: Partial<SessionEntry> = {}) =>
  drink({poured_by: by, round_id: 'their-round', ...overrides});

const ownRound = (...targets: string[]) =>
  drink({
    round_id: 'my-round',
    round_targets: Object.fromEntries(
      targets.map((target, index) => [`entry-${index}`, target]),
    ),
  });

function session(entries: SessionEntries): DrinkingSession {
  return {
    id: 'session',
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    start_time: START,
    end_time: START,
    timezone: 'Europe/Prague',
    ongoing: true,
    joined_id: 'link',
    entries,
  };
}

const press = (testID: string) => fireEvent.press(screen.getByTestId(testID));

beforeEach(() => {
  mockLocale = 'en';
  mockIsOnScreen = true;
  jest.mocked(getPlatform).mockReturnValue(CONST.PLATFORM.WEB);
});

describe('the row of a drink', () => {
  function renderRow(entry: SessionEntry, isEnabled = true) {
    const [item] = getSessionListItems(
      getSessionEntries(session({mine: entry})),
    );
    return render(
      <SessionListRow
        item={item}
        timezone="Europe/Prague"
        onItemPress={jest.fn()}
        onItemRemove={jest.fn()}
        roundProfiles={isEnabled ? PROFILES : undefined}
        userID={UID}
        isLive
        testIDPrefix="row"
      />,
    );
  }

  it('says who poured it, and that it isn’t the user’s to remove but to refuse', () => {
    renderRow(poured());
    expect(screen.getByText('from Kuba')).toBeTruthy();
    expect(screen.getByLabelText(/, from Kuba$/)).toBeTruthy();
    expect(screen.getByLabelText('Not mine')).toBeTruthy();
  });

  it('manages without a name', () => {
    renderRow(poured('uid-gone'));
    expect(screen.getByText('from someone')).toBeTruthy();
  });

  it.each([
    [[KUBA], 'Round for Kuba', 'Runda pro: Kuba'],
    [[KUBA, JANA], 'Round for Kuba and Jana', 'Runda pro: Kuba a Jana'],
    [
      [KUBA, JANA, TERKA],
      'Round for Kuba and 2 more',
      'Runda pro: Kuba a 2 další',
    ],
    [['uid-gone'], 'Round for 1 person', 'Runda pro: 1 člověk'],
  ])('says who else got one: %j', (targets, english, czech) => {
    const {unmount} = renderRow(ownRound(...targets));
    expect(screen.getByText(english)).toBeTruthy();
    expect(screen.getByLabelText('Remove')).toBeTruthy();
    unmount();
    mockLocale = 'cs_cz';
    renderRow(ownRound(...targets));
    expect(screen.getByText(czech)).toBeTruthy();
  });

  it('is a drink like any other when nobody else got it', () => {
    renderRow(ownRound());
    expect(screen.queryByTestId('details-row-mine')).toBeNull();
  });

  it('says none of it with joined sessions off', () => {
    const {unmount} = renderRow(poured(), false);
    expect(screen.queryByTestId('details-row-mine')).toBeNull();
    expect(screen.getByLabelText('Remove')).toBeTruthy();
    unmount();
    renderRow(ownRound(KUBA), false);
    expect(screen.queryByTestId('details-row-mine')).toBeNull();
  });
});

describe('the sheet of a drink', () => {
  const onRemove = jest.fn();
  const onRemoveJoinedRound = jest.fn();
  function renderSheet(entry: SessionEntry, isEnabled = true) {
    const ofDrink = session({mine: entry});
    return render(
      <DrinkSheet
        isVisible
        entries={getSessionEntries(ofDrink)}
        session={ofDrink}
        userID={UID}
        onClose={jest.fn()}
        onRemove={onRemove}
        roundProfiles={isEnabled ? PROFILES : undefined}
        onRemoveJoinedRound={onRemoveJoinedRound}
      />,
    );
  }

  beforeEach(() => {
    onRemove.mockClear();
    onRemoveJoinedRound.mockClear();
  });

  it('takes the user’s round back from everybody, or only their own drink', () => {
    renderSheet(ownRound(KUBA, JANA));
    expect(screen.getByTestId(`round-person-${KUBA}`)).toBeTruthy();
    expect(screen.getByTestId(`round-person-${JANA}`)).toBeTruthy();
    expect(screen.getByTestId(`round-person-${UID}`)).toBeTruthy();

    expect(screen.getByText('Take it back for everybody')).toBeTruthy();
    press('round-remove');
    expect(onRemoveJoinedRound).toHaveBeenCalledWith(
      expect.objectContaining({id: 'mine'}),
    );
    expect(onRemove).not.toHaveBeenCalled();

    expect(screen.getByText('Remove mine')).toBeTruthy();
    press('drink-sheet-remove');
    expect(onRemove).toHaveBeenCalledWith(
      expect.objectContaining({id: 'mine'}),
    );
  });

  it('says who logged a drink for the user, which they can refuse and change', () => {
    renderSheet(poured());
    expect(screen.getByTestId('drink-logged-by')).toHaveTextContent(
      'Logged by Kuba',
    );
    expect(screen.queryByTestId('round-remove')).toBeNull();
    expect(screen.getByTestId('drink-sheet-count-2')).toBeTruthy();
    expect(screen.getByText('Not mine')).toBeTruthy();
    press('drink-sheet-remove');
    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['an ordinary drink', drink(), true],
    ['a round that reached nobody', ownRound(), true],
    ['a round, with joined sessions off', ownRound(KUBA), false],
    ['a poured drink, with joined sessions off', poured(), false],
  ])('says nothing of a round for %s', (_name, entry, isEnabled) => {
    renderSheet(entry, isEnabled);
    expect(screen.queryByTestId('round-section')).toBeNull();
    expect(screen.queryByTestId('drink-logged-by')).toBeNull();
    expect(screen.queryByText('Not mine')).toBeNull();
  });
});

describe('the note about a drink from somebody else', () => {
  const onNotMine = jest.fn();
  const onShow = jest.fn();
  // The screen asks which drinks there are to tell of, as the session's does.
  function Note({
    entries,
    isVisible,
  }: {
    entries: SessionEntries;
    isVisible: boolean;
  }) {
    const {drinks, markSeen} = useShownPouredDrinks(
      session(entries),
      isVisible,
    );
    return (
      <PouredDrinkNote
        drinks={drinks}
        markSeen={markSeen}
        profiles={PROFILES}
        onNotMine={onNotMine}
        onShow={onShow}
      />
    );
  }
  const note = (entries: SessionEntries, isVisible = true) => (
    <Note entries={entries} isVisible={isVisible} />
  );
  const shown = () => screen.queryByTestId('poured-drink-note');

  beforeEach(() => {
    onNotMine.mockClear();
    onShow.mockClear();
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('names who and what, and hands the drink over as not the user’s', () => {
    const {rerender} = render(note({}));
    expect(shown()).toBeNull();
    rerender(note({a: poured()}));
    expect(shown()).toHaveTextContent('Kuba logged a beer for you', {
      exact: false,
    });
    expect(shown()?.props.accessibilityLiveRegion).toBe('polite');
    press('poured-drink-note-action');
    expect(onNotMine).toHaveBeenCalledWith(
      expect.objectContaining({entryId: 'a', pouredBy: KUBA}),
    );
    expect(onShow).not.toHaveBeenCalled();
    expect(shown()).toBeNull();
  });

  it('is one note for several, which leads to all of them', () => {
    const {rerender} = render(note({}));
    rerender(note({a: poured(), b: poured(KUBA, {count: 2})}));
    expect(shown()).toHaveTextContent('Kuba logged 3 drinks for you', {
      exact: false,
    });
    rerender(note({a: poured(), b: poured(JANA)}));
    expect(shown()).toHaveTextContent('Others logged 2 drinks for you', {
      exact: false,
    });
    press('poured-drink-note-action');
    expect(onShow).toHaveBeenCalledTimes(1);
    expect(onNotMine).not.toHaveBeenCalled();
    expect(shown()).toBeNull();
  });

  it('goes by itself, and waits while it can’t be seen', () => {
    const {rerender} = render(note({}));
    rerender(note({a: poured()}, false));
    act(() => jest.advanceTimersByTime(60_000));
    expect(shown()).toBeNull();
    mockIsOnScreen = false;
    rerender(note({a: poured()}));
    act(() => jest.advanceTimersByTime(60_000));
    mockIsOnScreen = true;
    rerender(note({a: poured()}));
    expect(shown()).toBeTruthy();
    act(() => jest.advanceTimersByTime(CONST.JOINED_SESSION.POURED_NOTE_MS));
    expect(shown()).toBeNull();
    // Told once.
    rerender(note({a: poured()}));
    expect(shown()).toBeNull();
  });

  it('is said out loud on iOS, which has no live regions, and stays for a screen reader', async () => {
    jest.mocked(getPlatform).mockReturnValue(CONST.PLATFORM.IOS);
    const announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => undefined);
    jest
      .spyOn(AccessibilityInfo, 'isScreenReaderEnabled')
      .mockResolvedValue(true);
    const {rerender} = render(note({}));
    rerender(note({a: poured()}));
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith('Kuba logged a beer for you');
    await act(async () => {
      await Promise.resolve();
    });
    act(() => jest.advanceTimersByTime(CONST.JOINED_SESSION.POURED_NOTE_MS));
    expect(shown()).toBeTruthy();
    act(() => jest.advanceTimersByTime(CONST.SESSION.UNDO_WINDOW_EXTENDED_MS));
    expect(shown()).toBeNull();
  });

  it('speaks Czech without declining a name', () => {
    mockLocale = 'cs_cz';
    const {rerender} = render(note({}));
    rerender(note({a: poured()}));
    expect(shown()).toHaveTextContent('Kuba vám zaznamenal/a: pivo', {
      exact: false,
    });
    rerender(note({a: poured(KUBA, {key: 'other'})}));
    expect(shown()).toHaveTextContent('Kuba vám zaznamenal/a 1 drink', {
      exact: false,
    });
  });
});
