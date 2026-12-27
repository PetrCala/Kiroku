import {getSessionDay} from '@libs/DrinkingSessionUtils';
import type {SessionFeedItem} from '@libs/SessionFeed';
import type {DateString} from '@src/types/onyx/OnyxCommon';
import type {DayStartHour} from '@src/types/onyx/Preferences';

/**
 * Where a day starts in a list that runs from the newest day down: the latest
 * session of that day, or without any the last one before it. `undefined` when
 * all of them are later.
 *
 * @param dayStartHour The hour the user's day starts at.
 */
function findDayIndex(
  items: SessionFeedItem[],
  day: DateString,
  dayStartHour: DayStartHour,
): number | undefined {
  const index = items.findIndex(
    ({session}) => getSessionDay(session, dayStartHour) <= day,
  );
  return index === -1 ? undefined : index;
}

export default findDayIndex;
