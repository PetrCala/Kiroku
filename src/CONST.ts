import {sub as dateSubtract} from 'date-fns';
import Config from 'react-native-config';
import * as KeyCommand from 'react-native-key-command';
import {getDeviceTimezone} from './libs/TimezoneUtils';

// Creating a default array and object this way because objects ({}) and arrays ([]) are not stable types.
// Freezing the array ensures that it cannot be unintentionally modified.
const EMPTY_ARRAY = Object.freeze([]);
const EMPTY_OBJECT = Object.freeze({});
const CURRENT_YEAR = new Date().getFullYear();
const PLATFORM_OS_MACOS = 'Mac OS';
const PLATFORM_IOS = 'iOS';
const ANDROID_PACKAGE_NAME = 'com.alcohol_tracker';
const KIROKU_URL = 'https://kiroku.cz';
const PULL_REQUEST_NUMBER = Config?.PULL_REQUEST_NUMBER ?? '';
const MIN_DATE = dateSubtract(new Date(), {years: 20});

const keyModifierControl =
  KeyCommand?.constants?.keyModifierControl ?? 'keyModifierControl';
const keyModifierCommand =
  KeyCommand?.constants?.keyModifierCommand ?? 'keyModifierCommand';
const keyModifierShiftControl =
  KeyCommand?.constants?.keyModifierShiftControl ?? 'keyModifierShiftControl';
const keyModifierShiftCommand =
  KeyCommand?.constants?.keyModifierShiftCommand ?? 'keyModifierShiftCommand';
const keyInputEscape =
  KeyCommand?.constants?.keyInputEscape ?? 'keyInputEscape';
const keyInputEnter = KeyCommand?.constants?.keyInputEnter ?? 'keyInputEnter';
const keyInputUpArrow =
  KeyCommand?.constants?.keyInputUpArrow ?? 'keyInputUpArrow';
const keyInputDownArrow =
  KeyCommand?.constants?.keyInputDownArrow ?? 'keyInputDownArrow';
const keyInputLeftArrow =
  KeyCommand?.constants?.keyInputLeftArrow ?? 'keyInputLeftArrow';
const keyInputRightArrow =
  KeyCommand?.constants?.keyInputRightArrow ?? 'keyInputRightArrow';

// describes if a shortcut key can cause navigation
const KEYBOARD_SHORTCUT_NAVIGATION_TYPE = 'NAVIGATION_SHORTCUT';

/** Drinking session types */
const SESSION_TYPES = {
  LIVE: 'live',
  EDIT: 'edit',
} as const;

