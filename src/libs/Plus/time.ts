import type {Timestamp} from '@src/types/onyx/OnyxCommon';

const DAY = 24 * 60 * 60 * 1000;

/** The time, as many days later as a tester pretends it is (`PLUS_LAB`). */
function getPlusNow(dayOffset = 0, realNow: Timestamp = Date.now()): Timestamp {
  return realNow + dayOffset * DAY;
}

export default getPlusNow;
