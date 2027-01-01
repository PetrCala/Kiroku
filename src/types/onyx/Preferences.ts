import type {TupleToUnion} from 'type-fest';
import type CONST from '@src/CONST';
import type DeepValueOf from '@src/types/utils/DeepValueOf';
import type Locale from './Locale';
import type {DrinkKey} from './Drinks';
import type {UserID} from './OnyxCommon';

/** Theme of the application */
type Theme = DeepValueOf<typeof CONST.THEME>;

/** A model mapping units to session colors */
type UnitsToColors = {
  /** At maximum how many units a session is still yellow */
  yellow: number;

  /** At maximum how many units a session is still orange */
  orange: number;
};

/** A model mapping drinks to unit values */
type DrinksToUnits = Record<DrinkKey, number>;

/** A model mapping session band names to hex colors */
type SessionColorPalette = {
  /** Hex color for zero-unit (green) band */
  green: string;

  /** Hex color for low-unit (yellow) band */
  yellow: string;

  /** Hex color for mid-unit (orange) band */
  orange: string;

  /** Hex color for high-unit (red) band */
  red: string;

  /** Hex color for blackout sessions */
  black: string;
};

/** The hour a day starts at, 0 (midnight) to 12 */
type DayStartHour = TupleToUnion<typeof CONST.DAY_BOUNDARY.HOURS>;

/** The usual serving of one drink type */
type UsualServing = {
  /** The drink type */
  key: DrinkKey;

  /** Volume in millilitres */
  volume_ml: number;

  /** Strength as a fraction (0.05 for 5%), like a session entry has it */
  abv: number;
};

/**
 * What the user usually drinks (docs/onboarding.md §4.1). Written whole each
 * time. The database drops empty lists, so read it through
 * `normalizeUsualDrinks` and never as it is stored.
 */
type UsualDrinks = {
  /** The drinks in the order picked. Empty when skipped or cleared. */
  order: DrinkKey[];

  /** When the order was last answered, a skip included (ms since the epoch).
   *  0 when it never was and only a serving is saved. */
  order_at: number;

  /** The servings that differ from their type's default. A list and not a map:
   *  preferences are merged deeply, and a map would keep the serving of a drink
   *  that is no longer picked. */
  servings: UsualServing[];
};

