/**
 * The night in the picture of the day boundary: which night it is, what its two
 * days hold at each hour, and where its sessions are on the track, which begins
 * at 18:00 (docs/day-boundary.md).
 */
import {
  getNight,
  getNightPreview,
} from '@components/DayBoundary/getNightPreview';
import type {NightPreview} from '@components/DayBoundary/getNightPreview';
import {sessionsToDayMarking} from '@libs/DataHandling';
import {PALETTES} from '@libs/SessionColorPalettes';
import CONST from '@src/CONST';
import type {
  DrinkingSession,
  DrinkingSessionList,
  Preferences,
} from '@src/types/onyx';
import type {DayStartHour} from '@src/types/onyx/Preferences';

const PREFERENCES: Preferences = {
  first_day_of_week: 'Monday',
  units_to_colors: {yellow: 5, orange: 10},
  drinks_to_units: {
    small_beer: 0.5,
    beer: 1,
    cocktail: 1.5,
    other: 3,
    strong_shot: 1,
    weak_shot: 0.5,
    wine: 1,
  },
};
const {green, yellow, orange} = PALETTES.classic;
const ALCOHOL_FREE = {color: green, isAlcoholFree: true};

/** The UTC instant of a time in December 2026, in Prague unless said otherwise. */
const at = (day: number, hours: number, minutes = 0, hoursAhead = 1) =>
  Date.UTC(2026, 11, day, hours - hoursAhead, minutes);

const session = (
  start: number,
  end: number | undefined,
  beers: number,
  own: Partial<DrinkingSession> = {},
): DrinkingSession => ({
  start_time: start,
  end_time: end,
  timezone: 'Europe/Prague',
  type: CONST.SESSION.TYPES.LIVE,
  drinks: {[start]: {beer: beers}},
  ...own,
});

/** Friday 11 December, and a session after its midnight. */
const FRIDAY = {
  evening: session(at(11, 20, 30), at(11, 23, 40), 5),
  night: session(at(12, 1, 30), at(12, 3), 2),
};

const preview = (
  sessions: DrinkingSessionList | undefined,
  hour: DayStartHour,
): NightPreview => getNightPreview(getNight(sessions), hour, PREFERENCES);

const unitsOf = ({left, right}: NightPreview) => [left.units, right.units];
const barOf = ({bars}: NightPreview, id: string) =>
  bars.find(({sessionId}) => sessionId === id);

