import {getPushIDTime} from '@libs/PushIDUtils';
import {getSessionEntries} from '@libs/SessionEntries';
import {resolveLocalParts} from '@libs/Statistics/localParts';
import {isStoredLocalParts} from '@libs/Statistics/sessionTimeParts';
import {GENERAL_DRINK_ORDER, putPickedFirst} from '@libs/UsualDrinks';
import CONST from '@src/CONST';
import type {
  DrinkingSession,
  DrinkingSessionList,
  DrinkKey,
  UsualDrinks,
} from '@src/types/onyx';
import type {
  DrinkDistribution,
  DrinkProfile,
  RankEntry,
  TimeBucket,
} from './types';

/** How many of the user's most recent sessions feed the profile. */
const SESSION_WINDOW = 30;

/**
 * Each session back in time weighs this much less than the one after it, so
 * the last ten sessions carry about 80% of the weight and a change of taste
 * shows within a handful of sessions.
 */
const SESSION_DECAY = 0.85;

/**
 * How many sessions' worth of the population prior sit behind the overall
 * distribution: one real session already outweighs it, ten make it negligible.
 */
const PRIOR_WEIGHT = 1;

/**
 * How many sessions' worth of the user's overall distribution sit behind each
 * part of the day, so a part with little data follows the user's habits rather
 * than its few samples.
 */
const BUCKET_PRIOR_WEIGHT = 2;

/**
 * What people drink in general, for a user with no history. The order extends
 * the fixed quick-add fallback the live card started with (beer, wine, strong
 * shot) to every drink type.
 */
const POPULATION_PRIOR: DrinkDistribution = {
  beer: 0.3,
  wine: 0.22,
  small_beer: 0.14,
  strong_shot: 0.12,
  cocktail: 0.1,
  weak_shot: 0.07,
  other: 0.05,
};

/**
 * How many sessions' worth a pick of usual drinks weighs when it's made. It
 * loses `SESSION_DECAY` with every session logged after it, down to
 * `PRIOR_WEIGHT`, so what somebody logs takes over from what they said.
 */
const PICK_WEIGHT = 3;

/**
 * How much less each drink of a pick weighs than the one before it. Steep, so
 * the first pick stays first through one night of anything else and gives way
 * after a few.
 */
const PICK_RATIO = 1 / 3;

/**
 * The same for the general order, a guess about somebody who picked nothing.
 * It falls gently, as `POPULATION_PRIOR` does, so one logged night already
 * outweighs the guess.
 */
const GENERAL_RATIO = 0.7;

/**
 * What a session logged before the pick counts for. The pick is the newer
 * information, so its first drink leads at once however long the history is.
 * The history still has a say in the drinks after it.
 */
const BEFORE_PICK_SHARE = 0.1;

/**
 * How much of what somebody logs the drinks they "log most" cover: types are
 * taken from the top until they make up this share. High enough that the
 * drinks of most nights are in, low enough that a drink had once in a while
 * stays out.
 */
const MOST_LOGGED_COVERAGE = 0.8;

/** The most drinks that can be "logged most", whatever share they cover. */
const MAX_MOST_LOGGED = 4;

/** Ties keep the app's drink order, so the row looks the same across launches. */
const DRINK_KEY_ORDER: readonly DrinkKey[] = Object.values(CONST.DRINKS.KEYS);

/** Probabilities are rounded to this many decimals: enough to rank, small on the wire. */
const PROBABILITY_DECIMALS = 4;

/**
 * The part of the day an hour falls in: day (5 to 16), evening (17 to 20),
 * night (21 to 0) and late (1 to 4). The boundaries only need to tell a dinner
 * from a late night.
 */
function getTimeBucket(hour: number): TimeBucket {
  if (hour >= 5 && hour < 17) {
    return 'day';
  }
  if (hour >= 17 && hour < 21) {
    return 'evening';
  }
  if (hour >= 21 || hour === 0) {
    return 'night';
  }
  return 'late';
}

/**
 * The local hour of `ts` in the session's timezone: from the parts stored on
 * the session when they were computed under that timezone (no `Intl` work),
 * otherwise resolved from the raw stamp.
 */
