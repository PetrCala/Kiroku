/**
 * What the session screen remembers of other nights (`@libs/ServingHistory`):
 * the serving a drink type starts from, and the values the number pad offers
 * as "Typed before".
 */
import {SESSION_WINDOW} from '@libs/DrinkRanking';
import {
  buildServingHistory,
  collectOwnDrinks,
  getLatestServing,
  getTypedBefore,
} from '@libs/ServingHistory';
import CONST from '@src/CONST';
import type {DrinkingSession, DrinkingSessionList} from '@src/types/onyx';
import type {SessionEntry} from '@src/types/onyx/SessionEntries';

const UID = 'uid-A';
const JANA = 'uid-jana';
const START = Date.UTC(2023, 10, 14, 20, 0, 0);
const MINUTE = 60_000;
const DAY = 86_400_000;

function drink(overrides: Partial<SessionEntry> = {}): SessionEntry {
  return {
    ts: START,
    key: 'beer',
    count: 1,
    source: CONST.SESSION.ENTRY_SOURCE.PHONE,
    author_uid: UID,
    target_uid: UID,
    created_at: overrides.ts ?? START,
    ...overrides,
  };
}

/** A night `daysAgo`, its drinks a minute apart in the order given. */
function night(
  daysAgo: number,
  drinks: Array<Partial<SessionEntry>>,
  overrides: Partial<DrinkingSession> = {},
): DrinkingSession {
  const start = START - daysAgo * DAY;
  return {
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    start_time: start,
    end_time: start,
    blackout: false,
    note: '',
    timezone: 'Europe/Prague',
    type: CONST.SESSION.TYPES.LIVE,
    entries: Object.fromEntries(
      drinks.map((entry, index) => [
        `entry-${daysAgo}-${index}`,
        drink({ts: start + index * MINUTE, ...entry}),
      ]),
    ),
    ...overrides,
  };
}

const history = (sessions: DrinkingSessionList, currentId?: string) =>
  buildServingHistory(sessions, UID, currentId);

describe('getLatestServing', () => {
  it('is the latest drink of the type on any other night, by drink time', () => {
    const earlier = history({
      older: night(7, [{key: 'strong_shot', abv: 0.3}]),
      newer: night(2, [
        {key: 'strong_shot', abv: 0.45},
        {key: 'strong_shot', abv: 0.35},
        {key: 'wine', volume_ml: 200},
      ]),
    });

    expect(getLatestServing(earlier, 'strong_shot')).toEqual({
      ml: 40,
      abv: 0.35,
    });
    expect(getLatestServing(earlier, 'wine')).toEqual({ml: 200, abv: 0.12});
    expect(getLatestServing(earlier, 'cocktail')).toBeUndefined();
  });

  it('reads a drink that names no serving as the default', () => {
    const earlier = history({
      a: night(7, [{key: 'strong_shot', abv: 0.35}]),
      // Logged from Home or the watch, say.
      b: night(2, [{key: 'strong_shot'}]),
    });

    expect(getLatestServing(earlier, 'strong_shot')).toEqual(
      CONST.DRINK_DEFAULTS.strong_shot,
    );
  });

  it('leaves out the session on screen, removed drinks and other people’s', () => {
    const sessions = {
      tonight: night(0, [{abv: 0.07}]),
      shared: night(1, [
        {abv: 0.06},
        {abv: 0.08, target_uid: JANA},
        {abv: 0.09, target_uid: CONST.SESSION.ENTRY_TARGET_UNCLAIMED},
        {abv: 0.1, deleted: true},
      ]),
    };

    expect(getLatestServing(history(sessions, 'tonight'), 'beer')?.abv).toBe(
      0.06,
    );
  });

  it('counts the drinks of a legacy session, which name nobody', () => {
    const legacy = night(3, [], {
      schema_version: undefined,
      entries: undefined,
      drinks: {[START - 3 * DAY]: {beer: 1}},
    });

    expect(getLatestServing(history({legacy}), 'beer')).toEqual(
      CONST.DRINK_DEFAULTS.beer,
    );
  });

  it('reads as far back as the drink profile does', () => {
    const sessions = Object.fromEntries(
      Array.from({length: SESSION_WINDOW}, (_, index) => [
        `s${index}`,
        night(index + 1, [{key: 'wine'}]),
      ]),
    );
    const old = night(SESSION_WINDOW + 1, [{abv: 0.07}]);

    expect(getLatestServing(history({...sessions, old}), 'beer')).toBe(
      undefined,
    );
  });

  it('has nothing before the sessions have loaded', () => {
    expect(buildServingHistory(undefined, UID, 'tonight')).toEqual({});
  });
});

describe('getTypedBefore', () => {
  const earlier = history({
    a: night(9, [{abv: 0.041}, {abv: 0.042}]),
    b: night(5, [{abv: 0.044}, {abv: 0.05}, {abv: 0.042}]),
    c: night(2, [{abv: 0.061}, {abv: 0.055, volume_ml: 440}]),
  });

  it('is what the steppers do not stop at, newest first and three at most', () => {
    expect(getTypedBefore([earlier], 'beer', 'abv', 0.05)).toEqual([
      0.061, 0.042, 0.044,
    ]);
    expect(getTypedBefore([earlier], 'beer', 'ml', 500)).toEqual([440]);
    expect(getTypedBefore([earlier], 'wine', 'abv', 0.12)).toEqual([]);
  });

  it('leaves out the value on screen', () => {
    expect(getTypedBefore([earlier], 'beer', 'abv', 0.042)).toEqual([
      0.061, 0.044, 0.041,
    ]);
  });

  it("counts tonight's drinks, and not the ones logged for someone else", () => {
    const tonight = collectOwnDrinks(
      [night(0, [{abv: 0.048}, {abv: 0.083, target_uid: JANA}])],
      UID,
    );

    expect(getTypedBefore([tonight, earlier], 'beer', 'abv', 0.05)).toEqual([
      0.048, 0.061, 0.042,
    ]);
  });

  it('offers nothing the pad would not take, and no label twice', () => {
    const odd = history({
      a: night(1, [{volume_ml: 5000}, {abv: 0.0441}, {abv: 0.044}]),
    });

    expect(getTypedBefore([odd], 'beer', 'ml', 500)).toEqual([]);
    expect(getTypedBefore([odd], 'beer', 'abv', 0.05)).toEqual([0.044]);
  });
});
