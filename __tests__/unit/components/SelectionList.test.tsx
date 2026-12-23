/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The list behind the language, theme and timezone screens: which row the
 * arrow keys and Enter act on, and what a search or a new selection does to it.
 */
import {
  act,
  fireEvent,
  render,
  screen,
  userEvent,
} from '@testing-library/react-native';
import React from 'react';
import SelectionList from '@components/SelectionList';
import RadioListItem from '@components/SelectionList/RadioListItem';
import CONST from '@src/CONST';

type Shortcut = {shortcutKey: string; modifiers: readonly string[]};

const mockShortcuts = new Map<string, (() => void) | undefined>();

jest.mock('@hooks/useKeyboardShortcut', () => ({
  __esModule: true,
  default: (
    shortcut: Shortcut,
    callback: () => void,
    config: {isActive?: boolean} = {},
  ) => {
    mockShortcuts.set(
      [...shortcut.modifiers, shortcut.shortcutKey].join('+'),
      config.isActive === false ? undefined : callback,
    );
  },
}));
jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual<Record<string, unknown>>(
    '@react-navigation/native',
  );
  const {useEffect} = jest.requireActual<typeof React>('react');
  return {
    ...actual,
    __esModule: true,
    useIsFocused: () => true,
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});
jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);
jest.mock('@libs/HapticFeedback', () => ({
  __esModule: true,
  default: {press: jest.fn(), longPress: jest.fn()},
}));
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key, preferredLocale: 'en'}),
}));

type Row = {text: string; keyForList: string; isSelected: boolean};

const rows = (names: string[], selected?: string): Row[] =>
  names.map(text => ({text, keyForList: text, isSelected: text === selected}));

const press = (shortcut: Shortcut) =>
  act(() =>
    mockShortcuts.get(
      [...shortcut.modifiers, shortcut.shortcutKey].join('+'),
    )?.(),
  );
const pressEnter = () => press(CONST.KEYBOARD_SHORTCUTS.ENTER);
const pressDown = () => press(CONST.KEYBOARD_SHORTCUTS.ARROW_DOWN);
const pressUp = () => press(CONST.KEYBOARD_SHORTCUTS.ARROW_UP);

const onSelectRow = jest.fn();
const picked = () =>
  onSelectRow.mock.calls.map(([item]: [Row]) => item.text).join(',');

const list = (data: Row[], isDisabled = false, search?: string) => (
  <SelectionList
    sections={[{data, isDisabled}]}
    ListItem={RadioListItem}
    onSelectRow={onSelectRow}
    initiallyFocusedOptionKey={data.find(row => row.isSelected)?.keyForList}
    headerMessage={search && !data.length ? 'Nothing found' : ''}
    textInputLabel={search === undefined ? undefined : 'Search'}
    textInputValue={search}
  />
);

beforeEach(() => {
  mockShortcuts.clear();
  onSelectRow.mockClear();
});

describe('SelectionList', () => {
  it('starts on the selected row', () => {
    render(list(rows(['a', 'b', 'c'], 'b')));
    pressEnter();
    expect(picked()).toBe('b');
  });

  it('starts on no row when none is selected', () => {
    render(list(rows(['a', 'b', 'c'])));
    pressEnter();
    expect(picked()).toBe('');
  });

  it('moves with the arrow keys and wraps around', () => {
    render(list(rows(['a', 'b', 'c'], 'b')));
    pressDown();
    pressEnter();
    pressDown();
    pressEnter();
    pressUp();
    pressEnter();
    expect(picked()).toBe('c,a,c');
  });

  it('selects a pressed row, but not on an Enter key press', () => {
    render(list(rows(['a', 'b', 'c'], 'b')));
    fireEvent.press(screen.getByLabelText('c'), {key: 'Enter'});
    expect(picked()).toBe('');
    fireEvent.press(screen.getByLabelText('c'));
    expect(picked()).toBe('c');
  });

  it('lets only the selected row of a disabled section be pressed', async () => {
    render(list(rows(['a', 'b', 'c'], 'b'), true));
    await userEvent.press(screen.getByLabelText('a'));
    expect(picked()).toBe('');
    await userEvent.press(screen.getByLabelText('b'));
    expect(picked()).toBe('b');
  });

  it('moves to the first match on a search and to no row once it is cleared', () => {
    const {rerender} = render(list(rows(['a', 'b', 'c'], 'c'), false, ''));
    rerender(list(rows(['b', 'c'], 'c'), false, 'x'));
    pressEnter();
    expect(picked()).toBe('b');
    rerender(list(rows(['a', 'b', 'c'], 'c'), false, ''));
    pressEnter();
    expect(picked()).toBe('b');
  });

  it('leaves the row once another one is selected', () => {
    const {rerender} = render(list(rows(['a', 'b', 'c'])));
    pressDown();
    rerender(list(rows(['a', 'b', 'c'], 'a')));
    pressEnter();
    expect(picked()).toBe('');
  });

  it('shows the message in place of the rows when nothing matches', () => {
    render(list([], false, 'zzz'));
    expect(screen.getByText('Nothing found')).toBeTruthy();
    expect(screen.queryByTestId('selection-list')).toBeNull();
    pressEnter();
    expect(picked()).toBe('');
  });

  it('shows the search field only when it has a label', () => {
    const {rerender} = render(list(rows(['a'])));
    expect(screen.queryByTestId('selection-list-text-input')).toBeNull();
    rerender(list(rows(['a']), false, ''));
    expect(screen.getByTestId('selection-list-text-input')).toBeTruthy();
  });
});
