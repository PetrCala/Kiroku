/**
 * The pick of usual drinks as the ranking's prior (docs/onboarding.md §4.2),
 * and the promise that nothing moves without it: `referenceProfile` below is
 * the ranking as it was before the pick existed, and every profile built
 * without a personal prior has to equal it.
 */
import {
  PRIOR_WEIGHT,
  SESSION_DECAY,
  SESSION_WINDOW,
  buildDrinkProfile,
  getMostLoggedDrinkKeys,
  getTimeBucket,
  rankDrinkKeys,
  rankQuickAdd,
  toRankEntries,
} from '@libs/DrinkRanking';
import type {
  DrinkDistribution,
  DrinkProfile,
  TimeBucket,
} from '@libs/DrinkRanking/types';
import {PUSH_CHARS} from '@libs/PushIDUtils';
import {GENERAL_DRINK_ORDER, putPickedFirst} from '@libs/UsualDrinks';
import CONST from '@src/CONST';
import type {
  DrinkingSession,
  DrinkingSessionList,
  DrinkKey,
  UsualDrinks,
} from '@src/types/onyx';
import type {SelectedTimezone} from '@src/types/onyx/UserData';

const {KEYS} = CONST.DRINKS;
const ALL_KEYS: DrinkKey[] = Object.values(KEYS);
const UTC = 'UTC' as SelectedTimezone;
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const PICKED_AT = Date.UTC(2026, 5, 1, 12);
const NOW = Date.UTC(2026, 8, 1);

/** An hour in each part of the day, so a ranking can be asked for all four. */
const HOUR_OF: Record<TimeBucket, number> = {
  day: 12,
  evening: 19,
  night: 22,
  late: 2,
};

/** A session id as the app mints it at `time`. */
function pushIdAt(time: number, suffix: number): string {
  let id = '';
  let rest = time;
  for (let i = 0; i < 8; i++) {
    id = PUSH_CHARS.charAt(rest % 64) + id;
    rest = Math.floor(rest / 64);
  }
  return id + String(suffix).padStart(12, '0');
}

type Night = {
  /** When it started */
  startedAt: number;

  /** When it was logged; as it started unless named */
  loggedAt?: number;

  drinks: Partial<Record<DrinkKey, number>>;
};

function nights(...list: Night[]): DrinkingSessionList {
  return Object.fromEntries(
    list.map(({startedAt, loggedAt = startedAt, drinks}, index) => [
      pushIdAt(loggedAt, index),
      {start_time: startedAt, timezone: UTC, drinks: {[startedAt]: drinks}},
    ]),
  );
}

/** `count` evenings of one drink, a day apart, the last one at `lastAt`. */
function evenings(count: number, key: DrinkKey, lastAt: number): Night[] {
  return Array.from({length: count}, (_, index) => ({
    startedAt: lastAt - index * DAY,
    drinks: {[key]: 2},
  }));
}

const EVENING_BEFORE = PICKED_AT - DAY + 7 * HOUR;
const EVENING_AFTER = PICKED_AT + 7 * HOUR;

function pick(...order: DrinkKey[]): UsualDrinks {
  return {order, order_at: PICKED_AT, servings: []};
}

function personal(
  usualDrinks: UsualDrinks | undefined,
  sessions?: DrinkingSessionList,
): DrinkProfile {
  return buildDrinkProfile(sessions, {now: NOW, personalPrior: {usualDrinks}});
}

/** The order a session started in that part of the day gets on the wheel. */
function wheelIn(bucket: TimeBucket, profile: DrinkProfile): DrinkKey[] {
  return rankDrinkKeys(profile, {
    start_time: Date.UTC(2026, 8, 1, HOUR_OF[bucket]),
    timezone: UTC,
  });
}

const BUCKETS = Object.keys(HOUR_OF) as TimeBucket[];

/** Every way to pick up to seven drinks in some order, no pick included. */
function everyPick(rest: DrinkKey[] = ALL_KEYS): DrinkKey[][] {
  return [
    [],
    ...rest.flatMap(key =>
      everyPick(rest.filter(other => other !== key)).map(tail => [
        key,
        ...tail,
      ]),
    ),
  ];
}

