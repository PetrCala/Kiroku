/**
 * What the phone tells the watch about the user
 * (src/libs/WatchBridge/buildWatchProfile.ts, docs/apple-watch.md §6). Runs
 * the app's own ranking, serving history and palette code.
 */
import {readFileSync} from 'fs';
import {join} from 'path';
import buildWatchProfile from '@libs/WatchBridge/buildWatchProfile';
import type {WatchProfileSources} from '@libs/WatchBridge/buildWatchProfile';
import type {WatchProfile} from '@libs/WatchBridge/types';
import CONST from '@src/CONST';
import type {DrinkingSession, DrinkKey, Preferences} from '@src/types/onyx';
import type {SessionEntry} from '@src/types/onyx/SessionEntries';

const UID = 'uid-A';
const JANA = 'uid-jana';
const MINUTE = 60_000;
const DAY = 86_400_000;

const DEFAULT_ORDER: DrinkKey[] = [
  'beer',
  'wine',
  'small_beer',
  'strong_shot',
  'cocktail',
  'weak_shot',
  'other',
];

const CLASSIC = {
  green: '#3DA35D',
  yellow: '#FFD21F',
  orange: '#FF9226',
  red: '#F0443A',
  black: '#000000',
};

const PREFERENCES: Preferences = {
  first_day_of_week: 'Monday',
  units_to_colors: {yellow: 5, orange: 10},
  drinks_to_units: {
    small_beer: 0.5,
    beer: 1,
    cocktail: 1.5,
    other: 1,
    strong_shot: 1,
    weak_shot: 0.5,
    wine: 1,
  },
};

/** A finished night in Prague with its drinks a minute apart, in the order given. */
function night(
  start: number,
  drinks: Array<Partial<SessionEntry>>,
  overrides: Partial<DrinkingSession> = {},
): DrinkingSession {
  return {
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    start_time: start,
    end_time: start,
    blackout: false,
    note: '',
    timezone: 'Europe/Prague',
    type: CONST.SESSION.TYPES.LIVE,
    entries: Object.fromEntries(
      drinks.map((drink, index) => {
        const ts = start + index * MINUTE;
        return [
          `entry-${start}-${index}`,
          {
            ts,
            key: 'beer',
            count: 1,
            source: CONST.SESSION.ENTRY_SOURCE.PHONE,
            author_uid: UID,
            target_uid: UID,
            created_at: ts,
            ...drink,
          },
        ];
      }),
    ),
    ...overrides,
  };
}

/** An hour of a day in November 2026 on a clock in Prague (UTC+1). */
const at = (day: number, hour: number) => Date.UTC(2026, 10, day, hour - 1);

const build = (sources: Partial<WatchProfileSources> = {}) =>
  buildWatchProfile({
    userID: UID,
    preferences: PREFERENCES,
    sessions: {},
    ongoingSessionId: undefined,
    locale: CONST.LOCALES.EN,
    autoCloseDefaultHours: undefined,
    dayStartHour: 0,
    ...sources,
  });

