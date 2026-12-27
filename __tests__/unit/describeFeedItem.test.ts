import describeFeedItem from '@components/SessionFeed/describeFeedItem';
import type {SessionFeedItem} from '@libs/SessionFeed';
import type {DayStartHour} from '@src/types/onyx/Preferences';
import type {SelectedTimezone} from '@src/types/onyx/UserData';

/** 15 December 2026 on this device, as `useToday` gives it. */
const TODAY = new Date(2026, 11, 15).getTime();

const translate = ((key: string, params?: {count: number}) =>
  `${key.split('.').at(-1)}${params ? ` ${params.count}` : ''}`) as unknown as Parameters<
  typeof describeFeedItem
>[4];

const dayOf = (
  startTime: number | undefined,
  timezone: SelectedTimezone,
  dayStartHour: DayStartHour = 0,
) =>
  describeFeedItem(
    {
      ownerID: 'ann',
      sessionId: 's1',
      isOwn: false,
      session: {
        start_time: startTime,
        timezone,
        name: 'Advent market',
        type: 'live',
      },
    } as SessionFeedItem,
    undefined,
    dayStartHour,
    TODAY,
    translate,
  ).day;

describe('the day of a feed item', () => {
  it("is the session's own, whatever day that instant is for the reader", () => {
    // 00:30 on the 15th in Tokyo and the afternoon of the 14th in New York
    const instant = Date.UTC(2026, 11, 14, 15, 30);
    expect(dayOf(instant, 'Asia/Tokyo')).toBe('today');
    expect(dayOf(instant, 'Europe/Prague')).toBe('yesterday');
    expect(dayOf(instant, 'America/New_York')).toBe('yesterday');
  });

  it('counts days, not hours', () => {
    expect(dayOf(Date.UTC(2026, 11, 13, 22, 59), 'Europe/Prague')).toBe(
      'daysAgo 2',
    );
    expect(dayOf(Date.UTC(2026, 11, 13, 23, 0), 'Europe/Prague')).toBe(
      'yesterday',
    );
  });

  it('is today for a session already on tomorrow, further east', () => {
    expect(dayOf(Date.UTC(2026, 11, 15, 15, 30), 'Asia/Tokyo')).toBe('today');
  });

  it("goes by the hour the owner's day starts at", () => {
    // 01:30 on the 15th
    const instant = Date.UTC(2026, 11, 15, 0, 30);
    expect(dayOf(instant, 'Europe/Prague')).toBe('today');
    expect(dayOf(instant, 'Europe/Prague', 6)).toBe('yesterday');
    expect(dayOf(instant, 'Europe/Prague', 1)).toBe('today');
  });

  it('is empty for half a session, with no start yet', () => {
    expect(dayOf(undefined, 'Europe/Prague')).toBe('');
    expect(dayOf(undefined, 'Europe/Prague', 6)).toBe('');
  });
});