describe('without a personal prior', () => {
  const REFERENCE_PRIOR: DrinkDistribution = {
    beer: 0.3,
    wine: 0.22,
    small_beer: 0.14,
    strong_shot: 0.12,
    cocktail: 0.1,
    weak_shot: 0.07,
    other: 0.05,
  };
  const none = (): DrinkDistribution => ({
    small_beer: 0,
    beer: 0,
    cocktail: 0,
    other: 0,
    strong_shot: 0,
    weak_shot: 0,
    wine: 0,
  });
  const smooth = (
    votes: DrinkDistribution,
    total: number,
    prior: DrinkDistribution,
    priorWeight: number,
  ): DrinkDistribution => {
    const result = none();
    ALL_KEYS.forEach(key => {
      const share =
        (votes[key] + priorWeight * prior[key]) / (total + priorWeight);
      result[key] = Math.round(share * 10_000) / 10_000;
    });
    return result;
  };

  function referenceProfile(sessions: DrinkingSessionList | undefined) {
    const recent = Object.values(sessions ?? {})
      .filter(
        session =>
          !!session &&
          session.ongoing !== true &&
          Number.isFinite(session.start_time),
      )
      .sort((a, b) => b.start_time - a.start_time)
      .slice(0, 30);
    const overallVotes = none();
    const bucketVotes = {
      day: none(),
      evening: none(),
      night: none(),
      late: none(),
    };
    const bucketTotals = {day: 0, evening: 0, night: 0, late: 0};
    let overallTotal = 0;
    let sessionCount = 0;
    let weight = 1;
    for (const session of recent) {
      const entries = toRankEntries(session);
      const total = entries.reduce((sum, entry) => sum + entry.count, 0);
      if (total <= 0) {
        continue;
      }
      for (const entry of entries) {
        const vote = (weight * entry.count) / total;
        overallVotes[entry.key] += vote;
        if (entry.hour !== undefined) {
          bucketVotes[getTimeBucket(entry.hour)][entry.key] += vote;
          bucketTotals[getTimeBucket(entry.hour)] += vote;
        }
      }
      overallTotal += weight;
      sessionCount += 1;
      weight *= 0.85;
    }
    const overall = smooth(overallVotes, overallTotal, REFERENCE_PRIOR, 1);
    const bucket = (name: TimeBucket) =>
      smooth(bucketVotes[name], bucketTotals[name], overall, 2);
    return {
      schema_version: 1,
      computed_at: NOW,
      session_count: sessionCount,
      overall,
      by_bucket: {
        day: bucket('day'),
        evening: bucket('evening'),
        night: bucket('night'),
        late: bucket('late'),
      },
    };
  }

  /** A repeatable stream of numbers from 0 to 1 (Park-Miller). */
  function randomFrom(seed: number): () => number {
    const modulus = 2_147_483_647;
    let state = seed;
    return () => {
      state = (state * 48_271) % modulus;
      return state / modulus;
    };
  }

  /** A history of every kind of session the app stores, some of them broken. */
  function randomHistory(seed: number): DrinkingSessionList {
    const random = randomFrom(seed);
    const int = (max: number) => Math.floor(random() * max);
    const key = () => ALL_KEYS[int(ALL_KEYS.length)];
    const history: DrinkingSessionList = {};
    for (let i = int(45); i > 0; i--) {
      const startedAt = PICKED_AT - int(400) * DAY + int(24) * HOUR;
      const session: DrinkingSession = {start_time: startedAt};
      if (random() < 0.7) {
        session.timezone = random() < 0.5 ? UTC : 'Europe/Prague';
      }
      if (random() < 0.5) {
        session.schema_version = CONST.SESSION.SCHEMA_VERSION;
        session.entries = Object.fromEntries(
          Array.from({length: int(5)}, (_, index) => {
            const ts = startedAt + int(8) * HOUR;
            return [
              `e${index}`,
              {
                ts,
                key: key(),
                count: 1 + int(3),
                source: CONST.SESSION.ENTRY_SOURCE.PHONE,
                author_uid: 'u',
                target_uid: 'u',
                created_at: ts,
                ...(random() < 0.2 && {deleted: true}),
              },
            ];
          }),
        );
      } else if (random() < 0.9) {
        session.drinks = {
          [startedAt]: {[key()]: int(4), [key()]: {count: 1 + int(3)}},
          [startedAt + int(8) * HOUR]: {[key()]: 1},
        };
      }
      if (random() < 0.05) {
        session.ongoing = true;
      }
      if (random() < 0.03) {
        session.start_time = Number.NaN;
      }
      const id = random() < 0.8 ? pushIdAt(startedAt, i) : `s${i}`;
      history[id] = session;
    }
    return history;
  }

  it('equals the ranking from before the pick for any history', () => {
    expect(buildDrinkProfile(undefined, {now: NOW})).toEqual(
      referenceProfile(undefined),
    );
    for (let seed = 1; seed <= 200; seed++) {
      const history = randomHistory(seed);
      const expected = referenceProfile(history);
      expect(buildDrinkProfile(history, {now: NOW})).toEqual(expected);
      expect(
        buildDrinkProfile(history, {now: NOW, personalPrior: undefined}),
      ).toEqual(expected);
    }
  });
});

