/**
 * The web version, which waits for React Navigation to write its history entry.
 * The whole way, with a real browser, is in `e2e/web/tests/groups.spec.ts`.
 */
import type RunAfterHistoryUpdate from '@libs/Navigation/runAfterHistoryUpdate/types';

const mockStopListening = jest.fn();
let mockEmitState = () => {};
jest.mock('@navigation/navigationRef', () => ({
  // eslint-disable-next-line @typescript-eslint/naming-convention -- dictated by Node module shape
  __esModule: true,
  default: {
    addListener: (event: string, listener: () => void) => {
      expect(event).toBe('state');
      mockEmitState = listener;
      return mockStopListening;
    },
  },
}));

const {default: runAfterHistoryUpdate} = jest.requireActual<{
  default: RunAfterHistoryUpdate;
}>('../../../src/libs/Navigation/runAfterHistoryUpdate/index.ts');

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

it('runs once, after the navigation has reached the history', () => {
  const callback = jest.fn();
  runAfterHistoryUpdate(callback);
  jest.runAllTimers();
  expect(callback).not.toHaveBeenCalled();

  mockEmitState();
  expect(callback).not.toHaveBeenCalled();
  jest.runAllTimers();
  expect(callback).toHaveBeenCalledTimes(1);
  expect(mockStopListening).toHaveBeenCalledTimes(1);
});