describe('buildWatchProfile', () => {
  it('describes a user who changed nothing and has no history', () => {
    expect(build()).toEqual({
      units: PREFERENCES.drinks_to_units,
      orders: {
        day: DEFAULT_ORDER,
        evening: DEFAULT_ORDER,
        night: DEFAULT_ORDER,
        late: DEFAULT_ORDER,
      },
      servings: {},
      palette: CLASSIC,
      unitsToColors: {yellow: 5, orange: 10},
      locale: 'en',
    });
  });

  it('leaves out what the preferences would say while they are not here', () => {
    const profile = build({
      preferences: undefined,
      sessions: undefined,
      locale: undefined,
      autoCloseDefaultHours: 24,
    });

    expect(profile).not.toHaveProperty('autoCloseHours');
    expect(profile).not.toHaveProperty('units');
    expect(profile).not.toHaveProperty('unitsToColors');
    expect(profile).not.toHaveProperty('visibility');
    expect(profile.orders.evening).toEqual(DEFAULT_ORDER);
    expect(profile.palette).toEqual(CLASSIC);
    // The language the app itself is in before one was chosen.
    expect(profile.locale).toBe('en');
  });

  it('carries the user own factors and thresholds', () => {
    const units = {...PREFERENCES.drinks_to_units, beer: 1.25, other: 0};
    const profile = build({
      preferences: {
        ...PREFERENCES,
        drinks_to_units: units,
        units_to_colors: {yellow: 3, orange: 7},
      },
    });

    expect(profile.units).toEqual(units);
    expect(profile.unitsToColors).toEqual({yellow: 3, orange: 7});
  });

  it('carries a chosen palette, and the old Classic as the current one', () => {
    const sunset = {
      green: '#5C8A3A',
      yellow: '#F2C14E',
      orange: '#F08A4B',
      red: '#C8412B',
      black: '#1A0F0A',
    };
    const oldClassic = {
      green: '#008000',
      yellow: '#ffff00',
      orange: '#FFA500',
      red: '#FF0000',
      black: '#000000',
    };
    const paletteOf = (palette: typeof sunset) =>
      build({preferences: {...PREFERENCES, session_color_palette: palette}})
        .palette;

    expect(paletteOf(sunset)).toEqual(sunset);
    expect(paletteOf(oldClassic)).toEqual(CLASSIC);
  });

  it('ranks the drinks for each part of the day on its own', () => {
    const {orders} = build({
      sessions: {
        lunch: night(at(1, 16), [{key: 'wine'}]),
        dinner: night(at(2, 17), [{key: 'cocktail'}]),
        party: night(at(3, 21), [{key: 'strong_shot'}]),
        after: night(at(4, 1), [{key: 'other'}]),
      },
    });

    expect(orders.day.at(0)).toBe('wine');
    expect(orders.evening.at(0)).toBe('cocktail');
    expect(orders.night.at(0)).toBe('strong_shot');
    expect(orders.late.at(0)).toBe('other');
    Object.values(orders).forEach(order =>
      expect([...order].sort()).toEqual([...DEFAULT_ORDER].sort()),
    );
  });

  it('keeps the serving each type was last had in', () => {
    const {servings} = build({
      sessions: {
        older: night(at(1, 20), [
          {key: 'beer', volume_ml: 400, abv: 0.07},
          {key: 'wine', volume_ml: 200, abv: 0.13},
        ]),
        newer: night(at(2, 20), [{key: 'wine', volume_ml: 100, abv: 0.12}]),
      },
    });

    expect(servings).toEqual({
      beer: {volume_ml: 400, abv: 0.07},
      wine: {volume_ml: 100, abv: 0.12},
    });
  });

  it('goes back to the default once a drink was logged in it', () => {
    const {servings} = build({
      sessions: {
        custom: night(at(1, 20), [{key: 'beer', volume_ml: 400, abv: 0.07}]),
        plain: night(at(2, 20), [{key: 'beer'}]),
      },
    });

    expect(servings.beer).toEqual({volume_ml: 500, abv: 0.05});
  });

  it('leaves out the servings of the live session, and of other people', () => {
    const {servings} = build({
      sessions: {
        earlier: night(at(1, 20), [{key: 'beer', volume_ml: 330, abv: 0.05}]),
        round: night(at(2, 20), [
          {key: 'cocktail', volume_ml: 300, target_uid: JANA},
        ]),
        tonight: night(
          at(3, 20),
          [{key: 'beer', volume_ml: 1000, abv: 0.05}, {key: 'wine'}],
          {ongoing: true},
        ),
      },
      ongoingSessionId: 'tonight',
    });

    expect(servings).toEqual({beer: {volume_ml: 330, abv: 0.05}});
  });

  it('says which language the app is in', () => {
    expect(build({locale: CONST.LOCALES.CS_CZ}).locale).toBe('cs_cz');
  });

  it.each(['private', 'friends'] as const)(
    'passes on a chosen default visibility of %s',
    visibility => {
      expect(
        build({
          preferences: {
            ...PREFERENCES,
            default_session_visibility: visibility,
          },
        }).visibility,
      ).toBe(visibility);
    },
  );

  it.each([
    {own: undefined, byDefault: 24, expected: 24},
    {own: 6, byDefault: 24, expected: 6},
    {own: 6, byDefault: undefined, expected: 6},
    {own: CONST.SESSION.AUTO_CLOSE_NEVER, byDefault: 24, expected: undefined},
    {own: undefined, byDefault: undefined, expected: undefined},
  ])(
    'closes a session after $expected hours with $own chosen and $byDefault by default',
    ({own, byDefault, expected}) => {
      const profile = build({
        preferences: {...PREFERENCES, auto_close_sessions_after_hours: own},
        autoCloseDefaultHours: byDefault,
      });

      expect(profile.autoCloseHours).toBe(expected);
      expect('autoCloseHours' in profile).toBe(expected !== undefined);
    },
  );

  it('says when the day starts, unless that is at midnight', () => {
    expect(build({dayStartHour: 6}).dayStartHour).toBe(6);
    expect(build({dayStartHour: 0})).not.toHaveProperty('dayStartHour');
    // Nothing else about the message changes with it.
    const {dayStartHour, ...rest} = build({dayStartHour: 6});
    expect(JSON.stringify(rest)).toBe(JSON.stringify(build()));
  });

  // PhonePayloadTests.swift checks that the watch reads the same file right.
  it('sends what the watch is tested against', () => {
    const {profile} = JSON.parse(
      readFileSync(
        join(
          __dirname,
          '../../ios/KirokuWatchCore/Tests/KirokuWatchCoreTests/Fixtures/phonePayload.json',
        ),
        'utf8',
      ),
    ) as {profile: WatchProfile};
    const sent = build({
      preferences: {
        ...PREFERENCES,
        drinks_to_units: {
          small_beer: 0.6,
          beer: 1.25,
          cocktail: 1.5,
          other: 0,
          strong_shot: 1,
          weak_shot: 0.5,
          wine: 1,
        },
        units_to_colors: {yellow: 4, orange: 8},
        session_color_palette: {
          green: '#3B9C8B',
          yellow: '#6FB8D6',
          orange: '#3F7EA5',
          red: '#1F3A6E',
          black: '#0A1530',
        },
        default_session_visibility: 'private',
        auto_close_sessions_after_hours: 12,
      },
      sessions: {
        lunch: night(at(1, 12), [{key: 'wine'}]),
        dinner: night(at(2, 18), [{key: 'cocktail', volume_ml: 300}]),
        party: night(at(3, 22), [{key: 'strong_shot', abv: 0.35}]),
        after: night(at(4, 2), [{key: 'beer', volume_ml: 400, abv: 0.07}]),
      },
      locale: CONST.LOCALES.CS_CZ,
      dayStartHour: 5,
    });

    expect(JSON.parse(JSON.stringify(sent))).toEqual(profile);
  });

  it('reads the same from the same sources at any time', () => {
    const sessions = {
      a: night(at(1, 20), [{key: 'wine'}, {key: 'beer', volume_ml: 330}]),
      b: night(at(2, 23), [{key: 'strong_shot', abv: 0.35}]),
    };
    const reversed = {b: sessions.b, a: sessions.a};

    expect(JSON.stringify(build({sessions: reversed}))).toBe(
      JSON.stringify(build({sessions})),
    );
  });

  it('stays small however long the history is', () => {
    const sessions = Object.fromEntries(
      Array.from({length: 400}, (_value, day) => [
        `session-${day}`,
        night(
          at(1, 20) - day * DAY,
          DEFAULT_ORDER.map(key => ({key, volume_ml: 100 + day, abv: 0.123})),
        ),
      ]),
    );

    expect(JSON.stringify(build({sessions})).length).toBeLessThan(2000);
  });
});
