/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape, and attribute names are snake_case */
/* eslint-disable @typescript-eslint/no-require-imports, global-require -- jest mock factories require their deps lazily */

/**
 * The marks the friend list hands to the `friends_open` trace.
 *
 * `useFriendsOpenRows` stamps the placeholders, the first real rows and the
 * first screenful of avatars. `useFriendsOpenGate` says what let the list out
 * of its loading state. Both only talk to FriendsOpenMetrics, which is mocked
 * here, so these tests read the calls it gets.
 */
import {act, renderHook} from '@testing-library/react-native';
import useFriendsOpenGate from '@hooks/useFriendsOpenGate';
import useFriendsOpenRows from '@hooks/useFriendsOpenRows';
import type {ProfileList} from '@src/types/onyx';

const mockMark = jest.fn<void, [string]>();
const mockSetAttributes = jest.fn<void, [Record<string, unknown>]>();
jest.mock('@libs/FriendsOpenMetrics', () => ({
  __esModule: true,
  default: {
    start: jest.fn(),
    end: jest.fn(),
    mark: (name: string) => mockMark(name),
    setAttributes: (details: Record<string, unknown>) =>
      mockSetAttributes(details),
  },
}));

let mockIsFocused = true;
let mockFocusListeners = new Set<() => void>();
jest.mock('@react-navigation/native', () => {
  const {useEffect, useState} = require('react') as {
    useEffect: (effect: () => void | (() => void), deps?: unknown[]) => void;
    useState: <T>(initial: T) => [T, (value: T) => void];
  };
  function useIsFocused(): boolean {
    const [focused, setFocused] = useState(mockIsFocused);
    useEffect(() => {
      const listener = () => setFocused(mockIsFocused);
      mockFocusListeners.add(listener);
      return () => {
        mockFocusListeners.delete(listener);
      };
    }, []);
    return focused;
  }
  // Runs the callback while the screen is focused, and again when it changes.
  function useFocusEffect(callback: () => void | (() => void)): void {
    const focused = useIsFocused();
    useEffect(() => (focused ? callback() : undefined), [focused, callback]);
  }
  return {__esModule: true, useIsFocused, useFocusEffect};
});

const marks = () => mockMark.mock.calls.map(([name]) => name);
const attributes = () =>
  mockSetAttributes.mock.calls.map(([details]) => details);

beforeEach(() => {
  mockMark.mockClear();
  mockSetAttributes.mockClear();
  mockIsFocused = true;
  mockFocusListeners = new Set();
});

type RowsProps = Parameters<typeof useFriendsOpenRows>[0];

const PROFILES: ProfileList = {
  a: {display_name: 'A', photo_url: 'https://example.com/a.jpg'},
  b: {display_name: 'B', photo_url: 'https://example.com/b.jpg'},
  c: {display_name: 'C', photo_url: ''},
};

function rowsProps(overrides: Partial<RowsProps> = {}): RowsProps {
  return {
    isLoading: false,
    displayedUserIDs: ['a', 'b', 'c'],
    profileList: PROFILES,
    totalUsers: 3,
    ...overrides,
  };
}

