/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
import {act, renderHook} from '@testing-library/react-native';
import {endOfDay} from 'date-fns';
import useOverviewTabData from '@hooks/useStatistics/useOverviewTabData';

jest.mock('@libs/Visibility', () => ({
  __esModule: true,
  default: {onVisibilityChange: () => () => undefined},
}));
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => undefined,
}));
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => undefined,
}));
jest.mock('@hooks/useStatistics/useDrinkEvents', () => {
  const events: never[] = [];
  return {__esModule: true, default: () => ({events, isLoading: false})};
});
let mockRange: unknown;
jest.mock('@hooks/useStatsContext', () => ({
  __esModule: true,
  default: () => ({range: mockRange, comparisonRange: null}),
}));

beforeEach(() => {
  jest.useFakeTimers({now: new Date(2026, 11, 24, 15)});
});

afterEach(() => {
  jest.useRealTimers();
});

describe('useOverviewTabData', () => {
  it('counts the new day from midnight on, in a range that goes past it', () => {
    mockRange = {
      preset: 'Custom',
      start: new Date(2026, 11, 1),
      end: endOfDay(new Date(2026, 11, 31)),
    };
    const {result, unmount} = renderHook(() => useOverviewTabData());
    expect(result.current.current.elapsedDays).toBe(24);

    const passUntil = (time: Date) =>
      act(() => {
        jest.advanceTimersByTime(time.getTime() - Date.now());
      });
    passUntil(new Date(2026, 11, 24, 23, 59, 59));
    expect(result.current.current.elapsedDays).toBe(24);
    passUntil(new Date(2026, 11, 25, 0, 0, 1));
    expect(result.current.current.elapsedDays).toBe(25);
    passUntil(new Date(2026, 11, 26, 0, 0, 1));
    expect(result.current.current.elapsedDays).toBe(26);
    unmount();
  });
});
