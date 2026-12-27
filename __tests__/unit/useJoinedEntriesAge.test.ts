/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * How old the others' numbers are, and when that is said: they're muted at once,
 * but words that come and go within a second would only flash.
 */
import {act, renderHook} from '@testing-library/react-native';
import useJoinedEntriesAge, {PATIENCE_MS} from '@hooks/useJoinedEntriesAge';

const READ_AT = 1_700_000_000_000;

let mockReadAt: number | undefined;
jest.mock('react-native-onyx', () => ({
  __esModule: true,
  useOnyx: (
    _key: string,
    {selector}: {selector: (read: unknown) => unknown},
  ) => [selector({as_of: mockReadAt})],
}));
let mockIsOffline = false;
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: mockIsOffline}),
}));
let mockIsOnScreen = true;
jest.mock('@hooks/useIsOnScreen', () => ({
  __esModule: true,
  default: () => mockIsOnScreen,
}));
let mockIsCurrent = false;
let mockHasFailed = false;
const mockListeners = new Set<() => void>();
jest.mock('@libs/JoinedEntriesReads', () => ({
  isCurrent: () => mockIsCurrent,
  hasFailed: () => mockHasFailed,
  subscribe: (listener: () => void) => {
    mockListeners.add(listener);
    return () => mockListeners.delete(listener);
  },
}));

/** A read came back. */
const answer = (kind: 'ok' | 'failed') =>
  act(() => {
    mockIsCurrent = kind === 'ok';
    mockHasFailed = kind === 'failed';
    mockListeners.forEach(listener => listener());
  });
const wait = (ms: number) =>
  act(() => {
    jest.advanceTimersByTime(ms);
  });

const open = (hasLoaded?: boolean) => {
  const {result, rerender, unmount} = renderHook(() =>
    useJoinedEntriesAge('j1', hasLoaded),
  );
  return {
    age: () => result.current,
    setOffline: (isOffline: boolean) => {
      mockIsOffline = isOffline;
      if (isOffline) {
        // As `JoinedEntriesReads` does on its own
        mockIsCurrent = false;
        mockHasFailed = false;
      }
      rerender({});
    },
    setOnScreen: (isOnScreen: boolean) => {
      mockIsOnScreen = isOnScreen;
      rerender({});
    },
    unmount,
  };
};

const UNSAID = {isCurrent: false, asOf: READ_AT, statedAsOf: undefined};
const SAID = {isCurrent: false, asOf: READ_AT, statedAsOf: READ_AT};
const CURRENT = {isCurrent: true, asOf: undefined, statedAsOf: undefined};

beforeEach(() => {
  jest.useFakeTimers();
  mockReadAt = READ_AT;
  mockIsOffline = false;
  mockIsOnScreen = true;
  mockIsCurrent = false;
  mockHasFailed = false;
});
afterEach(() => {
  jest.useRealTimers();
});

it('says nothing while the first read comes back in time', () => {
  const {age} = open();
  expect(age()).toEqual(UNSAID);
  wait(PATIENCE_MS - 1);
  expect(age()).toEqual(UNSAID);
  answer('ok');
  expect(age()).toEqual(CURRENT);
  wait(PATIENCE_MS);
  expect(age()).toEqual(CURRENT);
});

it('says so once a read takes long, until it is in', () => {
  const {age} = open();
  wait(PATIENCE_MS);
  expect(age()).toEqual(SAID);
  answer('ok');
  expect(age()).toEqual(CURRENT);
});

it('says so at once when a read failed', () => {
  const {age} = open();
  answer('failed');
  expect(age()).toEqual(SAID);
});

it('says so at once offline, and until the first read after it', () => {
  mockIsCurrent = true;
  const {age, setOffline} = open();
  expect(age()).toEqual(CURRENT);
  setOffline(true);
  expect(age()).toEqual(SAID);
  // Back online the words stay where they are, not gone and here again.
  setOffline(false);
  expect(age()).toEqual(SAID);
  answer('ok');
  expect(age()).toEqual(CURRENT);
});

it('waits anew the next time', () => {
  const {age} = open();
  answer('failed');
  answer('ok');
  act(() => {
    mockIsCurrent = false;
    mockListeners.forEach(listener => listener());
  });
  expect(age()).toEqual(UNSAID);
});

it('waits from when the user looks again, not from when they looked away', () => {
  mockIsCurrent = true;
  const {age, setOnScreen} = open();
  // The phone is locked, and everything has stopped being current.
  act(() => {
    mockIsCurrent = false;
    mockListeners.forEach(listener => listener());
  });
  setOnScreen(false);
  expect(age()).toEqual(UNSAID);
  wait(10 * PATIENCE_MS);
  expect(age()).toEqual(UNSAID);

  setOnScreen(true);
  expect(age()).toEqual(UNSAID);
  wait(PATIENCE_MS - 1);
  expect(age()).toEqual(UNSAID);
  wait(1);
  expect(age()).toEqual(SAID);
});

describe('what has no age', () => {
  const NO_TIME = {isCurrent: false, asOf: null};

  it('is no more current for it, and that is said as soon as any other', () => {
    mockReadAt = undefined;
    const {age, setOffline} = open();
    expect(age()).toEqual({...NO_TIME, statedAsOf: undefined});
    wait(PATIENCE_MS);
    expect(age()).toEqual({...NO_TIME, statedAsOf: null});
    mockReadAt = READ_AT;
    answer('ok');
    expect(age()).toEqual(CURRENT);
    setOffline(true);
    expect(age()).toEqual(SAID);
  });

  it('is what the feed had, whatever was read of the link before', () => {
    mockIsCurrent = true;
    const {age} = open(false);
    expect(age()).toEqual({...NO_TIME, statedAsOf: undefined});
    answer('failed');
    expect(age()).toEqual({...NO_TIME, statedAsOf: null});
  });

  it('is what the device no longer has, since the user left the link', () => {
    mockIsCurrent = true;
    mockReadAt = undefined;
    expect(open().age()).toEqual({...NO_TIME, statedAsOf: undefined});
  });
});

it('waits from when their tab comes into sight', () => {
  let isInSight = false;
  const {result, rerender} = renderHook(() =>
    useJoinedEntriesAge('j1', true, isInSight),
  );
  wait(10 * PATIENCE_MS);
  expect(result.current).toEqual(UNSAID);
  isInSight = true;
  rerender({});
  wait(PATIENCE_MS - 1);
  expect(result.current).toEqual(UNSAID);
  wait(1);
  expect(result.current).toEqual(SAID);
});

it('is nothing to say without a link', () => {
  const {result} = renderHook(() => useJoinedEntriesAge(undefined));
  wait(PATIENCE_MS);
  expect(result.current).toEqual({...CURRENT, isCurrent: false});
});
