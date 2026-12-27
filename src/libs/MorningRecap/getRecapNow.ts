import DateUtils from '@libs/DateUtils';
import {getDeviceTimezone} from '@libs/TimezoneUtils';
import type {RecapNow} from './types';

/** What time it is for the recap. Everything else in this folder is handed it. */
function getRecapNow(): RecapNow {
  return {
    time: DateUtils.getServerTime(),
    deviceTimezone: getDeviceTimezone(),
  };
}

export default getRecapNow;
