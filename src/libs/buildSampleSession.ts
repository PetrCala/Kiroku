import {addMinutes} from 'date-fns';
import CONST from '@src/CONST';
import type {DrinkingSession, DrinkKey, SessionEntries} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

/** One drink of a sample night, in minutes after the start. */
type SampleDrink = [minutesIn: number, key: DrinkKey];

/**
 * A finished night for a preview drawn with the app's real cards. It's made up
 * on the spot, and never stored or sent.
 */
function buildSampleSession(
  ownerID: UserID,
  start: Date,
  minutes: number,
  drinks: SampleDrink[],
  extra: Partial<DrinkingSession> = {},
): DrinkingSession {
  const entries: SessionEntries = {};
  drinks.forEach(([minutesIn, key], index) => {
    const ts = addMinutes(start, minutesIn).getTime();
    entries[`sample-${index}`] = {
      ts,
      key,
      count: 1,
      source: CONST.SESSION.ENTRY_SOURCE.PHONE,
      author_uid: ownerID,
      target_uid: ownerID,
      created_at: ts,
    };
  });
  return {
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    start_time: start.getTime(),
    end_time: addMinutes(start, minutes).getTime(),
    type: CONST.SESSION.TYPES.LIVE,
    ongoing: false,
    entries,
    ...extra,
  };
}

export default buildSampleSession;
export type {SampleDrink};
