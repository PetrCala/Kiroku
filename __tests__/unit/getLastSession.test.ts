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

    expect(getLastSession(sessions)?.sessionId).toBe('newer');
  });

  test('has no last session when only a partial one is held', () => {
    expect(
      getLastSession({partial} as unknown as DrinkingSessionList),
    ).toBeUndefined();
  });
});