function getLocalHour(
  session: DrinkingSession,
  ts: number,
  defaultTimezone: string,
): number | undefined {
  const timezone = session.timezone ?? defaultTimezone;
  const stored =
    session.drinksTimeParts?.tz === timezone
      ? session.drinksTimeParts.byTs[ts]
      : undefined;
  if (isStoredLocalParts(stored)) {
    return stored.h;
  }
  try {
    return resolveLocalParts(ts, timezone)?.localHour;
  } catch {
    return undefined;
  }
}

/**
 * The drinks of a session as ranker entries, read through the Sessions v2
 * adapter so legacy buckets and v2 entries rank the same way.
 */
function toRankEntries(
  session: DrinkingSession,
  defaultTimezone: string = CONST.DEFAULT_TIME_ZONE.selected,
): RankEntry[] {
  const hourByTs = new Map<number, number | undefined>();
  return getSessionEntries(session).map(entry => {
    let hour = hourByTs.get(entry.ts);
    if (!hourByTs.has(entry.ts)) {
      hour = getLocalHour(session, entry.ts, defaultTimezone);
      hourByTs.set(entry.ts, hour);
    }
    return {key: entry.key, count: entry.count, ts: entry.ts, hour};
  });
}

function emptyDistribution(): DrinkDistribution {
  return {
    small_beer: 0,
    beer: 0,
    cocktail: 0,
    other: 0,
    strong_shot: 0,
    weak_shot: 0,
    wine: 0,
  };
}

function roundProbability(value: number): number {
  const factor = 10 ** PROBABILITY_DECIMALS;
  return Math.round(value * factor) / factor;
}

/** An assumption about what somebody drinks, worth `weight` sessions. */
type Prior = {distribution: DrinkDistribution; weight: number};

/**
 * Turn accumulated votes per key into probabilities, with each prior mixed in
 * by its weight. With no votes at all this is the priors alone.
 */
function smooth(
  votes: DrinkDistribution,
  total: number,
  priors: readonly Prior[],
): DrinkDistribution {
  const distribution = emptyDistribution();
  for (const key of DRINK_KEY_ORDER) {
    let vote = votes[key];
    let weight = total;
    for (const prior of priors) {
      vote += prior.weight * prior.distribution[key];
      weight += prior.weight;
    }
    distribution[key] = roundProbability(vote / weight);
  }
  return distribution;
}

/** A distribution in this order, each drink weighing `ratio` of the last one. */
function toDistribution(
  drinkKeys: readonly DrinkKey[],
  ratio: number,
): DrinkDistribution {
  const total = drinkKeys.reduce((sum, _key, index) => sum + ratio ** index, 0);
  const distribution = emptyDistribution();
  drinkKeys.forEach((key, index) => {
    distribution[key] = ratio ** index / total;
  });
  return distribution;
}

/**
 * When a session was logged. Its id says so (`getPushIDTime`), its date
 * doesn't: a night entered afterwards starts long before it's logged.
 */
function getLoggedAt(sessionId: string, session: DrinkingSession): number {
  return getPushIDTime(sessionId) ?? session.start_time;
}

/** What the recent sessions say, before any prior is mixed in. */
type SessionVotes = {
  overall: DrinkDistribution;
  overallTotal: number;
  byBucket: Record<TimeBucket, DrinkDistribution>;
  bucketTotals: Record<TimeBucket, number>;

  /** How many sessions voted */
  sessionCount: number;

  /** How many of them were logged after the pick */
  sessionsSincePick: number;
};

/**
 * One vote per recent finished session, split by the share of each drink in it
 * and decayed by how many sessions ago it was cast. A session logged before
 * `pickedAt` votes with a tenth of that.
 */