describe('with a pick and no sessions', () => {
  it('ranks exactly by the pick and then the general order, whatever is picked', () => {
    const picks = everyPick();
    // 7!/(7-n)! ordered picks of each size n from 0 to 7.
    expect(picks).toHaveLength(13_700);
    const wrong = picks.filter(order => {
      const profile = personal(pick(...order));
      const expected = putPickedFirst(order, GENERAL_DRINK_ORDER).join();
      return (
        rankDrinkKeys(profile).join() !== expected ||
        BUCKETS.some(bucket => wheelIn(bucket, profile).join() !== expected)
      );
    });
    expect(wrong).toEqual([]);
  });

  it('keeps every distribution summing to one', () => {
    const profile = personal(
      pick(KEYS.WINE, KEYS.COCKTAIL),
      nights(...evenings(3, KEYS.BEER, EVENING_AFTER + 3 * DAY)),
    );
    [profile.overall, ...Object.values(profile.by_bucket)].forEach(values =>
      expect(
        Object.values(values).reduce((sum, value) => sum + value, 0),
      ).toBeCloseTo(1, 3),
    );
  });
});

describe('with no pick', () => {
  const history = nights(
    ...evenings(4, KEYS.WINE, EVENING_BEFORE),
    ...evenings(2, KEYS.COCKTAIL, EVENING_AFTER + 2 * DAY),
  );

  it('falls back to the general order', () => {
    expect(rankDrinkKeys(personal(undefined))).toEqual(GENERAL_DRINK_ORDER);
    expect(rankDrinkKeys(personal(pick()))).toEqual(GENERAL_DRINK_ORDER);
  });

  it('treats a skip like never having been asked, older sessions included', () => {
    const neverAsked = personal(undefined, history);
    expect(personal(pick(), history)).toEqual(neverAsked);
    expect(personal({order: [], order_at: NOW, servings: []}, history)).toEqual(
      neverAsked,
    );
  });

  it('weighs one session, so a first night already outweighs it', () => {
    ALL_KEYS.forEach(key => {
      const profile = personal(
        undefined,
        nights(...evenings(1, key, EVENING_AFTER)),
      );
      expect(rankDrinkKeys(profile)).toEqual(
        putPickedFirst([key], GENERAL_DRINK_ORDER),
      );
      // One vote against `PRIOR_WEIGHT` of the prior.
      expect(profile.overall[key]).toBeGreaterThan(1 / (1 + PRIOR_WEIGHT));
    });
  });
});

