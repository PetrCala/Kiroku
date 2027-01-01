import type {OnyxCollection, OnyxEntry, OnyxUpdate} from 'react-native-onyx';
import type {ValueOf} from 'type-fest';
import type CONST from './CONST';
import type * as FormTypes from './types/form';
import type * as OnyxTypes from './types/onyx';
import type AssertTypesEqual from './types/utils/AssertTypesEqual';
import type DeepValueOf from './types/utils/DeepValueOf';
import type {DateString, Timestamp, UserID} from './types/onyx/OnyxCommon';

/**
 * This is a file containing constants for all the top level keys in the onyx store
 */
const ONYXKEYS = {
  //   /** A unique ID for the device */
  DEVICE_ID: 'deviceID',

  /**
   * The Onyx schema version this store has been migrated up to, i.e. how many
   * entries of `migrateOnyx`'s MIGRATIONS list have already run to completion.
   * Missing means 0 (a fresh install, or one that predates this key), so the
   * full list runs once and the store is stamped afterwards. Device-level and
   * account-independent, hence preserved across sign-out (see KEYS_TO_PRESERVE).
   */
  ONYX_SCHEMA_VERSION: 'onyxSchemaVersion',

  /** Note: These are Persisted Requests - not all requests in the main queue as the key name might lead one to believe */
  PERSISTED_REQUESTS: 'networkRequestQueue',
  PERSISTED_ONGOING_REQUESTS: 'networkOngoingRequestQueue',

  /**
   * Writes the server refused that the user hasn't been told about yet, by
   * request id. The change is already rolled back; `RefusedWriteAlert` says so,
   * once, and clears the entry. Only writes made with a `refusalError` get one.
   * See `libs/RefusedWrites`.
   */
  REFUSED_WRITES: 'refusedWrites',

  /** Credentials to authenticate the user */
  CREDENTIALS: 'credentials',

  /**
   * Raw OAuth materials stashed when Apple/Google sign-in collides with an
   * existing email/password account. Read by the collision-resolution modal
   * to prompt for the existing password and call linkWithCredential.
   * Ephemeral: cleared on link, cancel, and cleanupSession.
   */
  PENDING_OAUTH_CREDENTIAL: 'pendingOAuthCredential',

  /** Onboarding progress for the current user (completed_at, last_visited_path) */
  NVP_ONBOARDING: 'nvp_onboarding',

  /** Version of the Terms & Conditions the user has most recently accepted */
  NVP_TERMS_ACCEPTED_VERSION: 'nvp_termsAcceptedVersion',

  /** The last session create action taken (for the Start Session Button) */
  START_SESSION_GLOBAL_CREATE: 'startSessionGlobalCreate',

  /** Keeps track if there is modal currently visible or not */
  MODAL: 'modal',

  //   /** Has information about the network status (offline/online) */
  NETWORK: 'network',

  /** Contains all the userData the user has access to, keyed by userID */
  USER_DATA_LIST: 'userDataList',

  /**
   * Per-friend offline-feedback state (pendingAction + dismissible errors),
   * keyed by the counterpart's userID. Client-only: the server never writes
   * this, so it survives `/v1/updates` + Pusher userData merges.
   */
  FRIENDS_METADATA: 'friendsMetadata',

  /**
   * Who the user may know, as the server last answered, and whether they have
   * hidden the row or switched it off (docs/friend-suggestions.md, 7). Read
   * once a day, and each answer replaces the one before.
   */
  FRIEND_SUGGESTIONS: 'friendSuggestions',

  /**
   * On how many days the row of suggestions was on screen and left alone, which
   * is what makes it rest (docs/friend-suggestions.md, 4). Never leaves the
   * device.
   */
  FRIEND_SUGGESTIONS_PACING: 'friendSuggestionsPacing',

  /** Contains all the private user data details of the user */
  USER_PRIVATE_DATA: 'private_userData',

  //   /** Information about the current session (authToken, userID, email, loading, error) */
  SESSION: 'session',

  //   /** Indicates which locale should be used */
  NVP_PREFERRED_LOCALE: 'nvp_preferredLocale',

  /** Per-viewed-user map of the day last seen in an enlarged calendar /
   *  day-overview scroll, keyed by the viewed user's ID. Consumed by the home &
   *  profile calendars so navigating back lands on the date the user was looking
   *  at — for the signed-in user AND for friends, each independently (one user's
   *  entry never affects another's; Rule 2). Reset (whole map) on app launch so
   *  every user's calendar opens on today the first time it's viewed per session. */
  NVP_LAST_VIEWED_CALENDAR_DATE: 'nvp_lastViewedCalendarPosition',

  /** One-time soft ask for push notification permission (see actions/PushNotification) */
  PUSH_NOTIFICATION_PROMPT: 'pushNotificationPrompt',

  /** Ongoing session data */
  ONGOING_SESSION_DATA: 'ongoingSessionData',

  /**
   * Sync bookkeeping for the live-session buffer: which local edit stamp was
   * enqueued to / acknowledged by the server. Lets a cold start keep offline
   * live edits authoritative instead of rolling them back to a stale snapshot.
   */
  ONGOING_SESSION_SYNC: 'ongoingSessionSync',

  /**
   * Finalized session writes the request queue permanently dropped (a
   * deterministic server rejection). Parked here so the data survives; each
   * app run re-enqueues them once and a successful delivery clears the entry.
   */
  UNSYNCED_SESSION_WRITES: 'unsyncedSessionWrites',

  /**
   * What was turned off in nearby friends that the server hasn't confirmed, by
   * user. It holds as off on this device until then, and survives sign-out
   * (see KEYS_TO_PRESERVE). Nothing about matches or places.
   */
  NEARBY_OWED_TURN_OFFS: 'nearbyOwedTurnOffs',

  /**
   * Per session, the server update (`lastUpdateID`) that acknowledged this
   * device's newest write to it. Compared with `SESSIONS_SNAPSHOT_UPDATE_ID`:
   * a full snapshot older than a session's acknowledged write predates that
   * write, so it may neither roll the session back nor clear it.
   */
  SESSION_WRITE_ACKS: 'sessionWriteAcks',

  /**
   * The session the user has just deleted, while they can still undo it. It
   * stays in `CACHED_DRINKING_SESSIONS` until the delete is sent. Stored, so
   * that a delete the app was closed on still goes out. See
   * `actions/SessionDelete`.
   */
  HELD_SESSION_DELETE: 'heldSessionDelete',

  /**
   * Drinks the user has just removed from a live shared session (a round, or
   * their own drink in one), while they can still undo it. Stored for the same
   * reason. See `actions/DrinkRemoval`.
   */
  HELD_DRINK_REMOVAL: 'heldDrinkRemoval',

  /**
   * Session ops the server refused, by op id. The change is already rolled
   * back; the live screen says why, once, and clears the entry. Written only
   * while `SHARED_SESSIONS` is on, and never for a network failure, which
   * keeps the op queued. See `libs/SessionOpRejections`.
   */
  SESSION_OP_REJECTIONS: 'sessionOpRejections',

  /**
   * The live session the server refused to start. It goes on here, with its
   * drinks, but the server has no session of that id and refuses whatever
   * follows for it. Only a sign-out clears this: an id is never used twice.
   */
  REFUSED_LIVE_SESSION: 'refusedLiveSession',

  /**
   * The morning recap the user is in the middle of (docs/morning-recap.md, 8).
   * Stored, so that what they remembered survives the app being closed. Never
   * leaves the device.
   */
  MORNING_RECAP_DRAFT: 'morningRecapDraft',

  /** The sessions whose recap was saved or left on this device */
  MORNING_RECAP_DONE: 'morningRecapDone',

  /** The night the recap has just ended, for the bar on Home */
  MORNING_RECAP_ENDED: 'morningRecapEnded',

  /** Edit session data */
  EDIT_SESSION_DATA: 'editSessionData',

  /** Whether the user is in a process of creating a new session */
  IS_CREATING_NEW_SESSION: 'isCreatingNewSession',

  /** How many months of the calendar the user has loaded already */
  SESSIONS_CALENDAR_MONTHS_LOADED: 'sessionsCalendarMonthsLoaded',

  /**
   * Cached snapshot of the Firebase `user_drinking_sessions/{uid}` node, keyed
   * by userID. Used to seed the in-memory state on cold launch so the home
   * screen can render before the live listener resolves. Firebase remains the
   * source of truth; this is a render-time accelerator only.
   *
   * To show sessions, read it through `useCachedDrinkingSessions`: it leaves
   * out a session that was just deleted but can still be undone.
   */
  CACHED_DRINKING_SESSIONS: 'cachedDrinkingSessions',

  /**
   * The server update (`lastUpdateID`) the current full sessions snapshot in
   * `CACHED_DRINKING_SESSIONS` was taken at: an `app/open` or a full reconnect.
   * Written in the same batch as the snapshot it describes.
   */
  SESSIONS_SNAPSHOT_UPDATE_ID: 'sessionsSnapshotUpdateID',

  /**
   * Per user, the `start_time` down to which `CACHED_DRINKING_SESSIONS` holds
   * their whole history (0 for all of it). Written in the same batch as the
   * sessions it describes (`SessionWindow`), and kept across launches with
   * them while the history baseline confirms it (`SessionHistory`).
   */
  SESSIONS_LOADED_FROM: 'sessionsLoadedFrom',

  /**
   * What this device vouches for about a user's session history: that it
   * rebuilt it from the server itself, when, as of which update and how far
   * back. While it stands, an app-open snapshot may keep the sessions older
   * than its window instead of dropping them. Emptied before a rebuild
   * replaces the sessions and filled in only once they are stored. See
   * `SessionHistory`.
   */
  SESSIONS_HISTORY_BASELINE: 'sessionsHistoryBaseline',

  /**
   * The server updates whose data is stored on this device, as ranges: each
   * entry maps the last update of a range to the update the range starts
   * after. An entry is written only once the data it stands for is stored, so
   * there is none for an update whose data never reached storage. Emptied as
   * snapshots take stock of it. See `SessionHistory`.
   */
  SESSIONS_STORED_UPDATE_RANGES: 'sessionsStoredUpdateRanges',

  /**
   * Friends' sessions for the Home feed (`GET /v1/feed`), as far as they were
   * loaded last. Kept apart from `CACHED_DRINKING_SESSIONS`, which has to hold
   * an unbroken run per person.
   */
  SESSION_FEED: 'sessionFeed',

  /**
   * Per signed-in user, the feed items that are no longer new and since when,
   * which is what the "3 new from friends" button counts against. Never leaves
   * the device.
   */
  SESSION_FEED_SEEN: 'sessionFeedSeen',

  /**
   * Per signed-in user, the sessions whose replay has started on this device
   * and when (docs/session-replay.md, 3). A session in here opens settled.
   * Named the way the feed names its items. Never leaves the device.
   */
  SESSION_REPLAY_PLAYED: 'sessionReplayPlayed',

  /**
   * "Replay sessions when I open them" in Settings > Preferences. Missing
   * means on. Device-level, survives sign-out (see KEYS_TO_PRESERVE).
   */
  SESSION_REPLAY_AUTOPLAY: 'sessionReplayAutoplay',

  /**
   * The user's groups and the invites waiting for them (`GET /v1/groups`). A
   * group that isn't in here isn't shown, whatever `COLLECTION.GROUP` holds.
   */
  GROUP_LIST: 'groupList',

  /**
   * The groups where the user has put the offer to compare months away, with
   * "Not now" or by stopping. Never leaves the device.
   */
  GROUP_MONTH_OFFERS_FOLDED: 'groupMonthOffersFolded',

  /**
   * The user's notification list as far as it was loaded last, and when the
   * server last heard it was opened (docs/notifications.md, 4). Replaced by app
   * open and by the first page, merged into by the rest.
   */
  NOTIFICATIONS: 'notifications',

  /**
   * When the list was last opened on this device, per signed-in user. Ahead of
   * `NOTIFICATIONS.seen_at` until the server has heard, and the later of the two
   * counts, so an app open answered from before that can't bring the number back.
   */
  NOTIFICATIONS_SEEN_AT: 'notificationsSeenAt',

  /** Is the app loading? */
  IS_LOADING_APP: 'isLoadingApp',

  /**
   * Has THIS auth session's `app/open` bootstrap successfully delivered the
   * signed-in user's record? Set only by `openApp`/`reconnectApp` success
   * (never their `finallyData`, which also runs on cancel/early-fail), reset on
   * cold launch and sign-out. The onboarding/terms readiness gates use this as
   * positive proof of hydration instead of `isLoadingApp === false`, which a
   * cancelled bootstrap flips while leaving a stale/persisted `USER_DATA_LIST`
   * record readable (the returning-Apple-user onboarding bug).
   */
  USER_DATA_HYDRATED: 'userDataHydrated',

  /**
   * The device has everything the server had at this time (ms, the device's
   * clock): when the last `app/open` or `ReconnectApp` that succeeded was asked
   * for. Written together with the data of the answer, and started over by every
   * launch. Read it through `ForegroundSync`.
   */
  SYNCED_AS_OF: 'syncedAsOf',

  /** Text to show when the app is loading */
  APP_LOADING_TEXT: 'appLoadingText',

  /** Is the test tools modal open? */
  IS_TEST_TOOLS_MODAL_OPEN: 'isTestToolsModalOpen',

  /** Developer-only premium-feature gating overrides (Test Tools panel). Only
   *  read/written outside production — see `@libs/actions/FeatureAccess`. */
  FEATURE_ACCESS_OVERRIDES: 'featureAccessOverrides',

  /** The last time a user has dismissed the app update modal */
  APP_UPDATE_DISMISSED: 'appUpdateDismissed',

  /** Count of tip-jar tips given on this device. Cosmetic only: it drives the
   *  thank-you line on the Support screen and nothing reads it to decide what
   *  the user may do (a tip unlocks nothing). Device-level, survives sign-out. */
  TIPS_GIVEN: 'tipsGiven',

  /** The one gated ask for the tip jar on Home: first-open clock, impressions,
   *  and the user's answer. Device-level like TIPS_GIVEN, survives sign-out,
   *  carries no user data. */
  TIP_JAR_PROMPT: 'tipJarPrompt',

  /** What this phone's store last said about Kiroku Plus, with the account it's
   *  about. Read it through `usePlus`. */
  PLUS_STORE_STATE: 'plusStoreState',

  /** When our own ads came up and what was done with them. Device-level like
   *  TIP_JAR_PROMPT and survives sign-out, except for the time a session was last
   *  closed and the last word on who has Plus, which are the user's. */
  PLUS_NUDGES: 'plusNudges',

  /** What a tester set in the Plus lab. Read and written only in test builds,
   *  see `@libs/Plus/lab`. */
  PLUS_LAB: 'plusLab',

  /** The last time a user has sent a verification email */
  VERIFY_EMAIL_SENT: 'verifyEmailSent',

  /** Set to the Firebase error code when the verification email fired on
   *  sign-up is rejected. While it is set no mail has gone out for the account,
   *  so VerifyEmailModal says so instead of pointing at the inbox. The next send
   *  that succeeds clears it. */
  VERIFY_EMAIL_SEND_FAILED: 'verifyEmailSendFailed',

  /** Is app in beta version */
  IS_BETA: 'isBeta',

  /** Whether we've checked if the user can auto login */
  HAS_CHECKED_AUTO_LOGIN: 'hasCheckedAutoLogin',

  //   // The theme setting set by the user in preferences.
  //   // This can be either "light", "dark" or "system"
  PREFERRED_THEME: 'preferredTheme',

  /** The signed-in user's preferences object, hydrated from `app/open`
   *  (kiroku-api) and kept in sync via the preferences write + `/v1/updates`. */
  PREFERENCES: 'preferences',

  /** The signed-in user's data-visibility settings, hydrated from `app/open`
   *  (kiroku-api) and echoed by the privacy write endpoints. Absent ⇒ fully
   *  visible (grandfathered default). */
  DATA_VISIBILITY: 'dataVisibility',

  /** Pending, refused and accepted privacy and safety writes (hide, clear
   *  location history, report), so the screens can say what really happened. */
  PRIVACY_METADATA: 'privacyMetadata',

  /** Global app configuration (version gating, maintenance, terms-update
   *  timestamp). Hydrated from `app/open` (kiroku-api) and kept live via the
   *  public `config` Pusher broadcast — global + last-write-wins, so it bypasses
   *  the per-user OnyxUpdates gap-detection pipeline. */
  CONFIG: 'config',

  //   // Information about the onyx updates IDs that were received from the server
  ONYX_UPDATES_FROM_SERVER: 'onyxUpdatesFromServer',

  //   // The last update ID that was applied to the client
  ONYX_UPDATES_LAST_UPDATE_ID_APPLIED_TO_CLIENT:
    'OnyxUpdatesLastUpdateIDAppliedToClient',

  /** Product events that haven't reached the server yet, for the next try (see `libs/ProductEvents`) */
  WAITING_PRODUCT_EVENTS: 'waitingProductEvents',

  /** Stores the route to open after changing app permission from settings */
  LAST_ROUTE: 'lastRoute',

  /** An invite link opened while signed out, resumed after sign-in and onboarding */
  PENDING_FRIEND_INVITE: 'pendingFriendInvite',

  /** Indicates whether an forced upgrade is required */
  UPDATE_REQUIRED: 'updateRequired',

  /**
   * Whether the size and strength steppers on the session screen are open. The
   * user never sets it as a preference: it is how they last left the bar above
   * the add button. Device-level, survives sign-out.
   */
  IS_SERVING_DETAILS_EXPANDED: 'isServingDetailsExpanded',

  /**
   * How the drink buttons of one-tap logging are laid out, from Settings >
   * Preferences. Missing means rows. Device-level, survives sign-out (see
   * KEYS_TO_PRESERVE).
   */
  DRINK_BUTTONS_LAYOUT: 'drinkButtonsLayout',

  /** Persisted filters for the Statistics tab navigator (range preset, custom range, drink-type subset). */
  STATISTICS_FILTERS: 'statisticsFilters',

  /** Admin-only: the full feedback collection, fetched on demand by SeeFeedbackScreen */
  FEEDBACK_LIST: 'feedbackList',

  /** Admin-only: the full bug-report collection, fetched on demand by SeeBugsScreen */
  BUG_LIST: 'bugList',

  //   /** Collection Keys */
  COLLECTION: {
    DRINKING_SESSION: 'drinkingSession_',
    /**
     * Per-user count of months the sessions calendar has been scrolled back.
     * Drives the Firebase `start_time` window for both the auth-user live
     * listener and the friend-profile one-shot fetcher.
     */
    SESSIONS_CALENDAR_MONTHS_BY_USER_ID: 'sessionsCalendarMonthsByUserID_',
    /**
     * Per-session map of drink-timestamp → GPS location, keyed by sessionId.
     * Sparse — only sessions where the user opted in to location tracking
     * during live capture have an entry. Mirrors the Firebase subtree at
     * `/user_session_locations/$uid/$sessionId`.
     */
    SESSION_LOCATIONS: 'sessionLocations_',
    /**
     * The whole shared session (everyone's entries), keyed by sessionId. The
     * prefix is the one kiroku-api writes (`ONYXKEYS.SHARED_SESSIONS_COLLECTION`),
     * so its `merge sharedSessions_<id>` updates land here untouched. A member's
     * own slice stays in `CACHED_DRINKING_SESSIONS`. Ignored by the UI unless
     * `SHARED_SESSIONS` is on.
     */
    SHARED_SESSION: 'sharedSessions_',
    /**
     * Who is in a joined session, keyed by the id of the link between their
     * sessions. Nobody's drinks are in it: each person's are in their own
     * session. The two prefixes are the ones kiroku-api writes, so its updates
     * land here untouched. Ignored by the UI unless `JOINED_SESSIONS` is on.
     */
    JOINED_SESSION: 'joinedSessions_',
    /** The sessions behind a link the user may see, as `SESSION_FEED` */
    JOINED_ENTRIES: 'joinedEntries_',
    /**
     * One group with its people, keyed by group id. The three group prefixes
     * are the ones kiroku-api writes, so its updates land here untouched. All
     * three are removed once `GROUP_LIST` no longer has the group.
     */
    GROUP: 'groups_',
    /** The sessions of the members who are friends, as `SESSION_FEED` */
    GROUP_FEED: 'groupFeed_',
    /** The comparison of a group, this month and last */
    GROUP_MONTHS: 'groupMonths_',
    /**
     * The updates of answered writes that wait for the request queue to drain,
     * one batch per key. Kept only until they are applied
     * (`QueuedOnyxUpdates`).
     */
    QUEUED_ONYX_UPDATES: 'queuedOnyxUpdates_',
  },

  //   /** List of Form ids */
  FORMS: {
    AUTH_FORM: 'authForm',
    AUTH_FORM_DRAFT: 'authFormDraft',
    PICK_USERNAME_FORM: 'pickUsernameForm',
    PICK_USERNAME_FORM_DRAFT: 'pickUsernameFormDraft',
    CLOSE_ACCOUNT_FORM: 'closeAccount',
    CLOSE_ACCOUNT_FORM_DRAFT: 'closeAccountDraft',
    DISPLAY_NAME_FORM: 'displayNameForm',
    DISPLAY_NAME_FORM_DRAFT: 'displayNameFormDraft',
    USER_NAME_FORM: 'userNameForm',
    USER_NAME_FORM_DRAFT: 'userNameFormDraft',
    EMAIL_FORM: 'emailForm',
    EMAIL_FORM_DRAFT: 'emailFormDraft',
    FORGOT_PASSWORD_FORM: 'forgotPasswordForm',
    FORGOT_PASSWORD_FORM_DRAFT: 'forgotPasswordFormDraft',
    PASSWORD_FORM: 'passwordForm',
    PASSWORD_FORM_DRAFT: 'passwordFormDraft',
    REPORT_BUG_FORM: 'reportBugForm',
    REPORT_BUG_FORM_DRAFT: 'reportBugFormDraft',
    FEEDBACK_FORM: 'feedbackForm',
    FEEDBACK_FORM_DRAFT: 'feedbackFormDraft',
    GROUP_NAME_FORM: 'groupNameForm',
    GROUP_NAME_FORM_DRAFT: 'groupNameFormDraft',
    SESSION_NAME_FORM: 'sessionNameForm',
    SESSION_NAME_FORM_DRAFT: 'sessionNameFormDraft',
    SESSION_NOTE_FORM: 'sessionNoteForm',
    SESSION_NOTE_FORM_DRAFT: 'sessionNoteFormDraft',
    SESSION_CAPTION_FORM: 'sessionCaptionForm',
    SESSION_CAPTION_FORM_DRAFT: 'sessionCaptionFormDraft',
  },
} as const;

