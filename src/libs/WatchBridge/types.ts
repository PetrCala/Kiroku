import type {TimeBucket} from '@libs/DrinkRanking/types';
import type {DrinkKey, SessionVisibility} from '@src/types/onyx';
import type Locale from '@src/types/onyx/Locale';
import type {
  DayStartHour,
  DrinksToUnits,
  SessionColorPalette,
  UnitsToColors,
} from '@src/types/onyx/Preferences';

/** A serving in the shape the session entries have it. */
type WatchServing = {
  volume_ml: number;

  /** As a fraction (0..1) */
  abv: number;
};

/**
 * What the watch needs to know about the user to draw its screens and log the
 * drink the phone would (docs/apple-watch.md §6). The watch has a default for
 * every field, so one that isn't known yet is left out rather than guessed.
 * Decoded by ios/KirokuWatchCore/Sources/KirokuWatchCore/WatchProfile.swift.
 */
type WatchProfile = {
  /** Units per drink type. Left out until the preferences are here */
  units?: DrinksToUnits;

  /** Every drink type, most likely first, by when the session started */
  orders: Record<TimeBucket, DrinkKey[]>;

  /** What each type was last had in, in any session but the live one */
  servings: Partial<Record<DrinkKey, WatchServing>>;

  /** The five colours of the session palette, as hex */
  palette: SessionColorPalette;

  /** Up to how many units a session is yellow and orange */
  unitsToColors?: UnitsToColors;

  /** The language the app is shown in */
  locale: Locale;

  /** Who sees a new session. Left out when the user never chose */
  visibility?: SessionVisibility;

  /**
   * After how many hours without a drink the server closes a session by itself.
   * Left out when it doesn't
   */
  autoCloseHours?: number;

  /**
   * The hour the user's day starts at, which a session's default name goes by
   * (docs/day-boundary.md, 6). Left out at midnight
   */
  dayStartHour?: DayStartHour;
};

/**
 * The credential payload JS hands to the native `WatchBridge` module, which
 * forwards it to the watch via `WCSession.updateApplicationContext`. Every
 * value must be plist-safe (no null/undefined properties); the ongoing session
 * travels as a JSON string and is decoded on the watch
 * (ios/Kiroku Watch App/Connectivity/SessionConnectivity.swift).
 */
type WatchCredentialPayload = {
  /** Firebase ID token the watch sends as its Bearer header */
  idToken: string;

  /** Firebase uid the token belongs to */
  uid: string;

  /** Token expiry as epoch milliseconds */
  expiresAt: number;

  /** Which kiroku-api backend this build talks to */
  apiEnv: 'dev' | 'prod';

  /** JSON string of the whitelisted ongoing-session fields; omitted when none */
  ongoingSession?: string;

  /**
   * Whether new sessions are written as Sessions v2 (`SESSIONS_V2_SCHEMA`), so
   * a session the watch starts on its own takes the same shape
   */
  sessionsV2Schema: boolean;

  /**
   * Whether the watch shows its rebuilt screens (`WATCH_REBUILD`, which counts
   * only while `SESSIONS_V2_SCHEMA` is on)
   */
  watchRebuild: boolean;

  /**
   * JSON string of the `WatchProfile`. Only the rebuilt screens read it, so it
   * is left out while they are off
   */
  profile?: string;
};

/** The native module surface (ios/kiroku/WatchBridge.swift) */
type WatchBridgeModule = {
  updateCredential: (payload: WatchCredentialPayload) => void;
  clearCredential: () => void;
};

export type {
  WatchBridgeModule,
  WatchCredentialPayload,
  WatchProfile,
  WatchServing,
};