describe('a pick against the nights logged after it', () => {
  it('stays first after one night of anything else, and gives way after two', () => {
    ALL_KEYS.forEach(first => {
      ALL_KEYS.filter(key => key !== first).forEach(other => {
        const after = (count: number) =>
          personal(
            pick(first, other),
            nights(...evenings(count, other, EVENING_AFTER + count * DAY)),
          );
        BUCKETS.forEach(bucket => {
          expect(wheelIn(bucket, after(1)).at(0)).toBe(first);
        });
        expect(wheelIn('evening', after(2)).at(0)).toBe(other);
        expect(rankDrinkKeys(after(2)).at(0)).toBe(other);
      });
    });
  });

  /** How much of the profile isn't explained by the nights' own votes. */
  function pickWeightAfter(count: number): number {
    const {overall} = personal(
      pick(KEYS.WINE),
      nights(...evenings(count, KEYS.BEER, EVENING_AFTER + count * DAY)),
    );
    // Wine gets nothing but the pick's share, which is known without sessions.
    const share = personal(pick(KEYS.WINE)).overall.wine;
    const votes = (1 - SESSION_DECAY ** count) / (1 - SESSION_DECAY);
    return (overall.wine * votes) / (share - overall.wine);
  }

  it('weighs three sessions, less with each one, and never less than the prior', () => {
    expect(pickWeightAfter(1)).toBeCloseTo(3 * SESSION_DECAY, 1);
    expect(pickWeightAfter(3)).toBeCloseTo(3 * SESSION_DECAY ** 3, 1);
    expect(pickWeightAfter(6)).toBeCloseTo(3 * SESSION_DECAY ** 6, 1);
    expect(pickWeightAfter(12)).toBeCloseTo(PRIOR_WEIGHT, 1);
    expect(pickWeightAfter(SESSION_WINDOW)).toBeCloseTo(PRIOR_WEIGHT, 1);
  });

  it('is not worn by a session without drinks or one still running', () => {
    const sessions = nights(...evenings(1, KEYS.BEER, EVENING_AFTER));
    const profile = personal(pick(KEYS.WINE), sessions);
    const noise: DrinkingSessionList = {
      [pushIdAt(EVENING_AFTER + DAY, 1)]: {start_time: EVENING_AFTER + DAY},
      [pushIdAt(EVENING_AFTER + 2 * DAY, 2)]: {
        start_time: EVENING_AFTER + 2 * DAY,
        ongoing: true,
        drinks: {[EVENING_AFTER + 2 * DAY]: {beer: 5}},
      },
    };
    expect(personal(pick(KEYS.WINE), {...sessions, ...noise})).toEqual(profile);
  });
});

describe('a pick made between sessions', () => {
  it('shows at once on top of a long history of something else', () => {
    ALL_KEYS.forEach(old => {
      const history = nights(
        ...evenings(SESSION_WINDOW + 5, old, EVENING_BEFORE),
      );
      ALL_KEYS.forEach(picked => {
        const profile = personal(pick(picked), history);
        BUCKETS.forEach(bucket =>
          expect(wheelIn(bucket, profile).at(0)).toBe(picked),
        );
      });
    });
  });

  it('counts the nights before it for a tenth and those after it in full', () => {
    const before = evenings(1, KEYS.COCKTAIL, EVENING_BEFORE);
    const after = evenings(1, KEYS.COCKTAIL, EVENING_AFTER);
    const share = personal(pick(KEYS.WINE)).overall.cocktail;
    expect(
      personal(pick(KEYS.WINE), nights(...before)).overall.cocktail,
    ).toBeCloseTo((0.1 + 3 * share) / 3.1, 3);
    const worn = 3 * SESSION_DECAY;
    expect(
      personal(pick(KEYS.WINE), nights(...after)).overall.cocktail,
    ).toBeCloseTo((1 + worn * share) / (1 + worn), 3);
  });

  it('takes a night entered afterwards as newer than the pick, whatever its date', () => {
    const catchUp = evenings(2, KEYS.BEER, EVENING_BEFORE).map(
      (night, index) => ({...night, loggedAt: PICKED_AT + (index + 1) * HOUR}),
    );
    const profile = personal(pick(KEYS.WINE), nights(...catchUp));
    expect(wheelIn('evening', profile).at(0)).toBe(KEYS.BEER);

    // The same nights logged as they happened are older than the pick.
    const asTheyHappened = catchUp.map(({startedAt, drinks}) => ({
      startedAt,
      drinks,
    }));
    expect(
      wheelIn('evening', personal(pick(KEYS.WINE), nights(...asTheyHappened))),
    ).toEqual(putPickedFirst([KEYS.WINE], GENERAL_DRINK_ORDER));
  });

  it('goes by the date when the id is not one the app mints', () => {
    const session = (startedAt: number): DrinkingSession => ({
      start_time: startedAt,
      timezone: UTC,
      drinks: {[startedAt]: {cocktail: 1}},
    });
    [EVENING_BEFORE, EVENING_AFTER].forEach(startedAt =>
      expect(personal(pick(KEYS.WINE), {imported: session(startedAt)})).toEqual(
        personal(pick(KEYS.WINE), {
          [pushIdAt(startedAt, 0)]: session(startedAt),
        }),
      ),
    );
  });

  it('does not depend on the servings', () => {
    const history = nights(...evenings(3, KEYS.BEER, EVENING_BEFORE));
    const plain = pick(KEYS.WINE);
    expect(
      personal(
        {...plain, servings: [{key: KEYS.WINE, volume_ml: 200, abv: 0.12}]},
        history,
      ),
    ).toEqual(personal(plain, history));
  });
});