describe('the user’s own night', () => {
  it('has each session on its date at midnight', () => {
    const {left, right, bars} = preview(FRIDAY, 0);
    expect(left).toMatchObject({day: '2026-12-11', units: 5});
    expect(right).toMatchObject({day: '2026-12-12', units: 2});
    expect(left.marking.color).toBe(yellow);
    expect(bars.map(({sessionId, side}) => [sessionId, side])).toEqual([
      ['evening', 'left'],
      ['night', 'right'],
    ]);
  });

  it('is one evening from the proposed hour on', () => {
    const {left, right, bars} = preview(FRIDAY, 6);
    expect(left).toMatchObject({day: '2026-12-11', units: 7});
    expect(left.marking.color).toBe(orange);
    expect(right).toEqual({day: '2026-12-12', units: 0, marking: ALCOHOL_FREE});
    expect(bars.map(({side}) => side)).toEqual(['left', 'left']);
  });

  it('looks like the calendar’s tile', () => {
    const {left} = preview(FRIDAY, 6);
    expect({units: left.units, marking: left.marking}).toEqual(
      sessionsToDayMarking([FRIDAY.evening, FRIDAY.night], PREFERENCES),
    );
  });

  it('is drawn from 18:00', () => {
    const night = preview(FRIDAY, 0);
    expect(barOf(night, 'evening')?.start).toBeCloseTo(2.5);
    expect(barOf(night, 'evening')?.end).toBeCloseTo(5 + 40 / 60);
    expect(barOf(night, 'night')?.start).toBeCloseTo(7.5);
    expect(barOf(night, 'night')?.end).toBeCloseTo(9);
  });

  it('is the latest one that the proposed hour changes', () => {
    const sessions = {
      ...FRIDAY,
      older: session(at(5, 0, 30), at(5, 2), 1),
      // On Sunday evening, which no hour moves.
      newer: session(at(13, 20), at(13, 22), 1),
      // At 06:30, which only a later hour than the proposed one moves.
      morning: session(at(14, 6, 30), at(14, 7), 1),
    };
    [0, 6, 7, 12].forEach(hour => {
      const {left, right} = preview(sessions, hour as DayStartHour);
      expect([left.day, right.day]).toEqual(['2026-12-11', '2026-12-12']);
    });
  });

  it('counts what a late hour brings from the day after', () => {
    const sessions = {...FRIDAY, sunday: session(at(13, 8), at(13, 9), 4)};
    expect(unitsOf(preview(sessions, 6))).toEqual([7, 0]);
    const late = preview(sessions, 9);
    expect(unitsOf(late)).toEqual([7, 4]);
    // It's past the picture's right edge.
    expect(barOf(late, 'sunday')).toBeUndefined();
  });

  it('lets go of what an hour takes to the day before', () => {
    const sessions = {...FRIDAY, thursday: session(at(11, 2), at(11, 4), 1)};
    expect(unitsOf(preview(sessions, 0))).toEqual([6, 2]);
    expect(unitsOf(preview(sessions, 6))).toEqual([7, 0]);
    expect(barOf(preview(sessions, 0), 'thursday')).toBeUndefined();
  });

  it('cuts a session off at the edges of the picture', () => {
    const sessions = {
      ...FRIDAY,
      afternoon: session(at(11, 16), at(11, 19), 1),
      lunch: session(at(11, 13), at(11, 15), 1),
      nextAfternoon: session(at(12, 17), at(12, 20), 1),
    };
    const night = preview(sessions, 6);
    expect(barOf(night, 'afternoon')).toMatchObject({start: 0, end: 1});
    expect(barOf(night, 'lunch')).toBeUndefined();
    expect(barOf(night, 'nextAfternoon')).toMatchObject({
      start: 23,
      end: 24,
      side: 'right',
    });
    expect(unitsOf(night)).toEqual([9, 1]);
  });

  it('has a running session where it started', () => {
    const sessions = {
      now: session(at(12, 1), undefined, 1, {ongoing: true}),
    };
    expect(barOf(preview(sessions, 6), 'now')).toEqual({
      sessionId: 'now',
      start: 7,
      end: 7,
      side: 'left',
    });
  });

  it('skips a session without a start', () => {
    const broken = {ongoing: true} as unknown as DrinkingSession;
    expect(unitsOf(preview({...FRIDAY, broken}, 6))).toEqual([7, 0]);
  });
});

describe('a session that the line cuts', () => {
  it('stays whole on the day it started', () => {
    const before = preview(FRIDAY, 2);
    expect(unitsOf(before)).toEqual([7, 0]);
    expect(before.bars.filter(({sessionId}) => sessionId === 'night')).toEqual([
      expect.objectContaining({side: 'left', end: 9}),
    ]);
  });

  it('is on the next day when it starts at that hour or later', () => {
    expect(barOf(preview(FRIDAY, 1), 'night')?.side).toBe('right');
  });
});

describe('a session entered by date', () => {
  const sessions = {
    ...FRIDAY,
    entered: session(at(12, 0, 1), at(12, 0, 2), 4, {
      type: CONST.SESSION.TYPES.EDIT,
    }),
  };

  it('counts on its date at every hour', () => {
    expect(unitsOf(preview(sessions, 0))).toEqual([5, 6]);
    expect(unitsOf(preview(sessions, 6))).toEqual([7, 4]);
  });

  it('has no place on the track', () => {
    expect(barOf(preview(sessions, 0), 'entered')).toBeUndefined();
    expect(preview(sessions, 6).bars).toHaveLength(2);
  });

  it('does not make a night of its own', () => {
    expect(getNight({entered: sessions.entered}).isSample).toBe(true);
  });
});

