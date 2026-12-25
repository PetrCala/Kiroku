import {countCompletedSessions} from '@libs/DrinkingSessionUtils';
import {getSessionEntries} from '@libs/SessionEntries';
import type {DrinkingSessionList} from '@src/types/onyx';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';

const DAY = 24 * 60 * 60 * 1000;

type SessionFacts = {
  /** The last drink, or the end of the last session if that's later */
  lastDrinkAt: Timestamp | undefined;

  /** Of the sessions this phone has loaded, which can be fewer than there are */
  finishedSessionCount: number;
};

/**
 * What the ads have to know about somebody's sessions. A session planned for
 * later doesn't hide the drinks of tonight: what's more than a day ahead is
 * passed over.
 */
function getSessionFacts(
  sessions: DrinkingSessionList,
  now: Timestamp,
): SessionFacts {
  const lastDrinkAt = Object.values(sessions).reduce<Timestamp>(
    (last, session) => {
      const times = [
        session?.end_time ?? 0,
        // Sorted by time, so the last one is the latest.
        getSessionEntries(session).at(-1)?.ts ?? 0,
      ].filter(time => time <= now + DAY);
      return Math.max(last, ...times);
    },
    0,
  );
  return {
    lastDrinkAt: lastDrinkAt || undefined,
    finishedSessionCount: countCompletedSessions(sessions),
  };
}

export default getSessionFacts;
export type {SessionFacts};
