import type {FeatureFlag} from '@libs/FeatureFlags';

/**
 * Kiroku Plus: the whole plan in one place (docs/premium.md). Change a value
 * here and the gates, the plan's page, the ads and the limit texts follow.
 *
 * - The names are types. A gate on a feature that isn't in the table doesn't
 *   compile, and neither does an ad about one.
 * - `config/plus_plan` can override most of it without a release. It uses the
 *   same names, so a row here shows what to write there (docs/premium.md, 5.2).
 * - kiroku-api has a copy of the features. Change both. The shared vectors in
 *   `__tests__/fixtures/plusPlanVectors.json` hold the two together.
 */

/** What becomes of a feature for somebody without Plus. */
type PlusTreatment =
  /** Everybody has it, whole. */
  | 'free'
  /** Everybody has it, with a limit. Past the limit is Plus. */
  | 'friction'
  /** Everybody sees it. Using it is Plus. */
  | 'locked';

/** The lowest and the highest number an override may set. */
type PlusRange = readonly [min: number, max: number];

/** A feature that's either there or not. */
type FeatureRow = {
  treatment: PlusTreatment;
  /** The treatments an override may switch it to. */
  allowed: readonly PlusTreatment[];
  /** Off: it shows nowhere, no gate opens for it and no override counts. */
  isBuilt: boolean;
};

/** A feature with a number: how many of something a person can have. */
type LimitRow = FeatureRow & {
  /** The limit without Plus. Counts only while the treatment is `friction`. */
  free: number;
  /** The limit with Plus, and for everybody while the treatment is `free`. */
  plus: number;
  /** The limit while the plan is off: what it was before Plus. */
  base: number;
  freeRange: PlusRange;
  plusRange: PlusRange;
  /** Goes by the server's record of who has Plus, not by the phone's store. */
  isServerRecordOnly: true;
};

/** The features, in the order the plan's page lists them. */
const PLUS_FEATURES = {
  // Our own ads. `locked`: everybody without Plus gets them. `free`: nobody
  // gets any.
  AD_FREE: {
    treatment: 'locked',
    allowed: ['free', 'locked'],
    isBuilt: true,
  },
  // The six palettes named for drinks. Everybody can try them on.
  EXTRA_PALETTES: {
    treatment: 'locked',
    allowed: ['free', 'locked'],
    isBuilt: true,
  },
  // Mixing a palette of one's own. Whoever has one keeps it (3.2).
  CUSTOM_PALETTE: {
    treatment: 'locked',
    allowed: ['free', 'locked'],
    isBuilt: true,
  },
  // The coin by one's name. It's what says "Plus", so it can't be free.
  PLUS_COIN: {
    treatment: 'locked',
    allowed: ['locked'],
    isBuilt: true,
  },
  // How many crews somebody can have started. Being in one never counts.
  OWN_CREWS: {
    treatment: 'friction',
    free: 1,
    plus: 20,
    base: 20,
    allowed: ['free', 'friction', 'locked'],
    freeRange: [1, 20],
    plusRange: [1, 20],
    isServerRecordOnly: true,
    isBuilt: true,
  },
  // How many people fit into one shared session, the host included. Free for
  // now: change the treatment to `friction` and a free host has room for five.
  SHARED_SESSION_PEOPLE: {
    treatment: 'free',
    free: 5,
    plus: 40,
    base: 40,
    allowed: ['free', 'friction'],
    freeRange: [2, 40],
    plusRange: [2, 40],
    isServerRecordOnly: true,
    isBuilt: true,
  },
  // How many photos one session can hold. Never fewer than the 20 everybody had
  // before the plan.
  SESSION_PHOTOS: {
    treatment: 'friction',
    free: 20,
    plus: 40,
    base: 20,
    allowed: ['free', 'friction'],
    freeRange: [20, 60],
    plusRange: [20, 60],
    isServerRecordOnly: true,
    isBuilt: true,
  },

  // Planned (3.5). Set `isBuilt` when the feature is in the app, not before.
  // A crew's statistics over any stretch of time.
  CREW_STATS_RANGES: {
    treatment: 'locked',
    allowed: ['locked', 'free'],
    isBuilt: false,
  },
  // Year against year, one's own ranges, a page per drink.
  DEEP_STATS: {
    treatment: 'locked',
    allowed: ['locked', 'free'],
    isBuilt: false,
  },
  // The month as a story.
  MONTHLY_RECAP: {
    treatment: 'locked',
    allowed: ['locked', 'free'],
    isBuilt: false,
  },
  // Other icons for the home screen.
  APP_ICONS: {
    treatment: 'locked',
    allowed: ['locked', 'free'],
    isBuilt: false,
  },
  // The year in one PDF.
  YEAR_BOOK: {
    treatment: 'locked',
    allowed: ['locked', 'free'],
    isBuilt: false,
  },
  // A frame for one's cards on the feed.
  CARD_STYLES: {
    treatment: 'locked',
    allowed: ['locked', 'free'],
    isBuilt: false,
  },
  // The app in another colour.
  APP_ACCENT: {
    treatment: 'locked',
    allowed: ['locked', 'free'],
    isBuilt: false,
  },
  // Home screen widgets in one's palette.
  WIDGET_STYLES: {
    treatment: 'locked',
    allowed: ['locked', 'free'],
    isBuilt: false,
  },
  // The best nights on top of the profile.
  PINNED_SESSIONS: {
    treatment: 'locked',
    allowed: ['locked', 'free'],
    isBuilt: false,
  },
  // Photos kept as they were taken.
  FULL_SIZE_PHOTOS: {
    treatment: 'locked',
    allowed: ['locked', 'free'],
    isBuilt: false,
  },
  // One person pays for a whole crew.
  CREW_PLUS: {
    treatment: 'locked',
    allowed: ['locked', 'free'],
    isBuilt: false,
  },
} as const satisfies Record<string, FeatureRow | LimitRow>;