describe('a session in another timezone than the device’s', () => {
  // The tests run in UTC, where these are at 01:30 and 06:30.
  const sessions = {
    evening: session(at(11, 20, 30, -5), at(11, 23, 30, -5), 3, {
      timezone: 'America/New_York',
    }),
    night: session(at(12, 1, 30, -5), at(12, 2, 30, -5), 1, {
      timezone: 'America/New_York',
    }),
  };

  it('goes by its own clock', () => {
    const night = preview(sessions, 0);
    expect([night.left.day, night.right.day]).toEqual([
      '2026-12-11',
      '2026-12-12',
    ]);
    expect(unitsOf(night)).toEqual([3, 1]);
    expect(barOf(night, 'evening')).toMatchObject({start: 2.5, end: 5.5});
    expect(barOf(night, 'night')).toMatchObject({start: 7.5, end: 8.5});
    expect(unitsOf(preview(sessions, 6))).toEqual([4, 0]);
  });
});

describe('a night on which the clocks change in Prague', () => {
  it('goes by what they showed when they went forward', () => {
    // From 01:30 to 03:30, one hour later.
    const sessions = {
      night: session(
        Date.UTC(2026, 2, 29, 0, 30),
        Date.UTC(2026, 2, 29, 1, 30),
        2,
      ),
    };
    const night = preview(sessions, 6);
    expect([night.left.day, night.right.day]).toEqual([
      '2026-03-28',
      '2026-03-29',
    ]);
    expect(unitsOf(night)).toEqual([2, 0]);
    expect(barOf(night, 'night')).toMatchObject({start: 7.5, end: 9.5});
    // 03:30 was the first half past after 01:30, so 2 comes between them.
    expect(barOf(preview(sessions, 2), 'night')?.side).toBe('left');
    expect(barOf(preview(sessions, 1), 'night')?.side).toBe('right');
  });

  it('goes by what they showed when they went back', () => {
    const sessions = {
      // From 01:30 to the second 02:30, two hours later.
      evening: session(
        Date.UTC(2026, 9, 24, 23, 30),
        Date.UTC(2026, 9, 25, 1, 30),
        2,
      ),
      // From the first 02:50 to the second 02:10, twenty minutes later.
      night: session(
        Date.UTC(2026, 9, 25, 0, 50),
        Date.UTC(2026, 9, 25, 1, 10),
        1,
      ),
    };
    const night = preview(sessions, 6);
    expect([night.left.day, night.right.day]).toEqual([
      '2026-10-24',
      '2026-10-25',
    ]);
    expect(unitsOf(night)).toEqual([3, 0]);
    expect(barOf(night, 'evening')).toMatchObject({start: 7.5, end: 8.5});
    // It never runs backwards.
    const bar = barOf(night, 'night');
    expect(bar?.start).toBeCloseTo(8 + 50 / 60);
    expect(bar?.end).toBe(bar?.start);
    expect(unitsOf(preview(sessions, 2))).toEqual([2, 1]);
  });
});

describe('without a session that moves', () => {
  it.each([
    ['nothing yet', undefined],
    ['no sessions', {}],
    ['only evenings', {evening: FRIDAY.evening}],
  ])('shows the sample night: %s', (_, sessions) => {
    const night = getNight(sessions);
    expect(night.isSample).toBe(true);
    expect(unitsOf(getNightPreview(night, 0, PREFERENCES))).toEqual([5, 2]);
    expect(unitsOf(getNightPreview(night, 6, PREFERENCES))).toEqual([7, 0]);
  });

  it('draws it with the user’s own colours', () => {
    const night = getNight(undefined);
    const own = {
      ...PREFERENCES,
      units_to_colors: {yellow: 1, orange: 6},
      session_color_palette: {...PALETTES.classic, orange: '#123456'},
    };
    const {left, bars} = getNightPreview(night, 0, own);
    expect(left.marking.color).toBe('#123456');
    expect(bars.map(({start}) => start)).toEqual([2.5, 7.5]);
  });
});
