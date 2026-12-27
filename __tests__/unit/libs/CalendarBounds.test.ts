import {getLastCalendarDay, getTrackingStartDay} from '@libs/CalendarBounds';
import type {DrinkingSession, DrinkingSessionList} from '@src/types/onyx';

/**
 * 10:30 UTC is 15 June from Los Angeles to Auckland, 16 June on Kiritimati and
 * still 14 June in Pago Pago.
 */
const NOW = Date.parse('2026-06-15T10:30:00Z');
const TODAY = new Date(2026, 5, 15).getTime();

const EAST = 'Pacific/Kiritimati';
const WEST = 'Pacific/Pago_Pago';

function session(
  start: string,
  timezone: string,
  more?: Partial<DrinkingSession>,
): DrinkingSession {
  return {start_time: Date.parse(start), timezone, ...more} as DrinkingSession;
}

const list = (...sessions: DrinkingSession[]): DrinkingSessionList =>
  Object.fromEntries(sessions.map((one, index) => [`s${index}`, one]));

/** What a partial echo from the server leaves behind. */
const WITHOUT_START = {ongoing: false} as unknown as DrinkingSession;

beforeEach(() => {
  jest.useFakeTimers({now: NOW});
});

afterEach(() => {
  jest.useRealTimers();
});

describe('getLastCalendarDay', () => {
  it('is today when no session is later', () => {
    expect(getLastCalendarDay(TODAY, undefined, undefined, 0)).toBe(
      '2026-06-15',
    );
    expect(getLastCalendarDay(TODAY, null, undefined, 0)).toBe('2026-06-15');
    expect(
      getLastCalendarDay(
        TODAY,
        list(
          session('2026-06-15T10:15:00Z', WEST),
          session('2026-06-15T10:15:00Z', 'UTC'),
          session('2026-05-31T10:15:00Z', EAST),
        ),
        undefined,
        0,
      ),
    ).toBe('2026-06-15');
  });

  it('is the later day a session has begun on further east', () => {
    expect(
      getLastCalendarDay(
        TODAY,
        list(
          session('2026-06-15T10:15:00Z', EAST),
          session('2026-06-15T10:20:00Z', WEST),
        ),
        undefined,
        0,
      ),
    ).toBe('2026-06-16');
  });

  it("isn't moved by a session that hasn't begun", () => {
    expect(
      getLastCalendarDay(
        TODAY,
        list(
          session('2026-06-15T10:45:00Z', EAST),
          session('2026-06-20T10:00:00Z', 'UTC'),
        ),
        undefined,
        0,
      ),
    ).toBe('2026-06-15');
  });

  it("follows the running session, which the list doesn't have yet", () => {
    expect(
      getLastCalendarDay(
        TODAY,
        {},
        session('2026-06-15T10:15:00Z', EAST, {ongoing: true}),
        0,
      ),
    ).toBe('2026-06-16');
  });

  it('passes over a session without a start', () => {
    const later = session('2026-06-15T10:15:00Z', EAST);
    expect(getLastCalendarDay(TODAY, list(WITHOUT_START), undefined, 0)).toBe(
      '2026-06-15',
    );
    expect(
      getLastCalendarDay(TODAY, list(WITHOUT_START, later), undefined, 0),
    ).toBe('2026-06-16');
    expect(getLastCalendarDay(TODAY, list(later), WITHOUT_START, 0)).toBe(
      '2026-06-16',
    );
  });
});

describe('getTrackingStartDay', () => {
  // 1 March on every device from Los Angeles to Auckland.
  const FIRST = '2026-03-01T10:15:00Z';
  const firstAt = Date.parse(FIRST);
  const newer = session('2026-04-01T10:15:00Z', WEST);

  it("doesn't know without a session", () => {
    expect(getTrackingStartDay(undefined, undefined, 0)).toBeUndefined();
    expect(getTrackingStartDay(undefined, {}, 0)).toBeUndefined();
  });

  it("is the account's when no older session is on the device", () => {
    expect(getTrackingStartDay(firstAt, undefined, 0)).toBe('2026-03-01');
    expect(getTrackingStartDay(firstAt, list(newer), 0)).toBe('2026-03-01');
  });

  it("is the first session's own day when that's earlier", () => {
    expect(
      getTrackingStartDay(firstAt, list(newer, session(FIRST, WEST)), 0),
    ).toBe('2026-02-28');
    expect(getTrackingStartDay(firstAt, list(session(FIRST, EAST)), 0)).toBe(
      '2026-03-01',
    );
  });

  it("is the first session's own day when the account has none", () => {
    expect(
      getTrackingStartDay(undefined, list(newer, session(FIRST, EAST)), 0),
    ).toBe('2026-03-02');
  });

  it('passes over a session without a start', () => {
    expect(
      getTrackingStartDay(undefined, list(WITHOUT_START), 0),
    ).toBeUndefined();
    expect(
      getTrackingStartDay(
        firstAt,
        list(WITHOUT_START, session(FIRST, WEST)),
        0,
      ),
    ).toBe('2026-02-28');
  });
});