type AllOnyxKeys = DeepValueOf<typeof ONYXKEYS>;

type OnyxFormValuesMapping = {
  [ONYXKEYS.FORMS.AUTH_FORM]: FormTypes.AuthForm;
  [ONYXKEYS.FORMS.PICK_USERNAME_FORM]: FormTypes.PickUsernameForm;
  [ONYXKEYS.FORMS.CLOSE_ACCOUNT_FORM]: FormTypes.CloseAccountForm;
  [ONYXKEYS.FORMS.DISPLAY_NAME_FORM]: FormTypes.DisplayNameForm;
  [ONYXKEYS.FORMS.USER_NAME_FORM]: FormTypes.UserNameForm;
  [ONYXKEYS.FORMS.EMAIL_FORM]: FormTypes.EmailForm;
  [ONYXKEYS.FORMS.FORGOT_PASSWORD_FORM]: FormTypes.ForgotPasswordForm;
  [ONYXKEYS.FORMS.PASSWORD_FORM]: FormTypes.PasswordForm;
  [ONYXKEYS.FORMS.REPORT_BUG_FORM]: FormTypes.ReportBugForm;
  [ONYXKEYS.FORMS.FEEDBACK_FORM]: FormTypes.FeedbackForm;
  [ONYXKEYS.FORMS.GROUP_NAME_FORM]: FormTypes.GroupNameForm;
  [ONYXKEYS.FORMS.SESSION_NAME_FORM]: FormTypes.SessionNameForm;
  [ONYXKEYS.FORMS.SESSION_NOTE_FORM]: FormTypes.SessionNoteForm;
  [ONYXKEYS.FORMS.SESSION_CAPTION_FORM]: FormTypes.SessionCaptionForm;
};

