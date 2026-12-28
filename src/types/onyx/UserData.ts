import type {TupleToUnion} from 'type-fest';
import type TIMEZONES from '@src/TIMEZONES';
import type {Timestamp, UserID, UserList} from './OnyxCommon';
import type {DrinkingSessionId} from './DrinkingSession';
import type FriendRequestList from './FriendRequestList';
import type PlusRecord from './PlusRecord';
import type {JoinedInvite, JoinedSessionId} from './JoinedSession';
import type Preferences from './Preferences';
import type SessionInvite from './SessionInvite';
import type UserStatus from './UserStatus';

/** Selectable timezones */
type SelectedTimezone = TupleToUnion<typeof TIMEZONES>;

/** A timezone model */
type Timezone = {
  /** Value of selected timezone */
  selected?: SelectedTimezone;

  /** Whether timezone is automatically set */
  automatic?: boolean;
};

/** A user profile data model */
type Profile = {
  /** User first name */
  first_name?: string;

  /** User last name */
  last_name?: string;

  /** User display name */
  display_name: string;

  /** A full URL to the user's profile photo, as stored in the storage bucket */
  photo_url: string;

  /**
   * Whether the user has explicitly chosen their username on the post-auth
   * username screen. New accounts (email signup, Apple, Google) write `false`
   * here so the gate fires once; legacy users created before this flag was
   * introduced read as `undefined`, which we treat as `true` (grandfathered).
   */
  username_chosen?: boolean;
};

/** Lifecycle state of a supporter subscription, mirrored from RevenueCat. */
type SupporterStatus = 'active' | 'grace_period' | 'expired' | 'cancelled';

/** A model of user's private data */
type UserPrivateData = {
  /** User birthdate, stored as a timestamp */
  birthdate?: Timestamp;

  /** User weight */
  weight?: number;

  /** User gender */
  gender?: string;

  /** Whether the user currently has an active supporter subscription. Undefined is treated as false. */
  is_supporter?: boolean;

  /** ISO timestamp of when the user first became a supporter, or null if never. */
  supporter_since?: string | null;

  /** Subscription tier identifier (kept open for future tiers). */
  supporter_tier?: string | null;

  /** ISO timestamp of when the current entitlement expires, or null if not applicable. */
  supporter_expires_at?: string | null;

  /** Detailed lifecycle status of the supporter subscription. */
  supporter_status?: SupporterStatus | null;

  /** Who has Kiroku Plus, as the server keeps it. Read it through `usePlus`. */
  plus?: PlusRecord;
};

/** A model of user's public data */
type UserPublicData = {
  /** A timestamp marking the last activity of the user  */
  last_active?: Timestamp;
};

/** Onboarding progress data */
type OnboardingData = {
  /** Timestamp when the user completed onboarding */
  completed_at?: Timestamp;

  /** The last onboarding path visited, used to resume progress */
  last_visited_path?: string;
};