function collectVotes(
  sessions: DrinkingSessionList | undefined,
  defaultTimezone: string,
  pickedAt?: number,
): SessionVotes {
  const recentSessions = Object.entries(sessions ?? {})
    .filter(
      ([, session]) =>
        !!session &&
        session.ongoing !== true &&
        Number.isFinite(session.start_time),
    )
    .sort(([, a], [, b]) => b.start_time - a.start_time)
    .slice(0, SESSION_WINDOW);

  const votes: SessionVotes = {
    overall: emptyDistribution(),
    overallTotal: 0,
    byBucket: {
      day: emptyDistribution(),
      evening: emptyDistribution(),
      night: emptyDistribution(),
      late: emptyDistribution(),
    },
    bucketTotals: {day: 0, evening: 0, night: 0, late: 0},
    sessionCount: 0,
    sessionsSincePick: 0,
  };
  let decay = 1;
  for (const [sessionId, session] of recentSessions) {
    const entries = toRankEntries(session, defaultTimezone);
    const drinkTotal = entries.reduce((sum, entry) => sum + entry.count, 0);
    if (drinkTotal <= 0) {
      // A session without drinks casts no vote and doesn't age the others.
      continue;
    }
    const isBeforePick =
      pickedAt !== undefined && getLoggedAt(sessionId, session) < pickedAt;
    const weight = isBeforePick ? decay * BEFORE_PICK_SHARE : decay;
    for (const entry of entries) {
      const vote = (weight * entry.count) / drinkTotal;
      votes.overall[entry.key] += vote;
      if (entry.hour !== undefined) {
        const bucket = getTimeBucket(entry.hour);
        votes.byBucket[bucket][entry.key] += vote;
        votes.bucketTotals[bucket] += vote;
      }
    }
    votes.overallTotal += weight;
    votes.sessionCount += 1;
    votes.sessionsSincePick += isBeforePick ? 0 : 1;
    decay *= SESSION_DECAY;
  }
  return votes;
}

/** What to assume about somebody whose usual drinks count (`FIRST_RUN_SETUP`). */
type PersonalPrior = {
  /** Their normalised pick. Absent when they were never asked. */
  usualDrinks: UsualDrinks | undefined;
};

type BuildDrinkProfileOptions = {
  /** The profile's `computed_at`; defaults to now. */
  now?: number;

  /** The timezone for sessions that don't carry one; defaults to the device's. */
  defaultTimezone?: string;

  /**
   * Rank by the user's own pick of usual drinks, or by the general order when
   * they made none. Absent while `FIRST_RUN_SETUP` is off: the population
   * prior then stands in for everybody.
   */
  personalPrior?: PersonalPrior;
};

/**
 * A user's drink profile from their recent finished sessions. Each session
 * casts one vote, split by the share of each drink in it, and the votes decay
 * by how many sessions ago they were cast. The population prior fills in for a
 * thin history and each part of the day is smoothed toward the overall
 * distribution, so the profile is always complete and one unusual night
 * doesn't upend it.
 *
 * With `personalPrior`, the user's pick of usual drinks takes the population
 * prior's place. It is mixed into each part of the day as well as into the
 * overall distribution: the wheel ranks by the part of the day a session
 * started in, and through the overall distribution alone a single evening, or
 * the evenings from before the pick, would outweigh it there.
 */
function buildDrinkProfile(
  sessions: DrinkingSessionList | undefined,
  options: BuildDrinkProfileOptions = {},
): DrinkProfile {
  const {
    now = Date.now(),
    defaultTimezone = CONST.DEFAULT_TIME_ZONE.selected,
    personalPrior,
  } = options;
  // A skip is an answer without a pick, so nothing is discounted for it.
  const usualDrinks = personalPrior?.usualDrinks;
  const pick = usualDrinks?.order.length ? usualDrinks : undefined;
  const votes = collectVotes(sessions, defaultTimezone, pick?.order_at);

  const pickPrior: Prior | undefined = pick && {
    distribution: toDistribution(
      putPickedFirst(pick.order, GENERAL_DRINK_ORDER),
      PICK_RATIO,
    ),
    weight: Math.max(
      PRIOR_WEIGHT,
      PICK_WEIGHT * SESSION_DECAY ** votes.sessionsSincePick,
    ),
  };
  const generalPrior: Prior = {
    distribution: personalPrior
      ? toDistribution(GENERAL_DRINK_ORDER, GENERAL_RATIO)
      : POPULATION_PRIOR,
    weight: PRIOR_WEIGHT,
  };

  const overall = smooth(votes.overall, votes.overallTotal, [
    pickPrior ?? generalPrior,
  ]);
  const bucketPriors: Prior[] = [
    {distribution: overall, weight: BUCKET_PRIOR_WEIGHT},
    ...(pickPrior ? [pickPrior] : []),
  ];
  const smoothBucket = (bucket: TimeBucket): DrinkDistribution =>
    smooth(votes.byBucket[bucket], votes.bucketTotals[bucket], bucketPriors);
  return {
    schema_version: 1,
    computed_at: now,
    session_count: votes.sessionCount,
    overall,
    by_bucket: {
      day: smoothBucket('day'),
      evening: smoothBucket('evening'),
      night: smoothBucket('night'),
      late: smoothBucket('late'),
    },
  };
}

