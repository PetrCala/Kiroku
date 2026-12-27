import {addMinutes, startOfDay, subDays} from 'date-fns';
import type {SessionFeedItem} from '@libs/SessionFeed';
import CONST from '@src/CONST';
import type {
  DrinkingSession,
  DrinkKey,
  SessionEntries,
  SessionVisibility,
} from '@src/types/onyx';
import type {Timestamp, UserID} from '@src/types/onyx/OnyxCommon';

/** Who the friend's sample card belongs to. Nobody: it's never looked up. */
const SAMPLE_FRIEND_ID = 'feed-intro-sample-friend';

/** One drink of a sample night, in minutes after the start. */
type SampleDrink = [minutesIn: number, key: DrinkKey];

const {BEER, WINE} = CONST.DRINKS.KEYS;

const FRIEND_NIGHT: SampleDrink[] = [
  [10, BEER],
  [55, BEER],
  [120, WINE],
  [170, BEER],
];
const FRIEND_NIGHT_MINUTES = 205;

const OWN_NIGHT: SampleDrink[] = [
  [5, BEER],
  [70, BEER],
];
const OWN_NIGHT_MINUTES = 100;

function buildSampleSession(
  ownerID: UserID,
  start: Date,
  minutes: number,
  drinks: SampleDrink[],
  extra: Partial<DrinkingSession>,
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

/**
 * The two cards in the one-time screen's preview (docs/session-feed.md, 8.10):
 * a friend's night from yesterday with a caption, and one of the user's own
 * from the day before, which shows "Only you" while that's the answer chosen.
 *
 * Both are made up here and never stored or sent. They carry no photo: the app
 * has no sample photo with a clear licence yet, and a photo from somebody's
 * session is never used.
 */
function getFeedIntroSamples({
  userID,
  today,
  caption,
  visibility,
}: {
  /** The signed-in user, the owner of the second card */
  userID: UserID;

  /** The user's today (`useToday`), so the days read "Yesterday" and "2 days ago" */
  today: Timestamp;

  /** The friend's caption, in the user's language */
  caption: string;

  /** The answer chosen on the screen */
  visibility: SessionVisibility;
}): SessionFeedItem[] {
  const midnight = startOfDay(today);
  return [
    {
      ownerID: SAMPLE_FRIEND_ID,
      sessionId: 'feed-intro-sample-friend-session',
      isOwn: false,
      session: buildSampleSession(
        SAMPLE_FRIEND_ID,
        addMinutes(subDays(midnight, 1), 19 * 60 + 30),
        FRIEND_NIGHT_MINUTES,
        FRIEND_NIGHT,
        {caption},
      ),
    },
    {
      ownerID: userID,
      sessionId: 'feed-intro-sample-own-session',
      isOwn: true,
      session: buildSampleSession(
        userID,
        addMinutes(subDays(midnight, 2), 18 * 60),
        OWN_NIGHT_MINUTES,
        OWN_NIGHT,
        {visibility},
      ),
    },
  ];
}

export default getFeedIntroSamples;
export {SAMPLE_FRIEND_ID};
