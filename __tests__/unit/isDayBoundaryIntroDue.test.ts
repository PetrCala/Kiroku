/**
 * When the popup about the start of the day may come up (docs/day-boundary.md).
 * One test holds everything it takes; the others take one thing away each.
 */
import isDayBoundaryIntroDue from '@components/DayBoundary/isDayBoundaryIntroDue';
import type {DayBoundaryIntroConditions} from '@components/DayBoundary/isDayBoundaryIntroDue';
import CONST from '@src/CONST';
import type {Preferences} from '@src/types/onyx';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 14, 12);

const preferencesWith = (own: Partial<Preferences> = {}): Preferences => ({
  first_day_of_week: 'Monday',
  units_to_colors: {yellow: 5, orange: 10},
  drinks_to_units: {
    small_beer: 0.5,
    beer: 1,
    cocktail: 1.5,
    other: 1,
    strong_shot: 1,
    weak_shot: 0.5,
    wine: 1,
  },
  feed_intro_seen_at: NOW - 30 * DAY,
  ...own,
});

const isDue = (change: Partial<DayBoundaryIntroConditions> = {}) =>
  isDayBoundaryIntroDue({
    isEnabled: true,
    preferences: preferencesWith(),
    hasAccountLoaded: true,
    isHomeFocused: true,
    isHomeReady: true,
    isSessionOngoing: false,
    isFeedIntroDue: false,
    modal: {isVisible: false, willAlertModalBecomeVisible: false},
    isPhotoOpen: false,
    closed: undefined,
    now: NOW,
    ...change,
  });

it('is due for somebody who has not chosen, on a free Home', () => {
  expect(isDue()).toBe(true);
});

it('is due before anything has been written about modals', () => {
  expect(isDue({modal: undefined})).toBe(true);
});

it.each<[string, Partial<DayBoundaryIntroConditions>]>([
  ['with the flag off', {isEnabled: false}],
  ['before the preferences are there', {preferences: undefined}],
  ['until the account has answered', {hasAccountLoaded: false}],
  ['behind another screen', {isHomeFocused: false}],
  ['without data or a session on Home', {isHomeReady: false}],
  ['while a session is running', {isSessionOngoing: true}],
  ['while the feed’s screen comes first', {isFeedIntroDue: true}],
  ['under another popup', {modal: {isVisible: true}}],
  [
    'when an alert is about to come up',
    {modal: {willAlertModalBecomeVisible: true}},
  ],
  ['over a photo that is up full screen', {isPhotoOpen: true}],
])('stays away %s', (_, change) => {
  expect(isDue(change)).toBe(false);
});

describe('an hour that is stored', () => {
  it.each([CONST.DAY_BOUNDARY.MIDNIGHT, 6, 12] as const)(
    'is an answer: %i',
    hour => {
      expect(
        isDue({preferences: preferencesWith({day_start_hour: hour})}),
      ).toBe(false);
    },
  );
});

describe('after the feed’s own screen', () => {
  const seen = (ago: number) =>
    isDue({preferences: preferencesWith({feed_intro_seen_at: NOW - ago})});

  it('waits a day', () => {
    expect(seen(0)).toBe(false);
    expect(seen(DAY - 1)).toBe(false);
    expect(seen(DAY)).toBe(true);
  });

  it('does not wait for somebody who never saw it', () => {
    expect(
      isDue({preferences: preferencesWith({feed_intro_seen_at: undefined})}),
    ).toBe(true);
  });

  it('is not kept away by a time far ahead of the clock', () => {
    expect(seen(-HOUR)).toBe(false);
    expect(seen(-400 * DAY)).toBe(true);
  });
});

describe('closed without a choice', () => {
  const closed = (count: number, ago: number) =>
    isDue({closed: {at: NOW - ago, count}});

  it('waits three days', () => {
    expect(closed(1, 3 * DAY - 1)).toBe(false);
    expect(closed(1, 3 * DAY)).toBe(true);
    expect(closed(2, 3 * DAY)).toBe(true);
  });

  it('does not come back after the third time', () => {
    expect(closed(3, 3 * DAY)).toBe(false);
    expect(closed(3, 400 * DAY)).toBe(false);
  });

  it('is not kept away by a time far ahead of the clock', () => {
    expect(closed(1, -400 * DAY)).toBe(true);
  });
});