/**
 * The drink types that make up most of what somebody logs, most first and at
 * most four: what the settings picker shows as picked for somebody who never
 * picked. Recent sessions count more, as in the profile, and nothing is
 * assumed: without sessions the list is empty.
 */
function getMostLoggedDrinkKeys(
  sessions: DrinkingSessionList | undefined,
): DrinkKey[] {
  const {overall, overallTotal} = collectVotes(
    sessions,
    CONST.DEFAULT_TIME_ZONE.selected,
  );
  const logged = GENERAL_DRINK_ORDER.filter(key => overall[key] > 0).sort(
    (a, b) => overall[b] - overall[a],
  );
  const mostLogged: DrinkKey[] = [];
  let covered = 0;
  for (const key of logged) {
    if (
      mostLogged.length >= MAX_MOST_LOGGED ||
      covered >= MOST_LOGGED_COVERAGE * overallTotal
    ) {
      break;
    }
    mostLogged.push(key);
    covered += overall[key];
  }
  return mostLogged;
}

/**
 * The drink logged most recently in a session: at the newest drink time, the
 * key with the most drinks (ties keep the drink order). Undefined when the
 * session has no drinks.
 */
function getLatestDrinkKey(
  session: DrinkingSession | undefined,
): DrinkKey | undefined {
  const entries = getSessionEntries(session);
  if (entries.length === 0) {
    return undefined;
  }
  // Entries are sorted by time, so the last one carries the newest time.
  const latestTs = entries[entries.length - 1].ts;
  const countByKey = new Map<DrinkKey, number>();
  for (let i = entries.length - 1; i >= 0 && entries[i].ts === latestTs; i--) {
    const {key, count} = entries[i];
    countByKey.set(key, (countByKey.get(key) ?? 0) + count);
  }
  let latest: {key: DrinkKey; count: number} | undefined;
  for (const key of DRINK_KEY_ORDER) {
    const count = countByKey.get(key) ?? 0;
    if (count > 0 && (!latest || count > latest.count)) {
      latest = {key, count};
    }
  }
  return latest?.key;
}

/**
 * Every drink type in the user's own order for a session: most likely first,
 * from the profile's distribution for the part of the day the session started
 * in. The order follows the session's start rather than the current time, so a
 * session reads the same whenever it is opened, and ties keep the app's drink
 * order. Used wherever drink types are listed for a session, so the quick-add
 * row and a finished session's breakdown agree on what comes first.
 */
function rankDrinkKeys(
  profile: DrinkProfile,
  session?: DrinkingSession,
  defaultTimezone: string = CONST.DEFAULT_TIME_ZONE.selected,
): DrinkKey[] {
  const startHour = session
    ? getLocalHour(session, session.start_time, defaultTimezone)
    : undefined;
  const distribution =
    startHour === undefined
      ? profile.overall
      : profile.by_bucket[getTimeBucket(startHour)];
  return [...DRINK_KEY_ORDER].sort(
    (a, b) =>
      distribution[b] - distribution[a] ||
      DRINK_KEY_ORDER.indexOf(a) - DRINK_KEY_ORDER.indexOf(b),
  );
}

/**
 * The drink types in the order the quick-add row shows them: `rankDrinkKeys`
 * with the drink logged most recently in this session moved to the front, so
 * the chip the user is most likely to tap again is the one under their thumb.
 * Only that front chip changes as a session runs, and only when they log a
 * different drink.
 */
function rankQuickAdd(
  profile: DrinkProfile,
  session?: DrinkingSession,
  defaultTimezone: string = CONST.DEFAULT_TIME_ZONE.selected,
): DrinkKey[] {
  const ranked = rankDrinkKeys(profile, session, defaultTimezone);
  const latest = getLatestDrinkKey(session);
  if (!latest) {
    return ranked;
  }
  return [latest, ...ranked.filter(key => key !== latest)];
}

export {
  BUCKET_PRIOR_WEIGHT,
  POPULATION_PRIOR,
  PRIOR_WEIGHT,
  SESSION_DECAY,
  SESSION_WINDOW,
  buildDrinkProfile,
  getLatestDrinkKey,
  getMostLoggedDrinkKeys,
  getTimeBucket,
  rankDrinkKeys,
  rankQuickAdd,
  toRankEntries,
};
export type {BuildDrinkProfileOptions, PersonalPrior};