/** User's preferences */
type Preferences = {
  /** User's preferred first day of week */
  first_day_of_week: string;

  /** Preferences that determine at how many units the session color should change */
  units_to_colors: UnitsToColors;

  /** Preferences that determine how many units each drink equals to */
  drinks_to_units: DrinksToUnits;

  /** User's preferred locale */
  locale?: Locale;

  /** User's preferred theme */
  theme?: Theme;

  /** User's selected session color palette */
  session_color_palette?: SessionColorPalette;

  /** The user's saved custom palette slot, independent of the active
   *  session_color_palette. Lets the user switch to a preset and back without
   *  losing the colors they hand-picked. */
  custom_session_color_palette?: SessionColorPalette;

  /** When true, other users' sessions are rendered using the viewer's own
   *  palette instead of each owner's palette. Undefined/false preserves the
   *  original behavior (each user's own palette is shown). */
  use_own_palette_for_others?: boolean;

  /** When true and the OS-level location permission is granted, each drink
   *  added to a LIVE session is tagged with the user's current GPS location.
   *  Off by default. Edit-session adds never capture location regardless. */
  track_location_during_sessions?: boolean;

  /** Whether the user permits Crashlytics/Performance diagnostic collection.
   *  Undefined/true means enabled (legitimate-interest default); false is an
   *  explicit opt-out. Only ever takes effect when the build flag
   *  CONFIG.SEND_CRASH_REPORTS is also true. */
  crash_reporting_enabled?: boolean;

  /** Whether the user lets the app report how it's used: the events in
   *  `libs/ProductEvents` and nothing else. Strictly opt-in, so absent or
   *  false means nothing is collected. The server checks it too. */
  usage_data_enabled?: boolean;

  /** True once the user has answered the one-time location-tagging soft-ask
   *  shown at live-session start. Gates that prompt so it appears at most once
   *  per account; undefined means it has not been shown yet. */
  location_prompt_seen?: boolean;

  /** Whether the user has opted in to marketing emails (product news and
   *  tips). Strictly opt-in (GDPR consent basis): undefined/false means no
   *  consent and no marketing email may be sent. The server timestamps
   *  consent changes for accountability. */
  email_marketing_consent?: boolean;

  /** Account-wide switch for push notifications. Undefined/true means on (the
   *  OS permission prompt is the opt-in); false stops every push to every
   *  device. Read server-side before each send. */
  push_notifications_enabled?: boolean;

  /** Push notifications for friend requests (received, and accepted).
   *  Undefined/true means on. Only applies while push_notifications_enabled
   *  is on. */
  push_friend_requests_enabled?: boolean;

  /** Push notifications for invitations to a shared session. Undefined/true
   *  means on. Only applies while push_notifications_enabled is on. */
  push_session_invites_enabled?: boolean;

  /** Push notifications for invites to a group. Undefined/true means on. Only
   *  applies while push_notifications_enabled is on. */
  push_group_invites_enabled?: boolean;

  /** Push notifications about a friend who might be nearby. Undefined/true
   *  means on. Only applies while push_notifications_enabled is on. */
  push_friend_nearby_enabled?: boolean;

  /** Whether nearby friends is turned on (docs/nearby-join.md). Absent means
   *  off. It counts only on the device `nearby_device` names. */
  nearby_enabled?: boolean;

  /** The one device nearby friends is turned on for, as the SHA-256 of its id
   *  (`src/libs/Nearby/deviceHash`), because every device gets to read this.
   *  On any other device it reads as off. */
  nearby_device?: string;

  /** The friends the user picked for nearby friends. Absent means none. A
   *  match also takes the friend picking them. */
  nearby_friends?: Record<UserID, true>;

  /** After how many hours of inactivity the server's sweep auto-closes this
   *  user's ongoing sessions. `'never'` is an explicit opt-out; undefined
   *  falls back to the global `config.auto_close_default_hours`. Written by
   *  kiroku-api, read-only here. */
  auto_close_sessions_after_hours?: number | 'never';

  /** Who a NEW session is visible to when it starts (feed spec 4.4). Absent
   *  means `friends`. The app stamps it on the sessions it creates, and the
   *  server applies it to a new session that arrives without a visibility
   *  (older app versions, the watch). Never changes an existing session. */
  default_session_visibility?: DeepValueOf<typeof CONST.SESSION.VISIBILITY>;

  /** When the user went past the one-time screen that introduces the Home
   *  feed (ms since the epoch). Stored per account, so the screen shows once
   *  per person and not once per device. Absent means not seen yet. */
  feed_intro_seen_at?: number;

  /** The newest version whose what's new screen this account has seen, as
   *  "1.0.8" (docs/whats-new.md). An account starts with the version it was
   *  made on. Absent means it's from before that screen. The server keeps the
   *  highest it was ever sent. */
  whats_new_seen_version?: string;

  /** The hour this person's day starts at (docs/day-boundary.md). Absent means
   *  they haven't chosen yet, which counts as midnight. Somebody who chose
   *  midnight has a 0. Friends receive it with the drawing preferences, because
   *  it decides which day a session of theirs is on. */
  day_start_hour?: DayStartHour;

  /** What the user usually drinks, from the onboarding step or Settings.
   *  Absent when they were never asked. Friends don't see it. */
  usual_drinks?: UsualDrinks;
};

/** A collection of preferences of multiple users */
type PreferencesList = Record<UserID, Preferences>;

export default Preferences;
export type {
  DayStartHour,
  UnitsToColors,
  DrinksToUnits,
  PreferencesList,
  Theme,
  SessionColorPalette,
  UsualDrinks,
  UsualServing,
};
