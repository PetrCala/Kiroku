/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
import {act, renderHook} from '@testing-library/react-native';
import useSessionDescription from '@hooks/useSessionDescription';
import type {DrinkingSession} from '@src/types/onyx';

jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => undefined,
}));
const mockPatterns: Record<string, string> = {
  'sessionMenu.dayFormat': 'MMM d',
  'sessionMenu.dayWithYearFormat': 'MMM d, yyyy',
};
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (key: string) => mockPatterns[key] ?? key,
    preferredLocale: 'en',
  }),
}));

const HOUR = 60 * 60 * 1000;

const dayOf = (session: Partial<DrinkingSession>) =>
  renderHook(() => useSessionDescription(session as DrinkingSession)).result
    .current.day;

beforeEach(() => {
  // Half an hour before the new year on this device
  jest.useFakeTimers({now: new Date(2026, 11, 31, 23, 30)});
});

afterEach(() => {
  jest.useRealTimers();
});

describe('the day of a session in a few words', () => {
  it("leaves out the year while it's still that year for the reader", () => {
    // It's 2027 already where the session was.
    const {result} = renderHook(() =>
      useSessionDescription({
        start_time: Date.parse('2026-12-30T18:00:00+14:00'),
        timezone: 'Pacific/Kiritimati',
      }),
    );
    expect(result.current.day).toBe('Dec 30');

    act(() => {
      jest.advanceTimersByTime(HOUR);
    });
    expect(result.current.day).toBe('Dec 30, 2026');
  });

  it('is empty for half a session, with no start yet', () => {
    expect(dayOf({timezone: 'Europe/Prague'})).toBe('');
  });
});
