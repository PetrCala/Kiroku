/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
import {act, renderHook} from '@testing-library/react-native';
import useLastSession from '@hooks/useLastSession';
import type {DrinkingSession, DrinkingSessionList} from '@src/types/onyx';

let mockSessions: DrinkingSessionList = {};
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => mockSessions,
}));
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => undefined,
}));
const mockTranslate = (key: string) => key.split('.').at(-1);
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: mockTranslate}),
}));

beforeEach(() => {
  // Half a minute before midnight on this device
  jest.useFakeTimers({now: new Date(2026, 11, 15, 23, 59, 30)});
});

afterEach(() => {
  jest.useRealTimers();
});

describe('useLastSession', () => {
  it("has the session's own day, and moves on at midnight", () => {
    mockSessions = {
      s1: {
        // 00:30 on the 15th in Tokyo, still the 14th for most readers
        start_time: Date.parse('2026-12-15T00:30:00+09:00'),
        timezone: 'Asia/Tokyo',
      },
    };
    const {result} = renderHook(() => useLastSession());
    expect(result.current).toMatchObject({
      when: 'today',
      dateString: '2026-12-15',
    });

    act(() => {
      jest.advanceTimersByTime(60_000);
    });
    expect(result.current).toMatchObject({
      when: 'yesterday',
      dateString: '2026-12-15',
    });
  });

  it('skips half a session, which has no start yet', () => {
    mockSessions = {
      half: {timezone: 'Asia/Tokyo'} as DrinkingSession,
      s1: {
        start_time: Date.parse('2026-12-14T20:00:00+01:00'),
        timezone: 'Europe/Prague',
      },
    };
    const {result} = renderHook(() => useLastSession());
    expect(result.current).toMatchObject({
      sessionId: 's1',
      when: 'yesterday',
    });
  });
});
