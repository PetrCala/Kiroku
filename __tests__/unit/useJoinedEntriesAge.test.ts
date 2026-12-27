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

const open = () => {
  const {result, rerender, unmount} = renderHook(() =>
    useJoinedEntriesAge('j1'),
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

it('has nothing to say of what was never read, or without its time', () => {
  mockReadAt = undefined;
  const {age} = open();
  wait(PATIENCE_MS);
  expect(age()).toEqual({...UNSAID, asOf: undefined});
});