type OnyxFormDraftValuesMapping = {
  [K in keyof OnyxFormValuesMapping as `${K}Draft`]: OnyxFormValuesMapping[K];
};

type OnyxCollectionValuesMapping = {
  [ONYXKEYS.COLLECTION.DRINKING_SESSION]: OnyxTypes.DrinkingSession;
  [ONYXKEYS.COLLECTION.SESSIONS_CALENDAR_MONTHS_BY_USER_ID]: number;
  [ONYXKEYS.COLLECTION.SESSION_LOCATIONS]: OnyxTypes.SessionLocations;
  [ONYXKEYS.COLLECTION.SHARED_SESSION]: OnyxTypes.SharedSession;
  [ONYXKEYS.COLLECTION.JOINED_SESSION]: OnyxTypes.JoinedSession;
  [ONYXKEYS.COLLECTION.JOINED_ENTRIES]: OnyxTypes.JoinedEntries;
  [ONYXKEYS.COLLECTION.GROUP]: OnyxTypes.Group;
  [ONYXKEYS.COLLECTION.GROUP_FEED]: OnyxTypes.SessionFeedData;
  [ONYXKEYS.COLLECTION.GROUP_MONTHS]: OnyxTypes.GroupMonths;
  [ONYXKEYS.COLLECTION.QUEUED_ONYX_UPDATES]: OnyxUpdate[];
};

