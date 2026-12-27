import {getLastSession} from '@libs/DrinkingSessionUtils';
import type {DrinkingSessionList} from '@src/types/onyx';

describe('getLastSession', () => {
  // What a device holds after the server closed a session it never knew.
  const partial = {ongoing: false, end_time: 1, auto_closed: true};

  test('skips a session without a start time, wherever it comes', () => {
    const sessions = {
      partial,
      older: {start_time: 10},
      newer: {start_time: 20},
      live: {start_time: 30, ongoing: true},
    } as unknown as DrinkingSessionList;

    expect(getLastSession(sessions, 0)?.sessionId).toBe('newer');
  });

  test('has no last session when only a partial one is held', () => {
    expect(
      getLastSession({partial} as unknown as DrinkingSessionList, 0),
    ).toBeUndefined();
  });

  test('is on the latest day, and on that day the latest to start', () => {
    const at = (start: string, type: 'live' | 'edit') => ({
      start_time: Date.parse(start),
      timezone: 'Europe/Prague',
      type,
    });
    // 01:30 in the night to Saturday, and an entry for Saturday
    const night = at('2026-12-19T00:30:00Z', 'live');
    const entry = at('2026-12-18T23:00:00Z', 'edit');
    const evening = at('2026-12-18T19:00:00Z', 'live');
    const last = (sessions: Record<string, unknown>, hour: 0 | 6) =>
      getLastSession(sessions as DrinkingSessionList, hour)?.sessionId;

    expect(last({night, entry, evening, partial}, 0)).toBe('night');
    expect(last({night, entry, evening, partial}, 6)).toBe('entry');
    expect(last({entry, night}, 6)).toBe('entry');
    expect(last({evening, night}, 6)).toBe('night');
    expect(last({night, evening}, 6)).toBe('night');
  });
});