/** A collection of a single user's data */
type UserData = {
  /** A timestamp marking when the user agreed to the terms and conditions */
  agreed_to_terms_at?: Timestamp;

  /** Version of the Terms & Conditions the user agreed to */
  agreed_to_terms_version?: number;

  /**
   * Earliest `start_time` across all drinking sessions this user has ever
   * recorded. Persisted so the calendar can render a truthful "started
   * tracking on" floor without relying on whichever subset of sessions
   * happens to be loaded. Undefined for users who have no sessions yet, and
   * for legacy accounts until the one-time backfill runs.
   */
  earliest_session_at?: Timestamp;

  /** Onboarding progress data */
  onboarding?: OnboardingData;

  /** A list of friend requests of this user */
  friend_requests?: FriendRequestList;

  /** A list of friends of this user */
  friends?: UserList;

  /**
   * The signed-in user's personal invite code, the `<code>` in
   * `https://app.kiroku.cz/add/<code>`. Server-generated on first
   * `GET /v1/friends/invite` and rotated by `POST /v1/friends/invite/reset`;
   * also hydrated with the rest of `users/{uid}` on `app/open`. Only present on
   * the user's own record.
   */
  invite_code?: string;

  /**
   * The signed-in user's pending invitations to shared sessions, keyed by
   * session id. Server-written, and hydrated with the rest of `users/{uid}` on
   * `app/open` and live after that. Only present on the user's own record, and
   * ignored by the UI unless `SHARED_SESSIONS` is on.
   */
  session_invites?: Record<DrinkingSessionId, SessionInvite>;

  /**
   * The signed-in user's pending invitations to join sessions with someone,
   * keyed by the id of the link. Hydrated like `session_invites`, and ignored
   * by the UI unless `JOINED_SESSIONS` is on.
   */
  joined_invites?: Record<JoinedSessionId, JoinedInvite>;

  /**
   * The signed-in user's OWN outbound block list: a map of uids this user has
   * blocked (`{[uid]: true}`). Server-authoritative — written by the kiroku-api
   * BlockUser/UnblockUser handlers and hydrated into Onyx the same way `friends`
   * is: via the whole `users/{uid}` node on `app/open` plus Pusher + `/v1/updates`.
   * Only ever populated for the signed-in user's own `USER_DATA_LIST` entry; a
   * user can NOT see who has blocked *them* (that list stays owner-private
   * server-side). The UI uses it to filter blocked users out of discovery and
   * consumption surfaces, and to drive the Settings → Privacy → Blocked users
   * management screen, as defense-in-depth on top of the server's block gate.
   */
  blocked?: UserList;

  /**
   * Whether an admin has banned/suspended this account (`users/{uid}/banned`,
   * Kiroku #766/#1238). Server-authoritative — written by the kiroku-api admin
   * ban/unban handlers (which also disable the Firebase Auth account) and pushed
   * to the signed-in user's own `USER_DATA_LIST` entry via Pusher / `/v1/updates`
   * / `app/open`. The app reads it on the OWN record to force an immediate
   * "account suspended" lockout + sign-out, instead of waiting for the Firebase
   * token to expire. Not meaningful on other users' records.
   */
  banned?: boolean;

  /** User's private data */
  private_data?: UserPrivateData;

  /** User's profile data */
  profile: Profile;

  /** User's private data */
  public_data?: UserPublicData;

  /** Role of this user */
  role: string;

  /** User's timezone settings */
  timezone?: Timezone;

  /**
   * Public mirror of the supporter flag — readable by friends so the badge
   * can render. Renewal dates and detailed status stay private. Written
   * server-side by the RevenueCat webhook; undefined is treated as false.
   */
  is_supporter?: boolean;

  /**
   * A FRIEND's rendering preferences (units→colors, drinks→units, palette),
   * denormalized here by the privacy-enforced `GET /v1/users/:uid/preferences`
   * read so their sessions render with their own colors. Only present for
   * friends whose data the viewer is allowed to see; a denied/hidden read
   * evicts it (Kiroku #786). The signed-in user's own preferences live in the
   * top-level `preferences` Onyx key, not here.
   */
  preferences?: Preferences;

  /**
   * A FRIEND's presence + latest session (`user_status`), denormalized here by
   * the privacy-enforced `GET /v1/users/:uid/status` read. Only present for
   * friends whose data the viewer is allowed to see; a denied/hidden read
   * evicts it (#786). The own user's status has no top-level Onyx key.
   */
  user_status?: UserStatus;
};

/** A collection of user data of multiple users */
type UserDataList = Record<UserID, UserData>;

/** A collection of profile data of multiple users */
type ProfileList = Record<UserID, Profile>;

/** Model of user data metadata */
type UserDataMetadata = {
  /** Whether we are waiting for the data to load via the API */
  isLoading?: boolean;
};

export default UserData;
export type {
  OnboardingData,
  Profile,
  SupporterStatus,
  Timezone,
  SelectedTimezone,
  UserPublicData,
  UserPrivateData,
  UserDataList,
  UserDataMetadata,
  ProfileList,
};