/** A feature of the plan. */
type PlusFeature = keyof typeof PLUS_FEATURES;

/** A feature with a number. */
type PlusLimitFeature = {
  [F in PlusFeature]: (typeof PLUS_FEATURES)[F] extends {base: number}
    ? F
    : never;
}[PlusFeature];

/** How loud the ads are, all of them at once. */
type PlusNudgeLevel = 'off' | 'gentle' | 'standard' | 'pushy';

/** What a level does to the pace of an ad. */
type LevelRow = {
  /** Times the quiet days after an ad. */
  cooldown: number;
  /** Times the most there can be in 30 days. */
  cap: number;
  /** Times the sessions between two ads in the feed. */
  feedGap: number;
};

/** The ads that come by themselves (docs/premium.md, 4). */
const PLUS_NUDGES = {
  level: 'standard',

  // When none of them shows, at any level.
  quiet: {
    // Hours after the last drink, or after a session ended.
    after_drink_hours: 8,
    // Days since somebody first used the app.
    first_days: 7,
    // Finished sessions there have to be first.
    first_sessions: 3,
    // Hours between two of the ones that open: `HOME_CARD` and `FULL_SCREEN`.
    between_hours: 20,
  },

  surfaces: {
    // The card on Home, between the session banner and the month.
    HOME_CARD: {
      is_on: true,
      // Quiet days after it's closed.
      cooldown_days: 4,
      max_per_30_days: 6,
    },
    // The card between friends' sessions.
    FEED_CARD: {
      is_on: true,
      // Sessions above the first one, and between one and the next.
      first_after: 4,
      every: 12,
      max_in_list: 2,
      // Quiet days after one is closed.
      cooldown_days: 3,
    },
    // The page over Home, after a finished session was looked at.
    FULL_SCREEN: {
      is_on: true,
      // Days between one and the next.
      cooldown_days: 10,
      max_per_30_days: 2,
    },
  },
} as const satisfies {
  level: PlusNudgeLevel;
  quiet: Record<string, number>;
  surfaces: Record<string, {is_on: boolean} & Record<string, number | boolean>>;
};

/** An ad that comes by itself, by where it shows. */
type PlusSurface = keyof typeof PLUS_NUDGES.surfaces;

/** The numbers in the row of a surface. */
type PlusPace<S extends PlusSurface> = Exclude<
  keyof (typeof PLUS_NUDGES.surfaces)[S],
  'is_on'
>;

/** What an override may set the numbers above to. Outside it counts as absent. */
const PLUS_NUDGE_RANGES = {
  quiet: {
    // Never under six hours, whatever is written in the override.
    after_drink_hours: [6, 72],
    first_days: [0, 60],
    first_sessions: [0, 20],
    between_hours: [1, 168],
  },
  surfaces: {
    HOME_CARD: {cooldown_days: [1, 60], max_per_30_days: [1, 30]},
    FEED_CARD: {
      first_after: [2, 50],
      every: [5, 100],
      max_in_list: [1, 5],
      cooldown_days: [1, 60],
    },
    FULL_SCREEN: {cooldown_days: [3, 90], max_per_30_days: [1, 15]},
  },
} as const satisfies {
  quiet: Record<keyof typeof PLUS_NUDGES.quiet, PlusRange>;
  surfaces: {[S in PlusSurface]: Record<PlusPace<S>, PlusRange>};
};

/** The dial. `off` takes all three away. */
const PLUS_NUDGE_LEVELS = {
  off: null,
  gentle: {cooldown: 2, cap: 0.5, feedGap: 2},
  standard: {cooldown: 1, cap: 1, feedGap: 1},
  pushy: {cooldown: 0.5, cap: 2, feedGap: 0.5},
} as const satisfies Record<PlusNudgeLevel, LevelRow | null>;

/** However loud, there are this many sessions between two ads in the feed. */
const MIN_FEED_GAP = 5;

/** Each time an ad is closed without a look, the quiet after it gets longer. */
const PLUS_DISMISSAL = {
  STRETCH: 1.5,
  // It stops growing here, or at the surface's own quiet days if they're more.
  MAX_DAYS: 14,
} as const;

/** The ads and what each is about. The texts are in `src/languages`. */
const PLUS_ADS = {
  ad_free: {feature: 'AD_FREE'},
  palette: {feature: 'CUSTOM_PALETTE'},
  spritz: {feature: 'EXTRA_PALETTES'},
  coin: {feature: 'PLUS_COIN'},
  // Only where there are crews at all.
  crews: {feature: 'OWN_CREWS', flag: 'GROUPS'},
  photos: {feature: 'SESSION_PHOTOS'},
} as const satisfies Record<string, {feature: PlusFeature; flag?: FeatureFlag}>;

/** An ad. */
type PlusAdId = keyof typeof PLUS_ADS;

export {
  MIN_FEED_GAP,
  PLUS_ADS,
  PLUS_DISMISSAL,
  PLUS_FEATURES,
  PLUS_NUDGE_LEVELS,
  PLUS_NUDGE_RANGES,
  PLUS_NUDGES,
};
export type {
  FeatureRow,
  LimitRow,
  PlusAdId,
  PlusFeature,
  PlusLimitFeature,
  PlusNudgeLevel,
  PlusPace,
  PlusRange,
  PlusSurface,
  PlusTreatment,
};
