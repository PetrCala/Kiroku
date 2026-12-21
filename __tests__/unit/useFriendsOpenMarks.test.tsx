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
import useFriendsOpenOnArrival from '@hooks/useFriendsOpenOnArrival';
import useFriendsOpenRows, {FIRST_SCREEN_ROWS} from '@hooks/useFriendsOpenRows';
import type {ProfileList} from '@src/types/onyx';

const mockMark = jest.fn<void, [string]>();
const mockSetAttributes = jest.fn<void, [Record<string, unknown>]>();
const mockStart = jest.fn<void, [string]>();
const mockEnd = jest.fn<void, []>();
jest.mock('@libs/FriendsOpenMetrics', () => ({
  __esModule: true,
  default: {
    start: (source: string) => mockStart(source),
    end: () => mockEnd(),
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
      result.current.settleAvatar('a');
    });
    expect(marks()).toEqual(['rows_committed']);
    act(() => {
      result.current.settleAvatar('b');
    });
    // `c` has no photo, so there is nothing to wait for.
    expect(marks()).toEqual(['rows_committed', 'avatars_loaded']);
  });

  it('hands rows one callback that never changes, so a render adds no work', () => {
    const {result, rerender} = renderHook(
      (props: RowsProps) => useFriendsOpenRows(props),
      {initialProps: rowsProps()},
    );
    const first = result.current.settleAvatar;
    rerender(rowsProps({isLoading: true, profileList: {}}));
    rerender(rowsProps({totalUsers: 4}));
    expect(result.current.settleAvatar).toBe(first);
  });

  it('knows which rows are the first screenful', () => {
    expect(FIRST_SCREEN_ROWS).toBe(10);
  });

  it('stamps rows and avatars again for a repeat open of the mounted list', () => {
    const {result} = renderHook(() => useFriendsOpenRows(rowsProps()));
    act(() => {
      result.current.settleAvatar('a');
      result.current.settleAvatar('b');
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
  friendCount: 2,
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

  it('reports nothing while the list has no friends', () => {
    renderHook(() => useFriendsOpenGate(gate({friendCount: 0})));
    expect(attributes()).toEqual([]);
  });

  it('reports once the friends arrive, so the empty render does not stick', () => {
    const {rerender} = renderHook(
      (props: GateProps) => useFriendsOpenGate(props),
      {initialProps: gate({friendCount: 0})},
    );
    expect(attributes()).toEqual([]);
    rerender(gate({friendCount: 2, hasSavedList: true}));
    expect(attributes()).toEqual([
      {saved_list: 'yes'},
      {released_by: 'saved_list'},
    ]);
  });

  it('stamps a read as it starts and as it settles', () => {
    const {result} = renderHook(() => useFriendsOpenGate(gate()));
    const endRead = result.current.traceRead();
    expect(marks()).toEqual(['request_start']);
    endRead();
    expect(marks()).toEqual(['request_start', 'request_end']);
  });

  it('does not count a read that is discarded offline', () => {
    const {result} = renderHook(() =>
      useFriendsOpenGate(gate({isOffline: true})),
    );
    const endRead = result.current.traceRead();
    endRead();
    expect(marks()).toEqual([]);
  });

  it('hands the read tracer out unchanged, so it never re-runs a read effect', () => {
    const {result, rerender} = renderHook(
      (props: GateProps) => useFriendsOpenGate(props),
      {initialProps: gate()},
    );
    const first = result.current.traceRead;
    rerender(gate({isLoading: true, isOffline: true, friendCount: 5}));
    expect(result.current.traceRead).toBe(first);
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

describe('useFriendsOpenOnArrival', () => {
  type TabProps = {tab?: string};

  type Navigation = Parameters<typeof useFriendsOpenOnArrival>[0];
  let blurListeners: Array<() => void> = [];
  let isScreenFocused = true;
  const navigation: Navigation = {
    isFocused: () => isScreenFocused,
    addListener: (_type, listener) => {
      blurListeners.push(listener);
      return () => {
        blurListeners = blurListeners.filter(item => item !== listener);
      };
    },
  };

  beforeEach(() => {
    mockStart.mockClear();
    mockEnd.mockClear();
    blurListeners = [];
    isScreenFocused = true;
  });

  it('starts an open when the screen mounts focused', () => {
    renderHook(() => useFriendsOpenOnArrival(navigation, undefined));
    expect(mockStart).toHaveBeenCalledWith('deeplink');
  });

  it('starts nothing when the screen mounts behind another', () => {
    isScreenFocused = false;
    renderHook(() => useFriendsOpenOnArrival(navigation, undefined));
    expect(mockStart).not.toHaveBeenCalled();
  });

  it('does not start an open when the tab asked for is not the friend list', () => {
    renderHook(() => useFriendsOpenOnArrival(navigation, 'friendRequests'));
    expect(mockStart).not.toHaveBeenCalled();
  });

  it('starts a notification open when a friend list tab param arrives', () => {
    const {rerender} = renderHook<void, TabProps>(
      props => useFriendsOpenOnArrival(navigation, props.tab),
      {initialProps: {tab: undefined}},
    );
    mockStart.mockClear();
    rerender({tab: 'friendList'});
    expect(mockStart).toHaveBeenCalledWith('notification');
  });

  it('does not start an open when the param is cleared by a tab switch', () => {
    const {rerender} = renderHook<void, TabProps>(
      props => useFriendsOpenOnArrival(navigation, props.tab),
      {initialProps: {tab: 'friendList'}},
    );
    mockStart.mockClear();
    rerender({tab: undefined});
    expect(mockStart).not.toHaveBeenCalled();
  });

  it('ends the open on blur and does not start one when the screen comes back', () => {
    renderHook(() => useFriendsOpenOnArrival(navigation, undefined));
    mockStart.mockClear();
    act(() => {
      blurListeners.forEach(listener => listener());
    });
    expect(mockEnd).toHaveBeenCalledTimes(1);
    // Coming back from a screen pushed over the tab raises no event this hook
    // listens to: it is not an open.
    expect(mockStart).not.toHaveBeenCalled();
  });

  it('ends the open when the screen goes away', () => {
    const {unmount} = renderHook(() =>
      useFriendsOpenOnArrival(navigation, undefined),
    );
    mockEnd.mockClear();
    unmount();
    expect(mockEnd).toHaveBeenCalledTimes(1);
    expect(blurListeners).toEqual([]);
  });
});