type OnyxValuesMapping = {
  [ONYXKEYS.NVP_ONBOARDING]: OnyxTypes.OnboardingData | [];
  [ONYXKEYS.NVP_TERMS_ACCEPTED_VERSION]: number;
  [ONYXKEYS.DEVICE_ID]: string;
  [ONYXKEYS.ONYX_SCHEMA_VERSION]: number;
  [ONYXKEYS.PERSISTED_REQUESTS]: OnyxTypes.Request[];
  [ONYXKEYS.PERSISTED_ONGOING_REQUESTS]: OnyxTypes.Request;
  [ONYXKEYS.REFUSED_WRITES]: OnyxTypes.RefusedWriteList;
  [ONYXKEYS.CREDENTIALS]: OnyxTypes.Credentials;
  [ONYXKEYS.PENDING_OAUTH_CREDENTIAL]: OnyxTypes.PendingOAuthCredential;
  [ONYXKEYS.START_SESSION_GLOBAL_CREATE]: OnyxTypes.StartSession;
  [ONYXKEYS.MODAL]: OnyxTypes.Modal;
  [ONYXKEYS.NETWORK]: OnyxTypes.Network;
  [ONYXKEYS.USER_DATA_LIST]: OnyxTypes.UserDataList;
  [ONYXKEYS.FRIENDS_METADATA]: OnyxTypes.FriendsMetadata;
  [ONYXKEYS.FRIEND_SUGGESTIONS]: OnyxTypes.FriendSuggestions;
  [ONYXKEYS.FRIEND_SUGGESTIONS_PACING]: OnyxTypes.FriendSuggestionsPacing;
  [ONYXKEYS.USER_PRIVATE_DATA]: OnyxTypes.UserPrivateData;
  [ONYXKEYS.SESSION]: OnyxTypes.Session;
  [ONYXKEYS.PUSH_NOTIFICATION_PROMPT]: OnyxTypes.PushNotificationPrompt;
  [ONYXKEYS.NVP_PREFERRED_LOCALE]: OnyxTypes.Locale;
  [ONYXKEYS.NVP_LAST_VIEWED_CALENDAR_DATE]: Record<
    UserID,
    DateString | 'current'
  >;
  [ONYXKEYS.ONGOING_SESSION_DATA]: OnyxTypes.DrinkingSession;
  [ONYXKEYS.ONGOING_SESSION_SYNC]: OnyxTypes.OngoingSessionSync;
  [ONYXKEYS.UNSYNCED_SESSION_WRITES]: OnyxTypes.UnsyncedSessionWriteList;
  [ONYXKEYS.NEARBY_OWED_TURN_OFFS]: OnyxTypes.NearbyOwedTurnOffs;
  [ONYXKEYS.SESSION_WRITE_ACKS]: OnyxTypes.SessionWriteAckList;
  [ONYXKEYS.HELD_SESSION_DELETE]: OnyxTypes.HeldSessionDelete;
  [ONYXKEYS.HELD_DRINK_REMOVAL]: OnyxTypes.HeldDrinkRemoval;
  [ONYXKEYS.SESSION_OP_REJECTIONS]: OnyxTypes.SessionOpRejectionList;
  [ONYXKEYS.REFUSED_LIVE_SESSION]: OnyxTypes.DrinkingSessionId;
  [ONYXKEYS.MORNING_RECAP_DRAFT]: OnyxTypes.RecapDraft;
  [ONYXKEYS.MORNING_RECAP_DONE]: OnyxTypes.RecapDoneList;
  [ONYXKEYS.MORNING_RECAP_ENDED]: OnyxTypes.RecapEndedNight;
  [ONYXKEYS.EDIT_SESSION_DATA]: OnyxTypes.DrinkingSession;
  [ONYXKEYS.IS_CREATING_NEW_SESSION]: boolean;
  [ONYXKEYS.SESSIONS_CALENDAR_MONTHS_LOADED]: number;
  [ONYXKEYS.CACHED_DRINKING_SESSIONS]: OnyxTypes.UserDrinkingSessionsList;
  [ONYXKEYS.SESSIONS_SNAPSHOT_UPDATE_ID]: number;
  [ONYXKEYS.SESSIONS_LOADED_FROM]: Record<UserID, number>;
  [ONYXKEYS.SESSIONS_HISTORY_BASELINE]: OnyxTypes.SessionsHistoryBaseline;
  [ONYXKEYS.SESSIONS_STORED_UPDATE_RANGES]: Record<string, number>;
  [ONYXKEYS.SESSION_FEED]: OnyxTypes.SessionFeedData;
  [ONYXKEYS.SESSION_FEED_SEEN]: OnyxTypes.SessionFeedSeen;
  [ONYXKEYS.SESSION_REPLAY_PLAYED]: OnyxTypes.SessionReplayPlayed;
  [ONYXKEYS.SESSION_REPLAY_AUTOPLAY]: boolean;
  [ONYXKEYS.GROUP_LIST]: OnyxTypes.GroupList;
  [ONYXKEYS.GROUP_MONTH_OFFERS_FOLDED]: Record<OnyxTypes.GroupID, true>;
  [ONYXKEYS.NOTIFICATIONS]: OnyxTypes.NotificationsData;
  [ONYXKEYS.NOTIFICATIONS_SEEN_AT]: OnyxTypes.NotificationsSeenAt;
  [ONYXKEYS.APP_LOADING_TEXT]: string;
  [ONYXKEYS.IS_LOADING_APP]: boolean;
  [ONYXKEYS.USER_DATA_HYDRATED]: boolean;
  [ONYXKEYS.SYNCED_AS_OF]: number;
  [ONYXKEYS.IS_TEST_TOOLS_MODAL_OPEN]: boolean;
  [ONYXKEYS.FEATURE_ACCESS_OVERRIDES]: OnyxTypes.FeatureAccessOverrides;
  [ONYXKEYS.APP_UPDATE_DISMISSED]: Timestamp;
  [ONYXKEYS.TIPS_GIVEN]: number;
  [ONYXKEYS.TIP_JAR_PROMPT]: OnyxTypes.TipJarPrompt;
  [ONYXKEYS.PLUS_STORE_STATE]: OnyxTypes.PlusStoreState;
  [ONYXKEYS.PLUS_NUDGES]: OnyxTypes.PlusNudges;
  [ONYXKEYS.PLUS_LAB]: OnyxTypes.PlusLab;
  [ONYXKEYS.VERIFY_EMAIL_SENT]: Timestamp;
  [ONYXKEYS.VERIFY_EMAIL_SEND_FAILED]: string;
  [ONYXKEYS.IS_BETA]: boolean;
  [ONYXKEYS.HAS_CHECKED_AUTO_LOGIN]: boolean;
  [ONYXKEYS.PREFERRED_THEME]: ValueOf<typeof CONST.THEME>;
  [ONYXKEYS.PREFERENCES]: OnyxTypes.Preferences;
  [ONYXKEYS.DATA_VISIBILITY]: OnyxTypes.DataVisibility;
  [ONYXKEYS.PRIVACY_METADATA]: OnyxTypes.PrivacyMetadata;
  [ONYXKEYS.CONFIG]: OnyxTypes.Config;
  [ONYXKEYS.ONYX_UPDATES_FROM_SERVER]: OnyxTypes.OnyxUpdatesFromServer;
  [ONYXKEYS.ONYX_UPDATES_LAST_UPDATE_ID_APPLIED_TO_CLIENT]: number;
  [ONYXKEYS.WAITING_PRODUCT_EVENTS]: OnyxTypes.WaitingProductEvents;
  [ONYXKEYS.LAST_ROUTE]: string;
  [ONYXKEYS.PENDING_FRIEND_INVITE]: OnyxTypes.PendingFriendInvite;
  [ONYXKEYS.UPDATE_REQUIRED]: boolean;
  [ONYXKEYS.IS_SERVING_DETAILS_EXPANDED]: boolean;
  [ONYXKEYS.DRINK_BUTTONS_LAYOUT]: OnyxTypes.DrinkButtonsLayout;
  [ONYXKEYS.STATISTICS_FILTERS]: OnyxTypes.StatisticsFilters;
  [ONYXKEYS.FEEDBACK_LIST]: OnyxTypes.FeedbackList;
  [ONYXKEYS.BUG_LIST]: OnyxTypes.BugList;
};

