import {isResting, withDayShown, withUse} from '@libs/FriendSuggestionsPacing';
import type {FriendSuggestionsPacing} from '@src/types/onyx';
import type {DateString} from '@src/types/onyx/OnyxCommon';

const day = (date: string) => date as DateString;

/** The state after the row was on screen on each of these days, untouched. */
function shownOn(
  dates: string[],
  from?: FriendSuggestionsPacing,
): FriendSuggestionsPacing | undefined {
  return dates.reduce(
    (pacing: FriendSuggestionsPacing | undefined, date) =>
      withDayShown(pacing, day(date)),
    from,
  );
}

const FIVE_DAYS = [
  '2026-12-01',
  '2026-12-02',
  '2026-12-04',
  '2026-12-05',
  '2026-12-09',
];

describe('the rest of the row (docs/friend-suggestions.md, 4)', () => {
  it('starts after five days without a touch, which needn’t be in a row', () => {
    expect(isResting(undefined, day('2026-12-01'))).toBe(false);
    expect(isResting(shownOn(FIVE_DAYS.slice(0, 4)), day('2026-12-06'))).toBe(
      false,
    );
    expect(isResting(shownOn(FIVE_DAYS), day('2026-12-10'))).toBe(true);
  });

  it('leaves the row where it is for the rest of the fifth day', () => {
    expect(isResting(shownOn(FIVE_DAYS), day('2026-12-09'))).toBe(false);
  });

  it('lasts 14 days, over the turn of the year too', () => {
    const pacing = shownOn([...FIVE_DAYS.slice(0, 4), '2026-12-25']);
    expect(isResting(pacing, day('2026-12-26'))).toBe(true);
    expect(isResting(pacing, day('2027-01-08'))).toBe(true);
    expect(isResting(pacing, day('2027-01-09'))).toBe(false);
  });

  it('starts over after a rest', () => {
    const rested = shownOn(['2026-12-24'], shownOn(FIVE_DAYS));
    expect(rested).toEqual({untouched_days: 1, last_day: '2026-12-24'});
    expect(
      isResting(
        shownOn(['2026-12-25', '2026-12-26', '2026-12-27'], rested),
        day('2026-12-28'),
      ),
    ).toBe(false);
  });

  it('counts a day once, however often Home was opened', () => {
    const once = shownOn(['2026-12-01']);
    expect(withDayShown(once, day('2026-12-01'))).toBe(once);
  });

  it('starts the count again on any use', () => {
    const used = withUse(shownOn(FIVE_DAYS.slice(0, 4)), day('2026-12-06'));
    expect(used).toEqual({untouched_days: 0, last_day: '2026-12-06'});
    expect(
      isResting(shownOn(['2026-12-07', '2026-12-08'], used), day('2026-12-09')),
    ).toBe(false);
  });

  it('doesn’t count the day of a use, whichever came first', () => {
    const today = day('2026-12-06');
    const used = withUse(shownOn(['2026-12-06']), today);
    expect(used?.untouched_days).toBe(0);
    expect(withDayShown(used, today)).toBe(used);
    expect(withUse(used, today)).toBe(used);
  });

  // A phone set to next year and back again.
  it('is no rest when the last day is still to come', () => {
    const pacing = {untouched_days: 5, last_day: '2027-12-09'};
    expect(isResting(pacing, day('2026-12-09'))).toBe(false);
    expect(withDayShown(pacing, day('2026-12-09'))).toEqual({
      untouched_days: 1,
      last_day: '2026-12-09',
    });
  });
});