describe('useFriendsOpenRows', () => {
  it('stamps the placeholders while the list is held back, and no rows', () => {
    renderHook(() =>
      useFriendsOpenRows(rowsProps({isLoading: true, profileList: {}})),
    );
    expect(marks()).toEqual(['skeleton_committed']);
  });

  it('stamps the rows once the list is out, and the friend count', () => {
    renderHook(() => useFriendsOpenRows(rowsProps()));
    expect(marks()).toEqual(['rows_committed']);
    expect(attributes()).toContainEqual({friends: 3});
  });

  it('goes from placeholders to rows as the list loads', () => {
    const {rerender} = renderHook(
      (props: RowsProps) => useFriendsOpenRows(props),
      {
        initialProps: rowsProps({isLoading: true, profileList: {}}),
      },
    );
    rerender(rowsProps());
    expect(marks()).toEqual(['skeleton_committed', 'rows_committed']);
  });

  it('waits for rows that have a profile before it stamps them', () => {
    renderHook(() =>
      useFriendsOpenRows(rowsProps({profileList: {}, totalUsers: 3})),
    );
    expect(marks()).toEqual([]);
  });

  it('counts an empty friend list as done as soon as it shows', () => {
    renderHook(() =>
      useFriendsOpenRows(
        rowsProps({displayedUserIDs: [], profileList: {}, totalUsers: 0}),
      ),
    );
    expect(marks()).toEqual(['rows_committed', 'avatars_loaded']);
    expect(attributes()).toContainEqual({friends: 0});
  });

  it('stamps the avatars once every photo of the first screenful settled', () => {
    const {result} = renderHook(() => useFriendsOpenRows(rowsProps()));
    expect(marks()).toEqual(['rows_committed']);
    act(() => {
      result.current.settleAvatar('a', 0)?.();
    });
    expect(marks()).toEqual(['rows_committed']);
    act(() => {
      result.current.settleAvatar('b', 1)?.();
    });
    // `c` has no photo, so there is nothing to wait for.
    expect(marks()).toEqual(['rows_committed', 'avatars_loaded']);
  });

  it('does not ask rows below the first screenful to report', () => {
    const {result} = renderHook(() => useFriendsOpenRows(rowsProps()));
    expect(result.current.settleAvatar('a', 10)).toBeUndefined();
    expect(result.current.settleAvatar('a', 9)).toBeInstanceOf(Function);
  });

  it('stamps rows and avatars again for a repeat open of the mounted list', () => {
    const {result} = renderHook(() => useFriendsOpenRows(rowsProps()));
    act(() => {
      result.current.settleAvatar('a', 0)?.();
      result.current.settleAvatar('b', 1)?.();
    });
    mockMark.mockClear();

    // Leave and come back: the photos are loaded already, so nothing reports.
    act(() => {
      mockIsFocused = false;
      mockFocusListeners.forEach(listener => listener());
    });
    expect(marks()).toEqual([]);
    act(() => {
      mockIsFocused = true;
      mockFocusListeners.forEach(listener => listener());
    });
    expect(marks()).toEqual(['rows_committed', 'avatars_loaded']);
  });

  it('stamps nothing while the screen is not focused', () => {
    mockIsFocused = false;
    renderHook(() => useFriendsOpenRows(rowsProps()));
    expect(marks()).toEqual([]);
  });
});

type GateProps = Parameters<typeof useFriendsOpenGate>[0];

const gate = (overrides: Partial<GateProps> = {}): GateProps => ({
  isLoading: false,
  hasSavedList: false,
  isOffline: false,
  ...overrides,
});

describe('useFriendsOpenGate', () => {
  it('reports a saved list as the release when the list is not held', () => {
    renderHook(() => useFriendsOpenGate(gate({hasSavedList: true})));
    expect(attributes()).toEqual([
      {saved_list: 'yes'},
      {released_by: 'saved_list'},
    ]);
  });

  it('reports no release for a list that is held, only that nothing is saved', () => {
    renderHook(() => useFriendsOpenGate(gate({isLoading: true})));
    expect(attributes()).toEqual([{saved_list: 'none'}]);
  });

  it('reports "none" for a list that is open with nothing saved', () => {
    renderHook(() => useFriendsOpenGate(gate()));
    expect(attributes()).toEqual([{saved_list: 'none'}, {released_by: 'none'}]);
  });

  it('reports offline for a list that paints from saved profiles offline', () => {
    renderHook(() => useFriendsOpenGate(gate({isOffline: true})));
    expect(attributes()).toEqual([
      {saved_list: 'none'},
      {released_by: 'offline'},
    ]);
  });

  it('prefers the saved list to offline', () => {
    renderHook(() =>
      useFriendsOpenGate(gate({hasSavedList: true, isOffline: true})),
    );
    expect(attributes()).toContainEqual({released_by: 'saved_list'});
  });

  it('reports the read as the release when a held list is let go', () => {
    const {rerender} = renderHook(
      (props: GateProps) => useFriendsOpenGate(props),
      {initialProps: gate({isLoading: true})},
    );
    mockSetAttributes.mockClear();
    rerender(gate({hasSavedList: true}));
    expect(attributes()).toEqual([{released_by: 'fetch'}]);
  });

  it('reports offline when a held list is let go while offline', () => {
    const {rerender} = renderHook(
      (props: GateProps) => useFriendsOpenGate(props),
      {initialProps: gate({isLoading: true, isOffline: true})},
    );
    mockSetAttributes.mockClear();
    rerender(gate({isOffline: true}));
    expect(attributes()).toEqual([{released_by: 'offline'}]);
  });

  it('does not re-report on a later render', () => {
    const {rerender} = renderHook(
      (props: GateProps) => useFriendsOpenGate(props),
      {initialProps: gate({hasSavedList: true})},
    );
    mockSetAttributes.mockClear();
    rerender(gate({hasSavedList: true}));
    expect(attributes()).toEqual([]);
  });
});
