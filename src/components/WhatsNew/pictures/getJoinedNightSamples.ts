import {set, subDays} from 'date-fns';
import type {FeedPerson} from '@components/SessionFeed/getFeedPerson';
import buildSampleSession from '@libs/buildSampleSession';
import type {SampleDrink} from '@libs/buildSampleSession';
import {PALETTES} from '@libs/SessionColorPalettes';
import CONST from '@src/CONST';
import type {Preferences, Profile} from '@src/types/onyx';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';
import SAMPLE_FACES from './sampleFaces';

const {BEER, WINE} = CONST.DRINKS.KEYS;

/** What a new account has: a unit a drink here, and orange after five of them. */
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
  session_color_palette: PALETTES.classic,
};

/** Kuba picked other colours, so the two rows can be told apart. */
const KUBA_PREFERENCES: Preferences = {
  ...PREFERENCES,
  session_color_palette: PALETTES.ocean,
};

/** Terka counts from green, and turns yellow after two. */
const TERKA_PREFERENCES: Preferences = {
  ...PREFERENCES,
  units_to_colors: {yellow: 2, orange: 10},
  session_color_palette: {
    ...PALETTES.classic,
    yellow: PALETTES.classic.green,
    orange: PALETTES.classic.yellow,
  },
};

/** The person themselves goes by "You", so the name isn't shown. */
const OWN_PROFILE: Profile = {
  display_name: '',
  photo_url: SAMPLE_FACES.hills,
};
const KUBA: Profile = {display_name: 'Kuba', photo_url: SAMPLE_FACES.sunset};
const TERKA: Profile = {display_name: 'Terka', photo_url: SAMPLE_FACES.waves};

const OWN_DRINKS: SampleDrink[] = [
  [5, BEER],
  [60, BEER],
  [115, BEER],
  [170, WINE],
];
const KUBA_DRINKS: SampleDrink[] = [
  [5, BEER],
  [50, BEER],
  [95, BEER],
  [140, BEER],
  [185, WINE],
  [225, WINE],
];
const TERKA_DRINKS: SampleDrink[] = [
  [5, BEER],
  [60, BEER],
  [115, BEER],
  [170, BEER],
];

type SamplePersonParams = {
  /** What tells them from the others. Nobody's: it's never looked up */
  name: string;

  isOwn?: boolean;
  profile: Profile;
  preferences: Preferences;
  start: Date;
  minutes: number;
  drinks: SampleDrink[];
};

function buildSamplePerson({
  name,
  isOwn = false,
  profile,
  preferences,
  start,
  minutes,
  drinks,
}: SamplePersonParams): FeedPerson {
  const ownerID = `whats-new-sample-${name}`;
  return {
    item: {
      ownerID,
      sessionId: `${ownerID}-session`,
      isOwn,
      session: buildSampleSession(ownerID, start, minutes, drinks),
    },
    profile,
    preferences,
  };
}

type JoinedNightSamples = {
  /** Who is on the joint card, the person themselves first */
  people: FeedPerson[];

  /** Whose the ordinary card under it is */
  friend: FeedPerson;
};

/**
 * The nights in the picture of joined sessions (docs/whats-new.md, 8.2): the
 * evening two people had together yesterday, and a friend's from the day before.
 * Nothing here is anybody's, not even the row that says "You".
 *
 * @param today - The user's (`useToday`), so the days stay "Yesterday" and "2
 *   days ago" however old the release is.
 */
function getJoinedNightSamples(today: Timestamp): JoinedNightSamples {
  const at = (daysAgo: number, hours: number, minutes: number) =>
    set(subDays(today, daysAgo), {
      hours,
      minutes,
      seconds: 0,
      milliseconds: 0,
    });
  return {
    people: [
      buildSamplePerson({
        name: 'you',
        isOwn: true,
        profile: OWN_PROFILE,
        preferences: PREFERENCES,
        start: at(1, 19, 30),
        minutes: 201,
        drinks: OWN_DRINKS,
      }),
      buildSamplePerson({
        name: 'kuba',
        profile: KUBA,
        preferences: KUBA_PREFERENCES,
        start: at(1, 19, 0),
        minutes: 252,
        drinks: KUBA_DRINKS,
      }),
    ],
    friend: buildSamplePerson({
      name: 'terka',
      profile: TERKA,
      preferences: TERKA_PREFERENCES,
      start: at(2, 22, 0),
      minutes: 210,
      drinks: TERKA_DRINKS,
    }),
  };
}

export default getJoinedNightSamples;
export type {JoinedNightSamples};