type OnyxValues = OnyxValuesMapping &
  OnyxCollectionValuesMapping &
  OnyxFormValuesMapping &
  OnyxFormDraftValuesMapping;

type OnyxCollectionKey = keyof OnyxCollectionValuesMapping;
type OnyxFormKey = keyof OnyxFormValuesMapping;
type OnyxFormDraftKey = keyof OnyxFormDraftValuesMapping;
type OnyxValueKey = keyof OnyxValuesMapping;

type OnyxKey =
  OnyxValueKey | OnyxCollectionKey | OnyxFormKey | OnyxFormDraftKey;
type OnyxValue<TOnyxKey extends OnyxKey> =
  TOnyxKey extends keyof OnyxCollectionValuesMapping
    ? OnyxCollection<OnyxValues[TOnyxKey]>
    : OnyxEntry<OnyxValues[TOnyxKey]>;

type MissingOnyxKeysError =
  `Error: Types don't match, OnyxKey type is missing: ${Exclude<
    AllOnyxKeys,
    OnyxKey
  >}`;
/** If this type errors, it means that the `OnyxKey` type is missing some keys. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
type AssertOnyxKeys = AssertTypesEqual<
  AllOnyxKeys,
  OnyxKey,
  MissingOnyxKeysError
>;

export default ONYXKEYS;
export type {
  OnyxValues,
  OnyxKey,
  OnyxCollectionKey,
  OnyxValue,
  OnyxValueKey,
  OnyxFormKey,
  OnyxFormValuesMapping,
  OnyxFormDraftKey,
  OnyxCollectionValuesMapping,
};
