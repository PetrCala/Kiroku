import DateUtils from '@libs/DateUtils';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';

const DAY = 24 * 60 * 60 * 1000;

/**
 * The time by the server's clock, as far as it's known, so that a phone with
 * the wrong date neither ends a subscription nor starts the ads. As many days
 * later as a tester pretends it is (`PLUS_LAB`).
 */
function getPlusNow(
  dayOffset = 0,
  realNow: Timestamp = DateUtils.getServerTime(),
): Timestamp {
  return realNow + dayOffset * DAY;
}

export default getPlusNow;
