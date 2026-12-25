import {getSessionDay} from '@libs/DrinkingSessionUtils';
import type {SessionFeedItem} from '@libs/SessionFeed';
import type {DateString} from '@src/types/onyx/OnyxCommon';

/**
 * Where a day starts in a list that runs from the newest session down: the
 * latest session of that day, or without any the last one before it. `undefined`
 * when all of them are later.
 */
function findDayIndex(
  items: SessionFeedItem[],
  day: DateString,
): number | undefined {
  const index = items.findIndex(({session}) => getSessionDay(session) <= day);
  return index === -1 ? undefined : index;
}

export default findDayIndex;