describe('rankQuickAdd with a pick', () => {
  it('puts the latest drink in front of the pick', () => {
    const live: DrinkingSession = {
      start_time: EVENING_AFTER,
      timezone: UTC,
      ongoing: true,
      drinks: {[EVENING_AFTER]: {cocktail: 1}},
    };
    expect(rankQuickAdd(personal(pick(KEYS.WINE)), live).slice(0, 3)).toEqual([
      KEYS.COCKTAIL,
      KEYS.WINE,
      KEYS.BEER,
    ]);
  });
});

describe('getMostLoggedDrinkKeys', () => {
  const at = (index: number) => EVENING_BEFORE - index * DAY;

  it('is empty without sessions, and without drinks in them', () => {
    expect(getMostLoggedDrinkKeys(undefined)).toEqual([]);
    expect(getMostLoggedDrinkKeys({})).toEqual([]);
    expect(
      getMostLoggedDrinkKeys(nights({startedAt: at(0), drinks: {}})),
    ).toEqual([]);
  });

  it('is the one drink of somebody who mostly has that', () => {
    expect(
      getMostLoggedDrinkKeys(
        nights({startedAt: at(0), drinks: {beer: 9, strong_shot: 1}}),
      ),
    ).toEqual([KEYS.BEER]);
  });

  it('stops once the drinks make up most of what is logged, most first', () => {
    expect(
      getMostLoggedDrinkKeys(
        nights({
          startedAt: at(0),
          drinks: {cocktail: 1, wine: 3, beer: 6, other: 1},
        }),
      ),
    ).toEqual([KEYS.BEER, KEYS.WINE]);
  });

  it('names at most four, in the general order when they tie', () => {
    const drinks = Object.fromEntries(ALL_KEYS.map(key => [key, 1]));
    expect(getMostLoggedDrinkKeys(nights({startedAt: at(0), drinks}))).toEqual(
      GENERAL_DRINK_ORDER.slice(0, 4),
    );
  });

  it('counts nights and not drinks, the recent ones more', () => {
    expect(
      getMostLoggedDrinkKeys(
        nights(
          {startedAt: at(0), drinks: {wine: 1}},
          {startedAt: at(1), drinks: {beer: 12}},
        ),
      ),
    ).toEqual([KEYS.WINE, KEYS.BEER]);
  });

  it('leaves out a session that is still running', () => {
    const sessions = nights({startedAt: at(0), drinks: {beer: 1}});
    sessions[pushIdAt(at(-1), 9)] = {
      start_time: at(-1),
      ongoing: true,
      drinks: {[at(-1)]: {wine: 9}},
    };
    expect(getMostLoggedDrinkKeys(sessions)).toEqual([KEYS.BEER]);
  });
});
