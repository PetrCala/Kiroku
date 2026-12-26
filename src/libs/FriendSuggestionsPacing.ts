import {differenceInCalendarDays} from 'date-fns';
import {dateStringToDate} from '@libs/DataHandling';
import CONST from '@src/CONST';
import type {FriendSuggestionsPacing} from '@src/types/onyx';
import type {DateString} from '@src/types/onyx/OnyxCommon';

/**
 * When the row of suggestions rests (docs/friend-suggestions.md, 4): it's kept
 * away for a while after some days on which it was on screen and nobody touched
 * it. Days are the device's calendar days, and each counts once.
 */

const {UNTOUCHED_DAYS, REST_DAYS} = CONST.FRIEND_SUGGESTIONS;

type Pacing = FriendSuggestionsPacing | undefined;

/**
 * The row stays for the rest of the day that made it rest, so it doesn't vanish
 * while somebody looks at it. A last day in the future comes from a clock that
 * was wrong, and never keeps the row away.
 */
function isResting(pacing: Pacing, today: DateString): boolean {
  if (!pacing?.last_day || (pacing.untouched_days ?? 0) < UNTOUCHED_DAYS) {
    return false;
  }
  const daysSince = differenceInCalendarDays(
    dateStringToDate(today),
    dateStringToDate(pacing.last_day as DateString),
  );
  return daysSince > 0 && daysSince <= REST_DAYS;
}

/** After a day on which the row was on screen. The same one back if it was counted. */
function withDayShown(pacing: Pacing, today: DateString): Pacing {
  if (pacing?.last_day === today) {
    return pacing;
  }
  const untouched = pacing?.untouched_days ?? 0;
  return {
    // From one again after a rest.
    untouched_days: untouched < UNTOUCHED_DAYS ? untouched + 1 : 1,
    last_day: today,
  };
}

/** After a tap or a swipe. The day doesn't count any more, however it goes on. */
function withUse(pacing: Pacing, today: DateString): Pacing {
  if (pacing?.last_day === today && pacing.untouched_days === 0) {
    return pacing;
  }
  return {untouched_days: 0, last_day: today};
}

export {isResting, withDayShown, withUse};