const CONST = {
  ANIMATED_TRANSITION: 300,
  // Safety-net upper bound for a screen's entry transition. Deferred heavy
  // content flips on at `transitionEnd`; this only matters if that event never
  // fires for a given platform/modal presentation.
  SCREEN_TRANSITION_END_TIMEOUT: 1000,
  APP_DOWNLOAD_LINK: `${KIROKU_URL}/get`,
  APP_URLS: {
    DEV: 'https://dev.kiroku.cz',
    STAGING: 'https://staging.kiroku.cz',
    ADHOC: 'https://adhoc.kiroku.cz',
    TEST: 'https://test.kiroku.cz',
  },
  KIROKU_URL,
  GITHUB_URL: 'https://github.com/PetrCala/Kiroku',
  DISCORD_INVITE_URL: 'https://discord.gg/PjvUFkuwMv',
  SUPPORT_URL: `${KIROKU_URL}/support`,
  CURRENT_TERMS_VERSION: 1,
  GITHUB_RELEASE_URL:
    'https://api.github.com/repos/PetrCala/Kiroku/releases/latest',
  API_REQUEST_TYPE: {
    READ: 'read',
    WRITE: 'write',
    MAKE_REQUEST_WITH_SIDE_EFFECTS: 'makeRequestWithSideEffects',
  },
  AUTO_AUTH_STATE: {
    NOT_STARTED: 'not-started',
    SIGNING_IN: 'signing-in',
    JUST_SIGNED_IN: 'just-signed-in',
    FAILED: 'failed',
  },
  APP_STATE: {
    ACTIVE: 'active',
    BACKGROUND: 'background',
    INACTIVE: 'inactive',
  },
  // Compile-time feature-flag defaults. Read through `FeatureFlags.isEnabled`
  // or `useFeatureFlag`, never directly: a remote override in the global config
  // (`config/feature_flags/<FLAG>`) wins over these. See
  // contributingGuides/FEATURE_FLAGS.md.
  FEATURES: {
    // The live session on the lock screen (Sessions v2, RFC §8): the iOS Live
    // Activity and the Android ongoing notification. One flag for both,
    // because decision 16 ships them together. Off for store installs until
    // both have been seen working on a real device; test installs have it on
    // (`INTERNAL_BUILD_FEATURES`).
    LIVE_SESSION_LOCK_SCREEN: false,
    // Session writes as small idempotent ops (Sessions v2, RFC §5). On for
    // everyone since 1.0.5. Turning it off puts every write on the
    // whole-session path, which is why that path is still in place.
    SESSION_OPS: true,
    // New sessions are written as Sessions v2 (RFC §4): `schema_version: 2`, a
    // default name, `visibility`, and drinks as `entries` instead of buckets.
    // The capture UI (servings, timeline, undo, retro-add) needs this flag and
    // a schema 2 session (`useShouldShowCaptureUI`), since the backfill made
    // old sessions schema 2 too. On for everyone since 1.0.5, together with
    // `SESSION_OPS`: ops can only name a drink that has an id. Legacy sessions
    // read through the adapter either way.
    SESSIONS_V2_SCHEMA: true,
    // The session feed below the calendar on Home (Sessions v2 RFC §10): the
    // cards, the friends drinking now, and the paged loading of older
    // sessions. On for everyone since 1.0.5. The paged read and the windowed
    // app open it rides on don't depend on it.
    SESSION_FEED: true,
    // Shared sessions (Sessions v2 W6a, RFC §7): joining one live session by
    // QR code, link, code or friend invite, and logging drinks into it
    // together. Off in every build, internal ones included, because the join
    // and invite routes are not on production yet, so it is deliberately not
    // in `INTERNAL_BUILD_FEATURES`. It only counts while `SESSION_OPS` and
    // `SESSIONS_V2_SCHEMA` are on too (shared writes are ops only); read it
    // through `useSharedSessionsEnabled` or `isSharedSessionsEnabled`.
    SHARED_SESSIONS: false,
    // Gives some flags to a share of accounts instead of everybody
    // (docs/experiments.md §2). While it's off the app ignores
    // `config/experiments`. It can't be experimented on itself.
    EXPERIMENTS: false,
    // The short list of things the app reports about its own use, for people
    // who switched that on in Settings > Privacy (docs/experiments.md §3). The
    // privacy policy and the store forms have to say so before this is on in
    // any build that reaches the stores (§4).
    PRODUCT_EVENTS: false,
    // Changes nothing. An experiment on it shows whether the split, the
    // counting and the readout agree (docs/experiments.md §7).
    AA_CHECK: false,
    // The notification center (docs/notifications.md): the bell on Home with
    // its number, and the list behind it. Off in every build, internal ones
    // included, until kiroku-api's notification routes are on production.
    NOTIFICATION_BELL: false,
    // Nearby friends (docs/nearby-join.md): tells two friends who picked each
    // other that both have a session running in the same part of town. Off in
    // every build, internal ones included, until the API and the store forms
    // are in place. It counts only while shared sessions are on; read it
    // through `useNearbyFriendsEnabled` or `isNearbyFriendsEnabled`.
    NEARBY_FRIENDS: false,
    // Groups, shown to people as "Crews" (docs/groups.md): the strip on the
    // Friends tab, a group's page, the month comparison and the join link. Off
    // in every build, internal ones included, until kiroku-api's group routes
    // are on production. Read it through `useGroupsEnabled` or
    // `isGroupsEnabled`. Whatever starts or joins a session from a group also
    // needs shared sessions (`useGroupSessionsEnabled`).
    GROUPS: false,
    // Friend suggestions (docs/friend-suggestions.md): "People you may know" on
    // Home, "Add friend" on a stranger's profile and the two switches in
    // Settings > Privacy. Off in every build, internal ones included, until
    // kiroku-api's suggestion routes are on production.
    FRIEND_SUGGESTIONS: false,
    // The rebuilt Apple Watch app (docs/apple-watch.md §8). The watch can't
    // read flags, so `libs/WatchBridge` sends it the answer, and it shows its
    // old screens while that is no. Off in every build, internal ones
    // included: only a remote override turns it on. It counts only while
    // `SESSIONS_V2_SCHEMA` is on too: the new screens log into v2 sessions.
    WATCH_REBUILD: false,
    // The day boundary (docs/day-boundary.md): everybody chooses the hour their
    // day starts at, so a session started at 01:30 counts on the evening it
    // belongs to. Off, every day starts at midnight, whatever somebody has
    // chosen. Off in every build, internal ones included, until kiroku-api
    // stores the choice on production. Read it through `useDayStartHour` or
    // `DayBoundary`.
    DAY_BOUNDARY: false,
    // Kiroku Plus (docs/premium.md): the plan's page, the gates, the ads and
    // the coin. With it off every gate is open and every limit is what it was
    // before. Off in every build, internal ones included, until the store
    // products and kiroku-api's side are in place. Read it through `usePlus`.
    KIROKU_PLUS: false,
    // Which of Plus's two balances: with it on, `variant_b` in
    // `config/plus_plan` counts too. Does nothing by itself.
    KIROKU_PLUS_B: false,
    // The Statistics tab as one screen about one period (docs/statistics.md),
    // in place of the four tabs with their Skia charts. Off in store builds
    // until testers have used it for a while; the old tabs go once it's on for
    // everyone.
    NEW_STATISTICS: false,
    // First-run setup (docs/onboarding.md): the question what somebody usually
    // drinks, the same picker in Settings, the first-drink list on Home, and
    // the pick's say in the order and the servings drinks are offered in. Off
    // in every build, internal ones included, because production's API doesn't
    // accept the `usual_drinks` preference yet and drops it at the next app
    // open, so it is deliberately not in `INTERNAL_BUILD_FEATURES`.
    FIRST_RUN_SETUP: false,
    // Joined sessions: each person keeps a session of their own, and a link
    // between them says they were out together. Unlike `SHARED_SESSIONS` there
    // is no common session and no host. On for everyone since 1.0.6. It only
    // counts while `SESSION_OPS` and `SESSIONS_V2_SCHEMA` are on too (a round
    // is an op, and names drinks by id); read it through
    // `useJoinedSessionsEnabled` or `isJoinedSessionsEnabled`.
    JOINED_SESSIONS: true,
    // The morning recap (docs/morning-recap.md): a full screen that opens the
    // day after a live session was left running, asks what's missing and ends
    // it. Off for store installs until it has been judged on real mornings;
    // test installs have it on (`INTERNAL_BUILD_FEATURES`). Its writes are ops,
    // so read it through `useMorningRecapEnabled` or `isMorningRecapEnabled`.
    MORNING_RECAP: false,
    // The session replay (docs/session-replay.md): a friend's session page
    // arrives empty and the night plays once on its number, and the switch for
    // it in Settings > Preferences. Off in every build, internal ones included,
    // until it has been seen on a phone, so it is deliberately not in
    // `INTERNAL_BUILD_FEATURES`. A session page reads it through
    // `useSessionReplay`.
    SESSION_REPLAY: false,
    // The Apple Watch stays signed in without the phone: the phone gives it a
    // single-use link code, and the watch trades that for a sign-in of its own
    // that can only log drinks. While it's off the watch gets the phone's
    // one-hour token, and one that was linked goes back to that. Off in every
    // build, internal ones included, until kiroku-api's watch routes are on
    // production and a real phone and watch have been seen linking. Turn it on
    // only with a remote override, not through `INTERNAL_BUILD_FEATURES`: the
    // app reads `false` until it knows its build type, and that unlinks a watch.
    WATCH_STANDALONE: false,
    // What's new (docs/whats-new.md): the screen that opens once after a big
    // release, and the page with every version's notes in Settings > About. Off
    // in every build, internal ones included, until the screen has been checked
    // on an iPhone, an Android phone and the web (§10): one that opens by itself
    // and misbehaves reaches every tester at once. Petr turns it on, for
    // internal builds first.
    WHATS_NEW: false,
    // The start button on Home asks which day it was instead of "Live or Edit?",
    // opens a running session straight away, and a tap on an empty day of the
    // user's own calendar adds to that day (docs/home-day-menu.md). Off for
    // store installs until testers have used it; test installs have it on
    // (`INTERNAL_BUILD_FEATURES`). Where a session was opened from is recorded
    // with `PRODUCT_EVENTS`, whatever this says.
    HOME_DAY_MENU: false,
  },
  // The flags an experiment may split. Only a flag whose two sides can be
  // swapped at any moment belongs here, so never one that decides how data is
  // written. `FeatureFlags` checks the names against `FEATURES` at compile
  // time. See docs/experiments.md.
  EXPERIMENT_READY_FLAGS: [
    'SESSION_FEED',
    'AA_CHECK',
    'KIROKU_PLUS',
    'KIROKU_PLUS_B',
  ],
  // Defaults that replace `FEATURES` on internal test installs: TestFlight and
  // the Play internal track, which `getEnvironment()` reports as staging. The
  // store install of the same binary keeps `FEATURES`, and a remote override
  // still wins over both, so `false` in `config/feature_flags` stays the kill
  // switch for testers too. Keys must be `FEATURES` keys. See
  // contributingGuides/FEATURE_FLAGS.md.
  INTERNAL_BUILD_FEATURES: {
    // What's left of the Sessions v2 revamp, so testers use it on production
    // data before it reaches the stores.
    LIVE_SESSION_LOCK_SCREEN: true,
    // The new screen is best judged with a long history, which the accounts
    // made for testing don't have.
    NEW_STATISTICS: true,
    // It can only be judged the morning after a night out. Test installs run on
    // production, so what it saves there ends real sessions.
    MORNING_RECAP: true,
    // It's about the first tap of an evening and of the morning after, so it
    // takes real ones to judge.
    HOME_DAY_MENU: true,
  },
  // When somebody's day starts (docs/day-boundary.md).
  DAY_BOUNDARY: {
    // Every hour that can be chosen, and all that kiroku-api takes. 0 is
    // midnight, which is also what somebody who hasn't chosen has.
    HOURS: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    MIDNIGHT: 0,
    // What the app proposes. Nobody gets it without choosing it.
    SUGGESTED_HOUR: 6,
  },
  // Friend suggestions (docs/friend-suggestions.md, 4).
  FRIEND_SUGGESTIONS: {
    // The row comes after this many of the feed's cards, or after the last one
    // where there are fewer. Sessions had together are one card.
    AFTER_SESSION: 2,
    // After this many days on screen without a tap or a swipe the row stays
    // away for `REST_DAYS`.
    UNTOUCHED_DAYS: 5,
    REST_DAYS: 14,
    // "Hide for 30 days". The server counts them itself.
    SNOOZE_DAYS: 30,
    // How long to wait after a read before the next one may start (ms), whatever
    // became of it. An answer is good for the day, so this is for the ones that
    // didn't come, and for a phone whose clock is days off the server's.
    READ_RETRY_INTERVAL: 10 * 60 * 1000,
  },
  // The session replay (docs/session-replay.md, 4). Times are in ms.
  SESSION_REPLAY: {
    // A play takes `PLAY_BASE` and `PLAY_PER_DRINK` for each block of the
    // strip, and never more than `PLAY_MAX`.
    PLAY_BASE: 400,
    PLAY_PER_DRINK: 80,
    PLAY_MAX: 1400,
    // One block landing.
    GROW: 140,
    // How many played sessions to remember per user, the latest ones.
    PLAYED_LIMIT: 500,
    // A timed night (docs/session-replay.md, 8): a session logged live with at
    // least `TIMED_MIN_SPAN` from its first drink to its last, which makes two
    // groups of drinks at least (the recap's `GROUP_WINDOW`). Over
    // `TIMED_MAX_SPAN` it's as a rule a forgotten session used again later,
    // as in the recap, and it plays as a plain night.
    TIMED_MIN_SPAN: 30 * 60 * 1000,
    TIMED_MAX_SPAN: 16 * 60 * 60 * 1000,
    // The least time between two blocks landing on a timed night, in ms. A
    // night that can't keep to it lands evenly.
    MIN_GAP: 45,
    // The clock of a timed night moves in steps this long, of the night's time.
    CLOCK_STEP: 5 * 60 * 1000,
    // A photo stepping in on a timed night (docs/session-replay.md, 9): it
    // fades in over the photo shown so far, over this long.
    PHOTO_FADE: 220,
    // How much larger the first photo starts on a play where no photo steps
    // in, settling to its size over the play.
    ZOOM: 0.06,
  },
  // The morning recap (docs/morning-recap.md). Times are in ms.
  MORNING_RECAP: {
    // A night is over once the device's clock has passed this hour. The same for
    // everybody: it isn't the hour the user's day starts at (`DAY_BOUNDARY`).
    MORNING_HOUR: 6,
    // How long ago the last drink was. Under the lower limit the night may
    // still be going on. Over the upper one it isn't last night any more.
    MIN_LAST_DRINK_AGE: 4 * 60 * 60 * 1000,
    MAX_LAST_DRINK_AGE: 30 * 60 * 60 * 1000,
    // From the first drink to the last. Longer than this, it's as a rule a
    // forgotten session that was used again the next night.
    MAX_SPAN: 16 * 60 * 60 * 1000,
    // One group of drinks logged between these hours was typed in afterwards.
    TYPED_IN_FROM_HOUR: 6,
    TYPED_IN_TO_HOUR: 12,
    // Drinks this close to the first of their group are one group.
    GROUP_WINDOW: 10 * 60 * 1000,
    // A stretch without a drink this long is asked about. The longest ones win.
    MIN_GAP: 90 * 60 * 1000,
    MAX_GAPS: 2,
    // One added drink after another. `MIN_MEASURED` and under
    // `MIN_DRINKS` the night doesn't tell, and `DEFAULT` holds.
    PACE: {
      MIN: 20 * 60 * 1000,
      MAX: 45 * 60 * 1000,
      DEFAULT: 30 * 60 * 1000,
      MIN_MEASURED: 10 * 60 * 1000,
      MIN_DRINKS: 3,
    },
    // How far past the last logged drink an added one may land.
    MAX_AFTER_LAST_DRINK: 3 * 60 * 60 * 1000,
    // Rough times are rounded to this.
    ROUND_TO: 5 * 60 * 1000,
    // The line of the night: how long it is at least, and past how many hours
    // only every second one is named.
    LINE_MIN_HOURS: 4,
    LINE_MAX_NAMED_HOURS: 8,
    // How long a session counts as done. Far past `MAX_LAST_DRINK_AGE`.
    KEEP_DONE: 30 * 24 * 60 * 60 * 1000,
    // How long the recap waits for the server before it gives up: to open by
    // itself after a return to the app, and to end a session.
    SYNC_WAIT: 5 * 1000,
    // The bar on Home after a save: how long it stays, how long with a screen
    // reader on or while it's pointed at, and how old a save may be to get one.
    ENDED_BAR_TIME: 8 * 1000,
    ENDED_BAR_TIME_EXTENDED: 30 * 1000,
    ENDED_BAR_MAX_AGE: 60 * 1000,
  },
  // The release notes inside the app (docs/whats-new.md).
  WHATS_NEW: {
    // The first version that can open its notes by itself. Older ones are only
    // on the page.
    FIRST_VERSION: '1.0.8',
    // How many versions the page shows, the newest ones.
    PAGE_LIMIT: 12,
  },
  // The notification center (docs/notifications.md).
  NOTIFICATIONS: {
    // What a notification is about. All but `announcement` mirror kiroku-api
    // `lib/notifications/registry.ts`. How each one looks and where it leads
    // is in `src/libs/NotificationCenter/definitions.ts`.
    TYPE: {
      FRIEND_REQUEST_RECEIVED: 'friend_request_received',
      FRIEND_REQUEST_ACCEPTED: 'friend_request_accepted',
      FRIEND_VIA_INVITE_LINK: 'friend_via_invite_link',
      SESSION_INVITE: 'session_invite',
      JOINED_INVITE: 'joined_invite',
      SESSION_AUTO_CLOSED: 'session_auto_closed',
      GROUP_INVITE: 'group_invite',
      GROUP_MEMBER_JOINED: 'group_member_joined',
      GROUP_ROLE_CHANGED: 'group_role_changed',
      ANNOUNCEMENT: 'announcement',
      // Nearby friends never leave a record on the server
      // (docs/nearby-join.md, L11): these two only ever come from the matches
      // the app holds in memory, and in a push.
      FRIEND_NEARBY: 'friend_nearby',
      FRIEND_NEARBY_ASK: 'friend_nearby_ask',
    },
    PAGE_SIZE: 20,
  },
  // Session op types (Sessions v2 RFC §5.1). Mirrors kiroku-api
  // `lib/sessions/ops.ts`, which rejects anything else.
  SESSION_OP: {
    TYPE: {
      PING: 'ping',
      START: 'start',
      END: 'end',
      // A session's start, end and timezone together (RFC §5.1). Apart from
      // `start`/`end`, which are lifecycle ops.
      SET_TIMES: 'set_times',
      ADD_ENTRY: 'add_entry',
      EDIT_ENTRY: 'edit_entry',
      DELETE_ENTRY: 'delete_entry',
      ADD_ROUND: 'add_round',
      // Takes back a round poured in a joined session, from everybody at once.
      REMOVE_ROUND: 'remove_round',
      DECLINE_ENTRY: 'decline_entry',
      CLAIM_ENTRY: 'claim_entry',
      SET_NOTE: 'set_note',
      SET_CAPTION: 'set_caption',
      SET_BLACKOUT: 'set_blackout',
      SET_VISIBILITY: 'set_visibility',
      RENAME: 'rename',
      ADD_PHOTO: 'add_photo',
      REMOVE_PHOTO: 'remove_photo',
      CLOSE: 'close',
      REMOVE_MEMBER: 'remove_member',
      TRANSFER_ADMIN: 'transfer_admin',
      SET_MEMBERS_CAN_INVITE: 'set_members_can_invite',
      LEAVE: 'leave',
      DELETE_COPY: 'delete_copy',
      CREATE_JOIN_CODE: 'create_join_code',
      INVITE: 'invite',
      JOIN: 'join',
      RESPOND_INVITE: 'respond_invite',
    },
  },
  // Registry of features gated behind a subscription tier. Read via the pure
  // `getFeatureAccess` resolver (`@libs/Entitlements`) and the `useFeatureAccess`
  // hook. Never branch on this object directly at call sites.
  //
  // - `tier`: `'free'` is always unlocked; `'plus'` is locked only when the
  //   premium gates are active (dev/staging today, production at v1.1) AND the
  //   user is not a supporter.
  // - `availabilityFlag` (optional): a `CONST.FEATURES` key. When that flag is
  //   off the feature is treated as not-in-build (unavailable), which wins over
  //   every gate, including the dev override.
  PREMIUM_FEATURES: {
    CUSTOM_COLOR_PALETTE: {tier: 'plus'},
  },
  // Tip-jar consumable IAP product ids, cheapest first: the order here is the
  // display order on the Support screen. Must stay in step with the products
  // created in App Store Connect by `scripts/asc-tips.mjs`, because StoreKit
  // silently omits any id it does not recognize. A tip unlocks nothing; see
  // contributingGuides/TIP_JAR.md. `kiroku.tipjar.pint` is the middle tier,
  // shown as "Beer" since the rename: ids are burn-once, so the old spelling
  // stays in the id forever and no user ever sees it.
  TIPS: {
    PRODUCT_IDS: [
      'kiroku.tipjar.small_beer',
      'kiroku.tipjar.pint',
      'kiroku.tipjar.round',
    ],
  },
  APP_UPDATE: {
    // How long the dismiss update button should hide the window for
    DISMISS_TIME: 1000 * 60 * 60 * 24 * 1, // 1 day
  },
  /** The one gated ask for the tip jar on Home; see contributingGuides/TIP_JAR.md. */
  TIP_JAR_PROMPT: {
    /** The app must have been used on this device for this long before the card can appear. */
    MIN_MS_SINCE_FIRST_OPEN: 1000 * 60 * 60 * 24 * 14, // 14 days
    /** The user must have this many completed sessions before the card can appear. */
    MIN_COMPLETED_SESSIONS: 5,
    /** The card appears at most this many times per device, ever. */
    MAX_IMPRESSIONS: 3,
    /** The floor between two impressions; also what "Not now" hides the card for. */
    COOLDOWN_MS: 1000 * 60 * 60 * 24 * 120, // 120 days
  },
  AUTH_TOKEN_TYPES: {
    ANONYMOUS: 'anonymousAccount',
    SUPPORT: 'support',
  },
  ACTIVITY_INDICATOR_SIZE: {
    SMALL: 'small',
    LARGE: 'large',
  },
  BROWSER: {
    SAFARI: 'safari',
    OTHER: 'other',
  },
  BUTTON_STATES: {
    DEFAULT: 'default',
    ACTIVE: 'active',
    PRESSED: 'pressed',
    COMPLETE: 'complete',
    DISABLED: 'disabled',
  },
  CALENDAR_COLORS: {
    TEXT: {
      WHITE: 'white',
      BLACK: 'black',
    },
  },

  CALENDAR_PICKER: {
    // Numbers were arbitrarily picked.
    MIN_YEAR: CURRENT_YEAR - 100,
    MAX_YEAR: CURRENT_YEAR + 100,
    MIN_DATE,
  },
  COLOR_SCHEME: {
    LIGHT: 'light',
    DARK: 'dark',
  },
  CONFIRM_CONTENT_SVG_SIZE: {
    HEIGHT: 220,
    WIDTH: 130,
  },
  DATE: {
    FNS_FORMAT_STRING: 'yyyy-MM-dd',
    MONTH_FORMAT: 'MMMM',
    SHORT_MONTH_FORMAT: 'LLL',
    SHORT_DATE_FORMAT: 'MM-dd',
    SHORT_WEEKDAY_FORMAT: 'EEE',
    MONTH_DAY_YEAR_ABBR_FORMAT: 'MMM d, yyyy',
    MONTH_YEAR_ABBR_FORMAT: 'MMM yyyy',
    CALENDAR_FORMAT: 'yyyy-MM-dd',
    MIN_DATE: '0001-01-01',
  },

  TIME_UNITS: {
    SECOND: 'second',
    MINUTE: 'minute',
    HOUR: 'hour',
    DAY: 'day',
    WEEK: 'week',
    MONTH: 'month',
    YEAR: 'year',
  },

  DEEPLINK_BASE_URL: 'kiroku://',

  FRIEND_INVITE: {
    /**
     * Personal invite links. They open the web app, or the native app through
     * iOS universal links / Android app links (see `web/.well-known`).
     */
    LINK_BASE_URL: 'https://app.kiroku.cz/add/',
    /** How long a link opened while signed out waits for sign-in to finish. */
    PENDING_TTL_MS: 24 * 60 * 60 * 1000,
    /**
     * Which screen a link opened while signed out reopens after sign-in: a
     * friend invite (`add/<code>`), a shared session's join link (`s/<code>`)
     * or a group's (`g/<code>`). A stash without one is a friend invite.
     */
    PENDING_KIND: {
      FRIEND: 'friend',
      SESSION: 'session',
      GROUP: 'group',
    },
  },

  // Groups, shown to people as "Crews" (docs/groups.md, section 8). Mirrors
  // kiroku-api `lib/groups`.
  GROUP: {
    // Group links open the web app, or the native app through universal links
    // and app links, like personal invite links. The code has the same shape as
    // a friend invite's.
    LINK_BASE_URL: 'https://app.kiroku.cz/g/',
    // The same as a shared session's, so a whole group fits into one.
    MAX_MEMBERS: 40,
    MAX_GROUPS_PER_PERSON: 20,
    // In code points, after trimming.
    NAME_MAX_LENGTH: 30,
    ROLE: {
      OWNER: 'owner',
      ADMIN: 'admin',
      MEMBER: 'member',
    },
    // The kind of drink somebody logged most in a month. "Other" is never one.
    USUAL: {
      BEER: 'beer',
      WINE: 'wine',
      COCKTAIL: 'cocktail',
      SHOT: 'shot',
    },
    // Why a request was refused with a 409, from the body's `reason`.
    CONFLICT_REASON: {
      FULL: 'full',
      TOO_MANY_GROUPS: 'too_many_groups',
      NOT_SHARING: 'not_sharing',
      SESSION_NOT_LIVE: 'session_not_live',
    },
    // Why a name was refused with a 400, from the body's `reason`.
    NAME_REASON: {
      LANGUAGE: 'name_language',
      INVALID: 'name_invalid',
    },
    // The pictures to choose from, in the order the picker shows them. The
    // server stores the key only. Adding one is safe (an older app shows the
    // name's first letter for it), renaming or removing one isn't.
    ICONS: {
      fox: '🦊',
      bear: '🐻',
      owl: '🦉',
      cat: '🐱',
      dog: '🐶',
      octopus: '🐙',
      pizza: '🍕',
      burger: '🍔',
      taco: '🌮',
      avocado: '🥑',
      football: '⚽',
      basketball: '🏀',
      bike: '🚲',
      ski: '🎿',
      guitar: '🎸',
      headphones: '🎧',
      microphone: '🎤',
      sun: '☀️',
      moon: '🌙',
      lightning: '⚡',
      snowflake: '❄️',
      beer: '🍺',
      wine: '🍷',
      coffee: '☕',
    },
    // Never the picture a new group starts with.
    DRINK_ICONS: ['beer', 'wine', 'coffee'],
    // How often the app may read the list again (ms).
    LIST_REFRESH_INTERVAL: 60 * 1000,
    // How often a group's page reads its group while a session is on (ms).
    SESSION_REFRESH_INTERVAL: 60 * 1000,
    // How long a loaded month is good for (ms). As long as the server keeps
    // the counts.
    MONTHS_REFRESH_INTERVAL: 10 * 60 * 1000,
  },

  // Shared sessions (Sessions v2 W6a, RFC §7). Mirrors kiroku-api
  // `lib/sharedSessions` (`joinCode.ts`, `types.ts`, `invite.ts`).
  SHARED_SESSION: {
    // Join links open the web app, or the native app through universal links
    // and app links, like personal invite links.
    LINK_BASE_URL: 'https://app.kiroku.cz/s/',
    // One short code per live session: six symbols without the look-alikes
    // 0/O and 1/I/L.
    JOIN_CODE_LENGTH: 6,
    JOIN_CODE_ALPHABET: '23456789ABCDEFGHJKMNPQRSTUVWXYZ',
    // The most active members one shared session may have (RFC decision 9),
    // and the most people one invite call may name.
    MAX_MEMBERS: 40,
    // `target_uid` of an entry logged for nobody in particular. The same value
    // as `SESSION.ENTRY_TARGET_UNCLAIMED`; claiming is W6b UI.
    UNCLAIMED_TARGET: 'unclaimed',
    // What the joiner's own live solo session becomes on joining (RFC §7.5,
    // decision 22): its drinks move into the shared session, or it stays.
    OWN_SESSION_MODE: {
      MOVE: 'move',
      KEEP: 'keep',
    },
    // The server's answer for each person named in an invite call.
    INVITE_OUTCOME: {
      INVITED: 'invited',
      ALREADY_INVITED: 'already_invited',
      ALREADY_MEMBER: 'already_member',
      UNABLE: 'unable',
    },
    // How long the live screen says why a change was refused. As long as an
    // undo offer: it is read in passing, and there is nothing to tap.
    REJECTION_NOTICE_MS: 5000,
    // The `type` of the push sent to a friend who is invited to a session.
    PUSH_TYPE_SESSION_INVITE: 'session_invite',
    // A member's status in the session (`SESSION.MEMBER_STATUS`). `left` and
    // `removed` are also what a former member's own copy carries.
    MEMBER_STATUS: {
      INVITED: 'invited',
      ACTIVE: 'active',
      LEFT: 'left',
      REMOVED: 'removed',
    },
    // Why the server refused a session op or a shared-session request, from
    // the `code` in the failure body. Mirrors kiroku-api
    // `lib/sessions/opResult.ts` (`SESSION_REFUSAL_CODES`).
    OP_ERROR_CODE: {
      // The caller isn't an active member (460).
      NOT_MEMBER: 'not_member',
      // An admin op from someone who isn't the admin now (460).
      NOT_ADMIN: 'not_admin',
      // A drink that is neither logged by the caller nor theirs (460).
      NOT_ALLOWED: 'not_allowed',
      // Declining a drink that isn't for the caller (460).
      NOT_TARGET: 'not_target',
      // No such drink (422).
      NO_ENTRY: 'no_entry',
      // The drink was deleted, and a deletion wins (422).
      ENTRY_DELETED: 'entry_deleted',
      // A drink for an ended session, outside its times (422, `window`).
      OUTSIDE_WINDOW: 'outside_window',
      // A change only a live session takes (422).
      SESSION_ENDED: 'session_ended',
      // The person named isn't in the session, or is the caller (422).
      BAD_TARGET: 'bad_target',
      // Someone else claimed the drink first (409, `claimed_by`).
      ALREADY_CLAIMED: 'already_claimed',
      // Joining or sharing while in another live shared session, without
      // naming it in `leaveSessionId` (409, `current_session_id`).
      LEAVE_CURRENT_REQUIRED: 'leave_current_required',
    },
  },
  // Joined sessions: own sessions with a link between them. The join codes,
  // their links, the most people in one and the answers to an invite are those
  // of `SHARED_SESSION`.
  JOINED_SESSION: {
    // The most hours between two sessions of one evening. The server refuses
    // more (`TOO_FAR_APART`).
    MAX_HOURS_APART: 24,
    // How long an invite can be answered for.
    INVITE_LIFETIME_DAYS: 7,
    // How long an invite sent during an evening is taken to be about one that is
    // still going on. The invite says how things were when it was sent.
    INVITE_LIVE_HOURS: 6,
    // How long the live screen says that somebody logged a drink for the user.
    // Longer than an undo offer: the user wasn't doing anything and may only
    // now be looking.
    POURED_NOTE_MS: 8000,
    MEMBER_STATUS: {
      ACTIVE: 'active',
      INVITED: 'invited',
    },
    JOINED_VIA: {
      START: 'start',
      CODE: 'code',
      INVITE: 'invite',
    },
    // Why the server refused a join, from the `code` in the failure body.
    ERROR_CODE: {
      // The own session is in another link with somebody else in it (409,
      // `current_joined_id`). A code of its own, because `SHARED_SESSION`'s
      // means a shared session, in app versions that know no other kind too.
      LEAVE_JOINED_REQUIRED: 'leave_joined_required',
      // The own session named is a shared one (409).
      OWN_SESSION_SHARED: 'own_session_shared',
      // Neither an own session nor a new one was named (409).
      OWN_SESSION_REQUIRED: 'own_session_required',
      // The own session is over a day away from everybody's (422).
      TOO_FAR_APART: 'too_far_apart',
      // The session is over, and a code needs a live one (409).
      SESSION_ENDED: 'session_ended',
      // A session for a past evening was asked for while somebody in the link
      // is still out (422). They can be joined live.
      JOINED_STILL_LIVE: 'joined_still_live',
    },
  },

  // Nearby friends (docs/nearby-join.md). The square and its limits mirror
  // kiroku-api; the rest is the app's own.
  NEARBY: {
    // The square is a standard web map tile at this zoom, about 800 m wide in
    // Prague.
    CELL_ZOOM: 15,
    // Web map tiles end here, short of the poles.
    MAX_LATITUDE: 85.05,
    // The phone keeps the square it sent last until it's this far outside it,
    // so sitting on an edge doesn't flip between two squares and use up the
    // moves the server allows.
    STAY_MARGIN_METERS: 150,
    // A worse fix than this would name the wrong square.
    MAX_FIX_ACCURACY_METERS: 500,
    MAX_FIX_AGE_MS: 2 * 60 * 1000,
    SEND_INTERVAL_MS: 5 * 60 * 1000,
    // The server matches a square with friends for this long after it was sent.
    MATCH_WINDOW_MS: 30 * 60 * 1000,
    // A session takes part this long after its last drink (or its start), so
    // one that somebody forgot to end doesn't match over breakfast.
    SESSION_ACTIVE_MS: 3 * 60 * 60 * 1000,
    // A drink entered this long after its own time says nothing about now, so it
    // doesn't count as the last one.
    LATE_ENTRY_MS: 30 * 60 * 1000,
    // The key the server's answers carry the matches under. It is not an Onyx
    // key: matches stay in memory (`src/libs/Nearby/matchesStore`).
    MATCHES_KEY: 'nearbyMatches',
    // Why the server won't take a square from a session: it has no such
    // session, or it has ended, or it's private.
    SESSION_NOT_LIVE_CODE: 'session_not_live',
    MATCH_ACTION: {
      INVITE: 'invite',
      ASK: 'ask',
    },
    // Sign-out waits this long at most for the server to hear about it.
    SIGN_OUT_WAIT_MS: 500,
    // The part of that a square already on its way gets to arrive in.
    SIGN_OUT_PING_WAIT_MS: 300,
  },

  /** Tabs of the Add friends hub (`social/add-friends?tab=`). */
  ADD_FRIENDS_TAB: {
    CODE: 'code',
    SEARCH: 'search',
  },
  /** The friend list offers search from this many friends up. */
  FRIEND_LIST_SEARCH_MIN_FRIENDS: 8,
  DIRECTION: {
    LEFT: 'left',
    RIGHT: 'right',
  },
  DISPLAY_NAME: {
    RESERVED_NAMES: ['Kiroku'],
  },
  ENVIRONMENT: {
    DEV: 'development',
    ADHOC: 'adhoc',
    PROD: 'production',
    STAGING: 'staging',
    TEST: 'test',
  },
  LHN_SKELETON_VIEW_ITEM_HEIGHT: 64,
  EMAIL: {
    KIROKU: 'kiroku.alcohol.tracker@gmail.com',
    KIROKU_EMAIL_DOMAIN: '@kiroku.cz',
  },
  EMPTY_ARRAY,
  EMPTY_OBJECT,
  ERROR: {
    XHR_FAILED: 'xhrFailed',
    THROTTLED: 'throttled',
    UNKNOWN_ERROR: 'Unknown error',
    REQUEST_CANCELLED: 'AbortError',
    FAILED_TO_FETCH: 'Failed to fetch',
    ENSURE_BUGBOT: 'ENSURE_BUGBOT',
    PUSHER_ERROR: 'PusherError',
    WEB_SOCKET_ERROR: 'WebSocketError',
    NETWORK_REQUEST_FAILED: 'Network request failed',
    SAFARI_DOCUMENT_LOAD_ABORTED: 'cancelled',
    FIREFOX_DOCUMENT_LOAD_ABORTED:
      'NetworkError when attempting to fetch resource.',
    IOS_NETWORK_CONNECTION_LOST: 'The network connection was lost.',
    IOS_NETWORK_CONNECTION_LOST_CZECH: 'Spojení bylo ztraceno.',
    IOS_LOAD_FAILED: 'Load failed',
    SAFARI_CANNOT_PARSE_RESPONSE: 'cannot parse response',
    GATEWAY_TIMEOUT: 'Gateway Timeout',
    KIROKU_SERVICE_INTERRUPTED: 'Kiroku service interrupted',
    DUPLICATE_RECORD: 'A record already exists with this ID',
  },
  EVENTS: {
    SCROLLING: 'scrolling',
  },
  SESSION_NOTE_CHARACTER_LIMIT: 256,
  TITLE_CHARACTER_LIMIT: 100,
  DESCRIPTION_LIMIT: 1000,
  SESSION_NAME_CHARACTER_LIMIT: 80,
  // What friends read on a session's feed card. The server refuses anything
  // longer (kiroku-api, feed spec 4.3).
  SESSION_CAPTION_CHARACTER_LIMIT: 300,

  // Default window for the initial Firebase RTDB fetch of a user's drinking
  // sessions. The home calendar starts by streaming only the last N months
  // and extends the window when the user scrolls back past the loaded edge.
  SESSIONS_INITIAL_FETCH_MONTHS: 3,
  /**
   * How many months back an enlarged calendar, or a list of days, asks for as
   * it opens, so that a year can be scrolled before anything has to be fetched.
   * A read of a friend's sessions that goes this far back also takes off the
   * device what an earlier run left below it (`GoneSessions`).
   */
  SESSIONS_ENLARGED_FETCH_MONTHS: 12,
  /**
   * How long the device keeps its own copy of the sessions older than app
   * open's window before it reads them from the server again, changed or not.
   * Until then they are read again only when the server reports an update
   * whose data this device has not stored (`SessionHistory`). This bounds how
   * long a copy that went wrong unnoticed can stay.
   */
  SESSIONS_HISTORY_MAX_AGE_DAYS: 30,
  /**
   * How many sessions one page of the Home feed asks the server for, of the
   * user's own (`GET /v1/users/:uid/sessions?limit=`) or their friends'
   * (`GET /v1/feed`). A screenful and a bit, so the first page fills the feed
   * and each scroll to the end fetches once. It's also how many of the newest
   * friends' sessions can count as new.
   */
  SESSION_FEED_PAGE_SIZE: 20,

  /**
   * How many of a friend's sessions from below the loaded months are read at
   * once, when the calendar looks for the next older one. The most the server
   * allows: private ones count and don't come along, and a long run of them
   * should take few requests.
   */
  OLDER_FRIEND_SESSIONS_PAGE_SIZE: 100,

  /** The most sessions `GET /v1/feed` answers with at once. */
  SESSION_FEED_MAX_PAGE_SIZE: 50,

  /** How often coming back to Home may read the feed's first page again (ms). */
  SESSION_FEED_REFRESH_INTERVAL: 60 * 1000,

  /** How many seen feed items to remember per user, the latest ones. */
  SESSION_FEED_SEEN_LIMIT: 500,

  /** How long a read of the whole history may take before it counts as failed (ms). */
  SESSION_HISTORY_READ_TIMEOUT_MS: 60 * 1000,

  // Debounce window (ms) for persisting the calendar's scroll depth. Coalesces
  // rapid left-arrow scrolls into a single Firebase listener resubscribe /
  // friend-profile refetch at the end of the run. Long enough to absorb a
  // burst, short enough to feel responsive.
  SESSIONS_CALENDAR_PERSIST_DEBOUNCE_MS: 150,

  FRIEND_REQUEST_STATUS: {
    SELF: 'self',
    SENT: 'sent',
    RECEIVED: 'received',
    FRIEND: 'friend',
    UNDEFINED: 'undefined',
  },
  HTTP_STATUS: {
    // The Firebase ID token was revoked/disabled/invalid (NOT merely expired;
    // that is `JSON_CODE.NOT_AUTHENTICATED` 407, which the Reauthentication
    // middleware refreshes and replays). A 401 means a token refresh cannot
    // recover the session, so the client force-signs-out (see HttpUtils).
    UNAUTHORIZED: 401,
    // Validation failures, e.g. redeeming your own invite link.
    BAD_REQUEST: 400,
    // Neutral refusal, e.g. a block between two users (reason never disclosed).
    FORBIDDEN: 403,
    // No such route or resource (e.g. an unknown invite code). Also what the
    // retired legacy `{root}api/{Command}` host answered, so HttpUtils reuses it
    // for an unrouted command (droppable).
    NOT_FOUND: 404,
    // The resource already exists, e.g. provisioning an already-provisioned
    // user. Expected/benign for idempotent retries, not a service failure.
    CONFLICT: 409,
    // Well formed, but it can't be applied as things stand now: a session op
    // on a drink that is gone, or after the session ended. Retrying the same
    // request can't help, so the queue drops it and rolls it back.
    UNPROCESSABLE: 422,
    // The request took too long (a proxy or load balancer gave up on it).
    // Transient: the queue retries it rather than dropping it.
    REQUEST_TIMEOUT: 408,
    // The server won't process the request yet. Transient, like 408.
    TOO_EARLY: 425,
    // When Cloudflare throttles
    TOO_MANY_REQUESTS: 429,
    // The call needs something confirmed first and nothing was written, e.g.
    // joining a session whose host is not yet a friend (`confirmFriendship`).
    PRECONDITION_REQUIRED: 428,
    // kiroku-api's permission refusal, upstream Expensify's `jsonCode` 460: the
    // caller may not make this change (a session op against someone else's
    // entry, a whole-session write against a shared session). Deliberately not
    // 403, so that a permission failure is distinguishable from a network
    // failure AND from a neutral block refusal (Sessions v2 RFC §5.3): the
    // request is dropped from the queue and rolled back through its failure
    // data rather than retried forever.
    PERMISSION_DENIED: 460,
    INTERNAL_SERVER_ERROR: 500,
    BAD_GATEWAY: 502,
    GATEWAY_TIMEOUT: 504,
    UNKNOWN_ERROR: 520,
  },

  MISSING_TRANSLATION: 'MISSING TRANSLATION',
  LANGUAGES: ['en', 'cs_cz'],

  ICON_TYPE_ICON: 'icon',
  INVALID_CHARS: ['.', '#', '$', '[', ']'],
  JSON_CODE: {
    BAD_REQUEST: 400,
    NOT_AUTHENTICATED: 407,
    EXP_ERROR: 666,
    UPDATE_REQUIRED: 426,
  },
  PLATFORM_SPECIFIC_KEYS: {
    CTRL: {
      DEFAULT: 'control',
      [PLATFORM_OS_MACOS]: 'meta',
      [PLATFORM_IOS]: 'meta',
    },
    SHIFT: {
      DEFAULT: 'shift',
    },
  },
  KEYBOARD_SHORTCUTS: {
    SEARCH: {
      descriptionKey: 'search',
      shortcutKey: 'K',
      modifiers: ['CTRL'],
      trigger: {
        DEFAULT: {input: 'k', modifierFlags: keyModifierControl},
        [PLATFORM_OS_MACOS]: {input: 'k', modifierFlags: keyModifierCommand},
        [PLATFORM_IOS]: {input: 'k', modifierFlags: keyModifierCommand},
      },
      type: KEYBOARD_SHORTCUT_NAVIGATION_TYPE,
    },
    NEW_CHAT: {
      descriptionKey: 'newChat',
      shortcutKey: 'K',
      modifiers: ['CTRL', 'SHIFT'],
      trigger: {
        DEFAULT: {input: 'k', modifierFlags: keyModifierShiftControl},
        [PLATFORM_OS_MACOS]: {
          input: 'k',
          modifierFlags: keyModifierShiftCommand,
        },
        [PLATFORM_IOS]: {input: 'k', modifierFlags: keyModifierShiftCommand},
      },
      type: KEYBOARD_SHORTCUT_NAVIGATION_TYPE,
    },
    SHORTCUTS: {
      descriptionKey: 'openShortcutDialog',
      shortcutKey: 'J',
      modifiers: ['CTRL'],
      trigger: {
        DEFAULT: {input: 'j', modifierFlags: keyModifierControl},
        [PLATFORM_OS_MACOS]: {input: 'j', modifierFlags: keyModifierCommand},
        [PLATFORM_IOS]: {input: 'j', modifierFlags: keyModifierCommand},
      },
    },
    ESCAPE: {
      descriptionKey: 'escape',
      shortcutKey: 'Escape',
      modifiers: [],
      trigger: {
        DEFAULT: {input: keyInputEscape},
        [PLATFORM_OS_MACOS]: {input: keyInputEscape},
        [PLATFORM_IOS]: {input: keyInputEscape},
      },
    },
    ENTER: {
      descriptionKey: null,
      shortcutKey: 'Enter',
      modifiers: [],
      trigger: {
        DEFAULT: {input: keyInputEnter},
        [PLATFORM_OS_MACOS]: {input: keyInputEnter},
        [PLATFORM_IOS]: {input: keyInputEnter},
      },
    },
    CTRL_ENTER: {
      descriptionKey: null,
      shortcutKey: 'Enter',
      modifiers: ['CTRL'],
      trigger: {
        DEFAULT: {input: keyInputEnter, modifierFlags: keyModifierControl},
        [PLATFORM_OS_MACOS]: {
          input: keyInputEnter,
          modifierFlags: keyModifierCommand,
        },
        [PLATFORM_IOS]: {
          input: keyInputEnter,
          modifierFlags: keyModifierCommand,
        },
      },
    },
    COPY: {
      descriptionKey: 'copy',
      shortcutKey: 'C',
      modifiers: ['CTRL'],
      trigger: {
        DEFAULT: {input: 'c', modifierFlags: keyModifierControl},
        [PLATFORM_OS_MACOS]: {input: 'c', modifierFlags: keyModifierCommand},
        [PLATFORM_IOS]: {input: 'c', modifierFlags: keyModifierCommand},
      },
    },
    ARROW_UP: {
      descriptionKey: null,
      shortcutKey: 'ArrowUp',
      modifiers: [],
      trigger: {
        DEFAULT: {input: keyInputUpArrow},
        [PLATFORM_OS_MACOS]: {input: keyInputUpArrow},
        [PLATFORM_IOS]: {input: keyInputUpArrow},
      },
    },
    ARROW_DOWN: {
      descriptionKey: null,
      shortcutKey: 'ArrowDown',
      modifiers: [],
      trigger: {
        DEFAULT: {input: keyInputDownArrow},
        [PLATFORM_OS_MACOS]: {input: keyInputDownArrow},
        [PLATFORM_IOS]: {input: keyInputDownArrow},
      },
    },
    ARROW_LEFT: {
      descriptionKey: null,
      shortcutKey: 'ArrowLeft',
      modifiers: [],
      trigger: {
        DEFAULT: {input: keyInputLeftArrow},
        [PLATFORM_OS_MACOS]: {input: keyInputLeftArrow},
        [PLATFORM_IOS]: {input: keyInputLeftArrow},
      },
    },
    ARROW_RIGHT: {
      descriptionKey: null,
      shortcutKey: 'ArrowRight',
      modifiers: [],
      trigger: {
        DEFAULT: {input: keyInputRightArrow},
        [PLATFORM_OS_MACOS]: {input: keyInputRightArrow},
        [PLATFORM_IOS]: {input: keyInputRightArrow},
      },
    },
    TAB: {
      descriptionKey: null,
      shortcutKey: 'Tab',
      modifiers: [],
    },
  },
  KEYBOARD_SHORTCUT_KEY_DISPLAY_NAME: {
    CONTROL: 'CTRL',
    ESCAPE: 'ESC',
    META: 'CMD',
    SHIFT: 'Shift',
  },
  LOCALES: {
    EN: 'en',
    CS_CZ: 'cs_cz',

    DEFAULT: 'en',
  },
  MAX_ALLOWED_UNITS: 99,
  SIGN_IN_FORM_WIDTH: 300,

  /**
   * Constants for maxToRenderPerBatch parameter that is used for FlatList or SectionList. This controls the amount of items rendered per batch, which is the next chunk of items
   * rendered on every scroll.
   */
  MAX_TO_RENDER_PER_BATCH: {
    DEFAULT: 5,
  },

  /**
   * The maximum count of items per page for SelectionList.
   * When paginate, it multiplies by page number.
   */
  MAX_SELECTION_LIST_PAGE_LENGTH: 500,

  // These split the maximum decimal value of a signed 64-bit number (9,223,372,036,854,775,807) into parts where none of them are too big to fit into a 32-bit number, so that we can
  // generate them each with a random number generator with only 32-bits of precision.
  MAX_64BIT_LEFT_PART: 92233,
  MAX_64BIT_MIDDLE_PART: 7203685,
  MAX_64BIT_RIGHT_PART: 4775807,

  EMAIL_MAX_LENGTH: 254,

  // When generating a random value to fit in 7 digits (for the `middle` or `right` parts above), this is the maximum value to multiply by Math.random().
  MAX_INT_FOR_RANDOM_7_DIGIT_VALUE: 10000000,
  MODAL: {
    MODAL_TYPE: {
      CONFIRM: 'confirm',
      CENTERED: 'centered',
      CENTERED_UNSWIPEABLE: 'centered_unswipeable',
      CENTERED_SMALL: 'centered_small',
      BOTTOM_DOCKED: 'bottom_docked',
      POPOVER: 'popover',
      RIGHT_DOCKED: 'right_docked',
      ONBOARDING: 'onboarding',
    },
    ANCHOR_ORIGIN_VERTICAL: {
      TOP: 'top',
      CENTER: 'center',
      BOTTOM: 'bottom',
    },
    ANCHOR_ORIGIN_HORIZONTAL: {
      LEFT: 'left',
      CENTER: 'center',
      RIGHT: 'right',
    },
    RESTORE_FOCUS_TYPE: {
      DEFAULT: 'default',
      DELETE: 'delete',
      PRESERVE: 'preserve',
    },
    ANIMATION_TIMING: {
      DEFAULT_IN: 300,
      DEFAULT_OUT: 200,
    },
  },
  NAVIGATION: {
    TYPE: {
      UP: 'UP',
    },
    ACTION_TYPE: {
      REPLACE: 'REPLACE',
      PUSH: 'PUSH',
      NAVIGATE: 'NAVIGATE',
    },
    SESSION_ACTION: {
      SAVE: 'SAVE',
      DISCARD: 'DISCARD',
      BACK: 'BACK',
    },
  },

  ERROR_TYPE: {
    SOCKET: 'Kiroku\\Auth\\Error\\Socket',
  },
  ERROR_TITLE: {
    SOCKET: 'Issue connecting to database',
    DUPLICATE_RECORD: '400 Unique Constraints Violation',
  },
  FORMS: {
    // Forms to load upon onyx initialization
    INITIAL_FORM: 'InitialForm',
    AUTH_FORM: 'AuthForm',
    FORGOT_PASSWORD_FORM: 'ForgotPasswordForm',
    // VALIDATE_CODE_FORM: 'ValidateCodeForm',
    // VALIDATE_TFA_CODE_FORM: 'ValidateTfaCodeForm',
    // RESEND_VALIDATION_FORM: 'ResendValidationForm',
    // RESEND_VALIDATE_CODE_FORM: 'ResendValidateCodeForm',
    // ...
  },

  BOOT_SPLASH_STATE: {
    VISIBLE: 'visible',
    READY_TO_BE_HIDDEN: 'readyToBeHidden',
    HIDDEN: `hidden`,
  },

  // Cap how long the boot splash waits for the signed-in user's data
  // (userData, preferences, cold-start route; see `useBootGate`), counted
  // from mount. Past this point the splash hides and HomeScreen falls back to
  // its skeleton state. Without the cap an incomplete RTDB document, slow
  // network, or offline cold start would keep the splash up until the 15 s
  // force-hide net, which is poor UX. 3 s is comfortably longer than a warm
  // listener (typically <500 ms) and shorter than the safety net.
  BOOT_SPLASH_AUTH_DATA_TIMEOUT_MS: 3 * 1000,

  // Cap how long the boot waits for Onyx schema migrations (`migrateOnyx`).
  // The migration step gates the navigator, so a migration that hangs on a
  // slow or corrupt store would otherwise pin the splash until the 15 s
  // force-hide net dissolves it over an empty tree. Past this point the app
  // boots anyway: the migrations keep running in the background, and because
  // the schema version is stamped only on completion, the next launch retries
  // whatever didn't finish. 8 s is far longer than a real pass (a few hundred
  // ms even on a large store) and comfortably under the safety net.
  BOOT_SPLASH_MIGRATION_TIMEOUT_MS: 8 * 1000,

  // Last-resort safety net (`useBootGate`): open the splash gate if the gates
  // never resolve, so a stuck boot can't pin the (untappable) overlay.
  BOOT_SPLASH_FORCE_HIDE_TIMEOUT_MS: 15 * 1000,
  // `useBootGate` reports a full gate snapshot if the splash is still up this
  // long, to name the offender. Must stay BELOW BOOT_SPLASH_FORCE_HIDE_TIMEOUT_MS so it
  // fires while still stuck, just before the net hides the splash.
  BOOT_SPLASH_STUCK_LOG_TIMEOUT_MS: 14 * 1000,

  KEYBOARD_TYPE: {
    VISIBLE_PASSWORD: 'visible-password',
    NUMBER_PAD: 'number-pad',
  },

  INPUT_MODE: {
    NONE: 'none',
    TEXT: 'text',
    EMAIL: 'email',
  },

  VERIFY_EMAIL: {
    // How often a user can request a new verification email
    COOLDOWN: 60 * 1000, // 1 minute
  },

  SESSION_STORAGE_KEYS: {
    RETRY_LAZY_REFRESHED: 'RETRY_LAZY_REFRESHED',
    RETRY_STATISTICS_REFRESHED: 'RETRY_STATISTICS_REFRESHED',
  },

  NETWORK: {
    MIN_RETRY_WAIT_TIME_MS: 10,
    MAX_RANDOM_RETRY_WAIT_TIME_MS: 100,
    MAX_RETRY_WAIT_TIME_MS: 10 * 1000,
    MAX_PENDING_TIME_MS: 10 * 1000,
    MAX_REQUEST_RETRIES: 10,
    // Once the request queue has dropped a live-session flush
    // MAX_LIVE_FLUSH_DROPS times in a row (see `DrinkingSession`), the
    // automatic re-arm slows down to one flush per cooldown, doubling from the
    // first value up to the second, instead of stopping until the next edit.
    LIVE_FLUSH_DROP_COOLDOWN_MS: 30 * 1000,
    LIVE_FLUSH_DROP_COOLDOWN_MAX_MS: 5 * 60 * 1000,
    // Upper bound on how long a kiroku-api request will wait for the Firebase ID
    // token before failing fast. `getIdToken()` is instant while the cached
    // token is valid, but a near-expiry refresh has no built-in timeout and can
    // stall across a connectivity transition, freezing every request until it
    // settles. See `HttpUtils.getFirebaseIdToken`.
    ID_TOKEN_TIMEOUT_MS: 15 * 1000,
    // Header carrying a write's idempotency key. kiroku-api answers a repeat
    // of a key it already applied from its record instead of applying the
    // write again. See `API.write` and kiroku-api `middleware/idempotency.ts`.
    IDEMPOTENCY_KEY_HEADER: 'Idempotency-Key',
    // kiroku-api's clock in epoch ms on every response, for the server-time
    // offset (see `HttpUtils` and `DateUtils.getServerTime`).
    SERVER_TIME_HEADER: 'X-Server-Time',
    // The app's version, platform and kind of install, on every request. See
    // `libs/ClientFacts`.
    CLIENT_HEADER: 'X-Kiroku-Client',
    // This app's version, on every request to kiroku-api.
    APP_VERSION_HEADER: 'X-Kiroku-App-Version',
    NETWORK_STATUS: {
      ONLINE: 'online',
      OFFLINE: 'offline',
      UNKNOWN: 'unknown',
    },
  },
  DEFAULT_TIME_ZONE: {
    // The device's timezone at launch. It's stale after a trip with the app
    // open: for the current one call `getDeviceTimezone()`, for the account's
    // `DateUtils.getAccountTimezone()`.
    automatic: true,
    selected: getDeviceTimezone(),
  },
  DEFAULT_NETWORK_DATA: {isOffline: false},
  DEFAULT_CLOSE_ACCOUNT_DATA: {errors: null, success: '', isLoading: false},

  AUTH_PROVIDER: {
    PASSWORD: 'password',
    GOOGLE: 'google.com',
    APPLE: 'apple.com',
  } as const,

  MICROSECONDS_PER_MS: 1000,
  REPORT: {
    // Why the user is reporting another user. These values are the wire contract
    // shared with kiroku-api (the server stores them verbatim for admin review),
    // so they must not be renamed without a coordinated backend change.
    REASON: {
      INAPPROPRIATE_NAME: 'inappropriate_name',
      INAPPROPRIATE_PHOTO: 'inappropriate_photo',
      HARASSMENT: 'harassment',
      // One session photo, named by its object path. Offered only when a
      // report is filed about a specific photo (RFC §9).
      PHOTO: 'photo',
      // One drinking session, named by its id. Offered only when a report is
      // filed from a session (its page or its feed card).
      SESSION: 'session',
      OTHER: 'other',
    },
  },
  RED_BRICK_ROAD_PENDING_ACTION: {
    ADD: 'add',
    DELETE: 'delete',
    UPDATE: 'update',
  },
  BRICK_ROAD_INDICATOR_STATUS: {
    ERROR: 'error',
    INFO: 'info',
  },
  // Image kinds for the kiroku-api image pipeline (`/v1/images/*`, Kiroku #1059).
  // `avatar` is public-read; `session` stays private and is read through
  // short-lived signed urls.
  IMAGE_UPLOAD_KIND: {
    AVATAR: 'avatar',
    SESSION: 'session',
  },
  // How each image kind is prepared before upload. An avatar is a square, shown
  // small in every list and full screen from the profile; a session photo keeps
  // the frame it was shot in (no forced crop) and is resized to a width a phone
  // screen can actually use. Both stay well inside the pipeline's 5 MB cap.
  IMAGE_UPLOAD_PROFILE: {
    avatar: {
      // Square, cropped to fit.
      ASPECT_RATIO: [1, 1],
      // One file serves every size. Lists need 300 px at most (100 pt on a 3x
      // screen); full screen looks soft below about 600. At 640 a photo is
      // about 70 KB, still cheap to load for a whole list of friends.
      OUTPUT_WIDTH: 640,
      QUALITY: 0.8,
    },
    session: {
      // `null` means "keep the source framing": a photo of the night is not a
      // thumbnail, and cropping it to a fixed ratio throws away what it shows.
      ASPECT_RATIO: null,
      OUTPUT_WIDTH: 1080,
      QUALITY: 0.7,
    },
  },
  // Max photos on one session (RFC §9), mirrored by `MAX_SESSION_PHOTOS` in
  // kiroku-api, which is the enforcing side. Held here so the UI can hide the
  // add action instead of letting an upload fail at finalize.
  SESSION_PHOTO_LIMIT: 20,
  SESSION_PHOTO_UPLOAD: {
    // Photos picked together upload this many at a time, so a batch of ten
    // doesn't split one phone connection ten ways and leave all ten half done.
    MAX_CONCURRENT: 2,
    STATUS: {
      WAITING: 'waiting',
      UPLOADING: 'uploading',
      FAILED: 'failed',
    },
  },
  ONYX_UPDATE_TYPES: {
    HTTPS: 'https',
    PUSHER: 'pusher',
    AIRSHIP: 'airship',
  },
  /**
   * Placeholders a request's `successData` may carry for values that are only
   * known once the response arrives. `OnyxUpdates.applyHTTPSOnyxUpdates`
   * substitutes them before the data is applied. Requests are persisted as
   * JSON, so a placeholder has to be a plain string, never a function.
   */
  ONYX_UPDATE_TEMPLATE: {
    /** The response's `lastUpdateID`: the server update that acknowledged the write. */
    LAST_UPDATE_ID: '__response.lastUpdateID__',
  },
  OPTION_MODE: {
    COMPACT: 'compact',
    DEFAULT: 'default',
  },
  OS: {
    WINDOWS: 'Windows',
    MAC_OS: 'Mac OS',
    ANDROID: 'Android',
    IOS: 'iOS',
    LINUX: 'Linux',
    NATIVE: 'Native',
  },
  PLATFORM: {
    IOS: 'iOS',
    ANDROID: 'Android',
    WEB: 'Web',
  },
  // Values for checking if polyfill is required on a platform
  POLYFILL_TEST: {
    STYLE: 'currency',
    CURRENCY: 'XAF',
    FORMAT: 'symbol',
    SAMPLE_INPUT: '123456.789',
    EXPECTED_OUTPUT: 'FCFA 123,457',
  },
  PULL_REQUEST_NUMBER,
  PUSHER: {
    // kiroku-api authorizes/publishes to plain `private-user-<uid>` channels.
    PRIVATE_USER_CHANNEL_PREFIX: 'private-user-',
    // Public (unauthenticated) channel carrying global app-config broadcasts.
    CONFIG_CHANNEL: 'config',
    CONFIG_UPDATE_EVENT: 'configUpdate',
  },

  REGEX: {
    INVISIBLE_CHARACTERS_GROUPS: /[\p{C}\p{Z}]/gu,
    EMAIL:
      /^(([^<>()[\]\\.,;:\s@"]+(\.[^<>()[\]\\.,;:\s@"]+)*)|.(".+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))$/,
    // Hangul fillers and the blank Braille pattern: letters and symbols to Unicode, nothing on screen.
    OTHER_INVISIBLE_CHARACTERS: /[\u3164\u115f\u1160\uffa0\u2800]/g,
    // at least 8 characters, 1 capital letter, 1 lowercase number, 1 number
    COMPLEX_PASSWORD: /^(?=.*[A-Z])(?=.*[0-9])(?=.*[a-z]).{8,}$/,
  },

  /**
   * Acceptable values for the `role` attribute on react native components.
   *
   * **IMPORTANT:** Not for use with the `accessibilityRole` prop, as it accepts different values, and new components
   * should use the `role` prop instead.
   */
  ROLE: {
    /** Use for elements with important, time-sensitive information. */
    ALERT: 'alert',
    /** Use for elements that act as buttons. */
    BUTTON: 'button',
    /** Use for elements representing checkboxes. */
    CHECKBOX: 'checkbox',
    /** Use for elements that allow a choice from multiple options. */
    COMBOBOX: 'combobox',
    /** Use with scrollable lists to represent a grid layout. */
    GRID: 'grid',
    /** Use for section headers or titles. */
    HEADING: 'heading',
    /** Use for image elements. */
    IMG: 'img',
    /** Use for elements that navigate to other pages or content. */
    LINK: 'link',
    /** Use to identify a list of items. */
    LIST: 'list',
    /** Use for a list of choices or options. */
    MENU: 'menu',
    /** Use for a container of multiple menus. */
    MENUBAR: 'menubar',
    /** Use for items within a menu. */
    MENUITEM: 'menuitem',
    /** Use when no specific role is needed. */
    NONE: 'none',
    /** Use for elements that don't require a specific role. */
    PRESENTATION: 'presentation',
    /** Use for elements showing progress of a task. */
    PROGRESSBAR: 'progressbar',
    /** Use for radio buttons. */
    RADIO: 'radio',
    /** Use for groups of radio buttons. */
    RADIOGROUP: 'radiogroup',
    /** Use for scrollbar elements. */
    SCROLLBAR: 'scrollbar',
    /** Use for text fields that are used for searching. */
    SEARCHBOX: 'searchbox',
    /** Use for adjustable elements like sliders. */
    SLIDER: 'slider',
    /** Use for a button that opens a list of choices. */
    SPINBUTTON: 'spinbutton',
    /** Use for elements providing a summary of app conditions. */
    SUMMARY: 'summary',
    /** Use for on/off switch elements. */
    SWITCH: 'switch',
    /** Use for tab elements in a tab list. */
    TAB: 'tab',
    /** Use for a list of tabs. */
    TABLIST: 'tablist',
    /** Use for text elements */
    TEXT: 'text',
    /** Use for timer elements. */
    TIMER: 'timer',
    /** Use for toolbars containing action buttons or components. */
    TOOLBAR: 'toolbar',
  },

  SCREEN_READER_STATES: {
    ALL: 'all',
    ACTIVE: 'active',
    DISABLED: 'disabled',
  },
  SELECTION_SCRAPER_HIDDEN_ELEMENT: 'selection-scrapper-hidden-element',
  SWIPE_DIRECTION: {
    DOWN: 'down',
    LEFT: 'left',
    RIGHT: 'right',
    UP: 'up',
  },
  SESSION_EXPIRY: 60 * 60 * 1000 * 12, // 12 hours
  SESSION: {
    TYPES: SESSION_TYPES,
    // The tabs under the capture screen's header: logging drinks, everything
    // else about the session, and the people the user is out with, if any.
    SCREEN_TABS: {
      ADD: 'add',
      DETAILS: 'details',
      EVERYONE: 'everyone',
    },
    // Sessions v2 (docs/sessions-v2.md §4). A session carrying this
    // `schema_version` stores its drinks as `entries`; a session without it is
    // a legacy `drinks[timestamp][drinkKey]` session read through the adapter.
    SCHEMA_VERSION: 2,
    VISIBILITY: {
      FRIENDS: 'friends',
      PRIVATE: 'private',
    },
    // Where an entry was logged from (RFC §4.3 `source`).
    ENTRY_SOURCE: {
      PHONE: 'phone',
      WATCH: 'watch',
      LIVE_ACTIVITY: 'live_activity',
      WEB: 'web',
    },
    // `target_uid` of an entry logged for nobody in particular (RFC §4.3).
    ENTRY_TARGET_UNCLAIMED: 'unclaimed',
    // What made a session, in one word (docs/home-day-menu.md, 3). Mirrors
    // kiroku-api, which drops a word it doesn't know. Only stored with the
    // user's yes (`withOpenedFrom`), and nothing in the app shows it.
    OPENED_FROM: {
      // The start button on Home, without `HOME_DAY_MENU`.
      PLUS_LIVE: 'plus_live',
      PLUS_EDIT: 'plus_edit',
      // The same button, with it.
      PLUS_TODAY: 'plus_today',
      PLUS_YESTERDAY: 'plus_yesterday',
      PLUS_OTHER_DAY: 'plus_other_day',
      CALENDAR_TAP: 'calendar_tap',
      CALENDAR_HOLD: 'calendar_hold',
      // The button on the list of the user's sessions.
      DAY_LIST: 'day_list',
      // Home before the first session: a drink, or a button under the drinks.
      FIRST_DRINKS: 'first_drinks',
      STATISTICS: 'statistics',
      GROUP: 'group',
      // Joining somebody, when the join made a session.
      JOIN: 'join',
      // Drinks a shared session no longer took, kept as a session.
      LATE_DRINKS: 'late_drinks',
    },
    // The opt-out kiroku-api persists for `auto_close_sessions_after_hours`
    // (see its src/lib/sessions/constants.ts). Stored as this string rather
    // than removed, so an explicit "never" is distinguishable from "unset",
    // which falls back to the global default.
    AUTO_CLOSE_NEVER: 'never',
    MEMBER_ROLE: {
      ADMIN: 'admin',
      MEMBER: 'member',
    },
    MEMBER_STATUS: {
      INVITED: 'invited',
      ACTIVE: 'active',
      LEFT: 'left',
      REMOVED: 'removed',
    },
    JOINED_VIA: {
      INVITE: 'invite',
      LINK: 'link',
      CODE: 'code',
    },
    // How long after a drink or a session is removed the undo offer stays up.
    // Long enough to catch a slip, short enough that it cannot be mistaken for
    // a permanent control.
    UNDO_WINDOW_MS: 5000,
    // The same for a deleted session while the user is at the offer, with the
    // pointer or the focus, or has a screen reader on, where finding it takes
    // longer than seeing it.
    UNDO_WINDOW_EXTENDED_MS: 30000,
    // How long signing out waits for a delete that was still being held. The
    // request can't go out once the user is signed out.
    UNDO_SIGN_OUT_WAIT_MS: 3000,
    // How many minutes back the capture UI offers for a retro-add ("this beer
    // was 20 minutes ago"). 0 is "just now"; anything else goes in through the
    // per-entry edit.
    RETRO_ADD_OFFSETS_MINUTES: [0, 15, 30, 60, 120],
    // The local hour each part of the day starts at, for the default session
    // name ("Friday evening", RFC §9). Night runs from 22:00 until the morning
    // starts, and its hours after midnight still belong to the day the night
    // began on: a session started on Saturday at 01:00 is "Friday night".
    PART_OF_DAY_START: {
      MORNING: 6,
      LUNCHTIME: 11,
      AFTERNOON: 14,
      EVENING: 17,
      NIGHT: 22,
    },
  },
  STATUS_BAR_STYLE: {
    LIGHT_CONTENT: 'light-content',
    DARK_CONTENT: 'dark-content',
  },
  STORE_LINKS: {
    ANDROID: `https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE_NAME}`,
    // The App Store listing (com.kiroku.app, app id 6670502234). Update and
    // force-update prompts open this, so it must point at the live store app.
    IOS: 'https://apps.apple.com/app/id6670502234',
  },
  TOOLTIP_MAX_LINES: 3,
  THEME: {
    DEFAULT: 'light',
    FALLBACK: 'dark',
    DARK: 'dark',
    LIGHT: 'light',
    SYSTEM: 'system',
  },
  TEST_TOOL: {
    // Number of concurrent taps to open then the Test modal menu
    NUMBER_OF_TAPS: 4,
  },
  TIMING: {
    HOMEPAGE_INITIAL_RENDER: 'homepage_initial_render',
    RESIZE_DEBOUNCE_TIME: 100,
    SEARCH_OPTION_LIST_DEBOUNCE_TIME: 300,
    TOOLTIP_SENSE: 1000,
    TEST_TOOLS_MODAL_THROTTLE_TIME: 800,
    /** How long the friend list may hold skeleton rows, with nothing about
     *  the friends saved, waiting for its first read before showing whatever
     *  has arrived. A saved list never waits. */
    FRIENDS_COLD_SYNC_TIMEOUT: 4000,
  },
  INDENTS: '    ',
  DRINKS: {
    // Perhaps move to types?
    KEYS: {
      SMALL_BEER: 'small_beer',
      BEER: 'beer',
      COCKTAIL: 'cocktail',
      OTHER: 'other',
      STRONG_SHOT: 'strong_shot',
      WEAK_SHOT: 'weak_shot',
      WINE: 'wine',
    },
    ACTIONS: {
      ADD: 'add',
      REMOVE: 'remove',
    },
  },

  // Per-key serving-size + ABV defaults used when a DrinkEntry does not carry
  // explicit `volume_ml` / `abv` overrides. SDU math falls back to these so the
  // legacy numeric form produces the same result as an entry stamped with
  // these values. Keyed by `CONST.DRINKS.KEYS` string values.
  DRINK_DEFAULTS: {
    small_beer: {ml: 330, abv: 0.05},
    beer: {ml: 500, abv: 0.05},
    wine: {ml: 150, abv: 0.12},
    cocktail: {ml: 250, abv: 0.1},
    strong_shot: {ml: 40, abv: 0.4},
    weak_shot: {ml: 40, abv: 0.2},
    other: {ml: 200, abv: 0.1},
  },

  /**
   * Serving presets the capture UI offers per drink type, first one the
   * default from `DRINK_DEFAULTS`. Picking any other stamps `volume_ml` and
   * `abv` on the entry (RFC §4.3), which is what turns an assumed standard
   * drink into a measured one: a 0.5 l 7% IPA and a 0.33 l 4% lager are both
   * "a beer" to the unit count, but not to the SDU math.
   *
   * Kept short on purpose. These are the servings people actually order, not
   * a catalogue; anything else goes in through the per-entry edit.
   */
  DRINK_PRESETS: {
    small_beer: [
      {ml: 330, abv: 0.05},
      {ml: 250, abv: 0.05},
      {ml: 330, abv: 0.04},
      {ml: 330, abv: 0.07},
    ],
    beer: [
      {ml: 500, abv: 0.05},
      {ml: 400, abv: 0.05},
      {ml: 500, abv: 0.04},
      {ml: 500, abv: 0.07},
    ],
    wine: [
      {ml: 150, abv: 0.12},
      {ml: 100, abv: 0.12},
      {ml: 200, abv: 0.12},
      {ml: 150, abv: 0.14},
    ],
    cocktail: [
      {ml: 250, abv: 0.1},
      {ml: 200, abv: 0.08},
      {ml: 300, abv: 0.12},
      {ml: 150, abv: 0.15},
    ],
    strong_shot: [
      {ml: 40, abv: 0.4},
      {ml: 20, abv: 0.4},
      {ml: 50, abv: 0.4},
      {ml: 40, abv: 0.5},
    ],
    weak_shot: [
      {ml: 40, abv: 0.2},
      {ml: 20, abv: 0.2},
      {ml: 50, abv: 0.2},
      {ml: 40, abv: 0.3},
    ],
    other: [
      {ml: 200, abv: 0.1},
      {ml: 100, abv: 0.1},
      {ml: 330, abv: 0.05},
      {ml: 40, abv: 0.4},
    ],
  },

  /**
   * The sizes and strengths the session screen's two steppers walk through
   * for each drink type, smallest first. A stepper moves one of the two and
   * leaves the other alone, so the lists hold every value the type's presets
   * use. Beer and wine go by 0.5%, shots by 5%. Any value in between is typed
   * on the number pad (docs/serving-input.md).
   *
   * The sizes and the half-percent steps are proposals nobody has confirmed,
   * so this is the one place that holds them.
   *
   * Every strength is a whole number of tenths of a percent over 1000, which
   * is how a typed one is stored too, so equal strengths are equal numbers.
   */
  DRINK_SERVING_STEPS: {
    small_beer: {
      ml: [200, 250, 300, 330, 400],
      abv: [
        0, 0.005, 0.01, 0.015, 0.02, 0.025, 0.03, 0.035, 0.04, 0.045, 0.05,
        0.055, 0.06, 0.065, 0.07, 0.075, 0.08, 0.085, 0.09, 0.095, 0.1, 0.105,
        0.11, 0.115, 0.12, 0.125, 0.13, 0.135, 0.14, 0.145, 0.15,
      ],
    },
    beer: {
      ml: [300, 330, 400, 500, 1000],
      abv: [
        0, 0.005, 0.01, 0.015, 0.02, 0.025, 0.03, 0.035, 0.04, 0.045, 0.05,
        0.055, 0.06, 0.065, 0.07, 0.075, 0.08, 0.085, 0.09, 0.095, 0.1, 0.105,
        0.11, 0.115, 0.12, 0.125, 0.13, 0.135, 0.14, 0.145, 0.15,
      ],
    },
    wine: {
      ml: [100, 150, 200, 250, 500, 750],
      abv: [
        0.05, 0.055, 0.06, 0.065, 0.07, 0.075, 0.08, 0.085, 0.09, 0.095, 0.1,
        0.105, 0.11, 0.115, 0.12, 0.125, 0.13, 0.135, 0.14, 0.145, 0.15, 0.16,
        0.17, 0.18, 0.19, 0.2, 0.21, 0.22,
      ],
    },
    cocktail: {
      ml: [100, 150, 200, 250, 300, 400, 500],
      abv: [0, 0.05, 0.08, 0.1, 0.12, 0.15, 0.2, 0.25, 0.3, 0.4],
    },
    strong_shot: {
      ml: [20, 30, 40, 50, 100],
      abv: [
        0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7,
        0.75, 0.8, 0.85, 0.9, 0.95,
      ],
    },
    weak_shot: {
      ml: [20, 30, 40, 50, 100],
      abv: [
        0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7,
        0.75, 0.8, 0.85, 0.9, 0.95,
      ],
    },
    other: {
      ml: [20, 40, 100, 200, 330, 500, 750],
      abv: [
        0, 0.02, 0.04, 0.05, 0.06, 0.08, 0.1, 0.12, 0.15, 0.2, 0.25, 0.3, 0.35,
        0.4, 0.45, 0.5, 0.6, 0.7,
      ],
    },
  },

  /**
   * What a typed serving may be. The server takes any size above 0 and any
   * strength from 0 to 1; these keep out what is most likely a slip.
   */
  DRINK_SERVING_LIMITS: {
    ml: {min: 5, max: 2000},
    abv: {min: 0, max: 0.96},
  },

  UNICODE: {
    LTR: '\u2066',
  },

  // The server has a WAF (Web Application Firewall) which will strip out HTML/XML tags using this regex pattern.
  // It's copied here so that the same regex pattern can be used in form validations to be consistent with the server.
  VALIDATE_FOR_HTML_TAG_REGEX: /<([^>\s]+)(?:[^>]*?)>/g,

  VALIDATE_FOR_LEADINGSPACES_HTML_TAG_REGEX: /<([\s]+.+[\s]*)>/g,

  VIDEO_PLAYER: {
    MIN_WIDTH: 170,
    MIN_HEIGHT: 120,
  },

  WHITELISTED_TAGS: [/<>/, /< >/, /<->/, /<-->/, /<br>/, /<br\/>/],

  /**
   * native IDs for close buttons in Overlay component
   */
  OVERLAY: {
    TOP_BUTTON_NATIVE_ID: 'overLayTopButton',
    BOTTOM_BUTTON_NATIVE_ID: 'overLayBottomButton',
  },

  BACK_BUTTON_NATIVE_ID: 'backButton',

  WEEK_STARTS_ON: 1, // Monday

  ALL_COUNTRIES: {
    AF: 'Afghanistan',
    AX: 'Åland Islands',
    AL: 'Albania',
    DZ: 'Algeria',
    AS: 'American Samoa',
    AD: 'Andorra',
    AO: 'Angola',
    AI: 'Anguilla',
    AQ: 'Antarctica',
    AG: 'Antigua & Barbuda',
    AR: 'Argentina',
    AM: 'Armenia',
    AW: 'Aruba',
    AC: 'Ascension Island',
    AU: 'Australia',
    AT: 'Austria',
    AZ: 'Azerbaijan',
    BS: 'Bahamas',
    BH: 'Bahrain',
    BD: 'Bangladesh',
    BB: 'Barbados',
    BY: 'Belarus',
    BE: 'Belgium',
    BZ: 'Belize',
    BJ: 'Benin',
    BM: 'Bermuda',
    BT: 'Bhutan',
    BO: 'Bolivia',
    BA: 'Bosnia & Herzegovina',
    BW: 'Botswana',
    BR: 'Brazil',
    IO: 'British Indian Ocean Territory',
    VG: 'British Virgin Islands',
    BN: 'Brunei',
    BG: 'Bulgaria',
    BF: 'Burkina Faso',
    BI: 'Burundi',
    KH: 'Cambodia',
    CM: 'Cameroon',
    CA: 'Canada',
    CV: 'Cape Verde',
    BQ: 'Caribbean Netherlands',
    KY: 'Cayman Islands',
    CF: 'Central African Republic',
    TD: 'Chad',
    CL: 'Chile',
    CN: 'China',
    CX: 'Christmas Island',
    CC: 'Cocos (Keeling) Islands',
    CO: 'Colombia',
    KM: 'Comoros',
    CG: 'Congo - Brazzaville',
    CD: 'Congo - Kinshasa',
    CK: 'Cook Islands',
    CR: 'Costa Rica',
    CI: "Côte d'Ivoire",
    HR: 'Croatia',
    CU: 'Cuba',
    CW: 'Curaçao',
    CY: 'Cyprus',
    CZ: 'Czech Republic',
    DK: 'Denmark',
    DJ: 'Djibouti',
    DM: 'Dominica',
    DO: 'Dominican Republic',
    EC: 'Ecuador',
    EG: 'Egypt',
    SV: 'El Salvador',
    GQ: 'Equatorial Guinea',
    ER: 'Eritrea',
    EE: 'Estonia',
    ET: 'Ethiopia',
    FK: 'Falkland Islands',
    FO: 'Faroe Islands',
    FJ: 'Fiji',
    FI: 'Finland',
    FR: 'France',
    GF: 'French Guiana',
    PF: 'French Polynesia',
    TF: 'French Southern Territories',
    GA: 'Gabon',
    GM: 'Gambia',
    GE: 'Georgia',
    DE: 'Germany',
    GH: 'Ghana',
    GI: 'Gibraltar',
    GR: 'Greece',
    GL: 'Greenland',
    GD: 'Grenada',
    GP: 'Guadeloupe',
    GU: 'Guam',
    GT: 'Guatemala',
    GG: 'Guernsey',
    GN: 'Guinea',
    GW: 'Guinea-Bissau',
    GY: 'Guyana',
    HT: 'Haiti',
    HN: 'Honduras',
    HK: 'Hong Kong',
    HU: 'Hungary',
    IS: 'Iceland',
    IN: 'India',
    ID: 'Indonesia',
    IR: 'Iran',
    IQ: 'Iraq',
    IE: 'Ireland',
    IM: 'Isle of Man',
    IL: 'Israel',
    IT: 'Italy',
    JM: 'Jamaica',
    JP: 'Japan',
    JE: 'Jersey',
    JO: 'Jordan',
    KZ: 'Kazakhstan',
    KE: 'Kenya',
    KI: 'Kiribati',
    XK: 'Kosovo',
    KW: 'Kuwait',
    KG: 'Kyrgyzstan',
    LA: 'Laos',
    LV: 'Latvia',
    LB: 'Lebanon',
    LS: 'Lesotho',
    LR: 'Liberia',
    LY: 'Libya',
    LI: 'Liechtenstein',
    LT: 'Lithuania',
    LU: 'Luxembourg',
    MO: 'Macau',
    MK: 'Macedonia',
    MG: 'Madagascar',
    MW: 'Malawi',
    MY: 'Malaysia',
    MV: 'Maldives',
    ML: 'Mali',
    MT: 'Malta',
    MH: 'Marshall Islands',
    MQ: 'Martinique',
    MR: 'Mauritania',
    MU: 'Mauritius',
    YT: 'Mayotte',
    MX: 'Mexico',
    FM: 'Micronesia',
    MD: 'Moldova',
    MC: 'Monaco',
    MN: 'Mongolia',
    ME: 'Montenegro',
    MS: 'Montserrat',
    MA: 'Morocco',
    MZ: 'Mozambique',
    MM: 'Myanmar (Burma)',
    NA: 'Namibia',
    NR: 'Nauru',
    NP: 'Nepal',
    NL: 'Netherlands',
    NC: 'New Caledonia',
    NZ: 'New Zealand',
    NI: 'Nicaragua',
    NE: 'Niger',
    NG: 'Nigeria',
    NU: 'Niue',
    NF: 'Norfolk Island',
    KP: 'North Korea',
    MP: 'Northern Mariana Islands',
    NO: 'Norway',
    OM: 'Oman',
    PK: 'Pakistan',
    PW: 'Palau',
    PS: 'Palestinian Territories',
    PA: 'Panama',
    PG: 'Papua New Guinea',
    PY: 'Paraguay',
    PE: 'Peru',
    PH: 'Philippines',
    PN: 'Pitcairn Islands',
    PL: 'Poland',
    PT: 'Portugal',
    PR: 'Puerto Rico',
    QA: 'Qatar',
    RE: 'Réunion',
    RO: 'Romania',
    RU: 'Russia',
    RW: 'Rwanda',
    BL: 'Saint Barthélemy',
    WS: 'Samoa',
    SM: 'San Marino',
    ST: 'São Tomé & Príncipe',
    SA: 'Saudi Arabia',
    SN: 'Senegal',
    RS: 'Serbia',
    SC: 'Seychelles',
    SL: 'Sierra Leone',
    SG: 'Singapore',
    SX: 'Sint Maarten',
    SK: 'Slovakia',
    SI: 'Slovenia',
    SB: 'Solomon Islands',
    SO: 'Somalia',
    ZA: 'South Africa',
    GS: 'South Georgia & South Sandwich Islands',
    KR: 'South Korea',
    SS: 'South Sudan',
    ES: 'Spain',
    LK: 'Sri Lanka',
    SH: 'St. Helena',
    KN: 'St. Kitts & Nevis',
    LC: 'St. Lucia',
    MF: 'St. Martin',
    PM: 'St. Pierre & Miquelon',
    VC: 'St. Vincent & Grenadines',
    SD: 'Sudan',
    SR: 'Suriname',
    SJ: 'Svalbard & Jan Mayen',
    SZ: 'Swaziland',
    SE: 'Sweden',
    CH: 'Switzerland',
    SY: 'Syria',
    TW: 'Taiwan',
    TJ: 'Tajikistan',
    TZ: 'Tanzania',
    TH: 'Thailand',
    TL: 'Timor-Leste',
    TG: 'Togo',
    TK: 'Tokelau',
    TO: 'Tonga',
    TT: 'Trinidad & Tobago',
    TA: 'Tristan da Cunha',
    TN: 'Tunisia',
    TR: 'Turkey',
    TM: 'Turkmenistan',
    TC: 'Turks & Caicos Islands',
    TV: 'Tuvalu',
    UM: 'U.S. Outlying Islands',
    VI: 'U.S. Virgin Islands',
    UG: 'Uganda',
    UA: 'Ukraine',
    AE: 'United Arab Emirates',
    GB: 'United Kingdom',
    US: 'United States',
    UY: 'Uruguay',
    UZ: 'Uzbekistan',
    VU: 'Vanuatu',
    VA: 'Vatican City',
    VE: 'Venezuela',
    VN: 'Vietnam',
    WF: 'Wallis & Futuna',
    EH: 'Western Sahara',
    YE: 'Yemen',
    ZM: 'Zambia',
    ZW: 'Zimbabwe',
  },
} as const;

type Country = keyof typeof CONST.ALL_COUNTRIES;

export type {Country};

export default CONST;
