import type {ValueOf} from 'type-fest';
import type CONST from '@src/CONST';
import type {DrinkingSessionId} from './DrinkingSession';
import type {GroupStatisticsLevel} from './GroupStatistics';
import type {Timestamp, UserID} from './OnyxCommon';
import type {SelectedTimezone} from './UserData';

/**
 * Groups as kiroku-api sends them (docs/groups.md, section 8). People see them
 * as "Crews".
 */

/** A group's id: a push id, made by the app that creates the group. */
type GroupID = string;

/** What somebody is in a group. Every group has exactly one owner. */
type GroupRole = ValueOf<typeof CONST.GROUP.ROLE>;

/** A picture the app knows (`CONST.GROUP.ICONS`). A stored key can be a newer one. */
type GroupIconKey = keyof typeof CONST.GROUP.ICONS;

/** One of the user's groups, as the Friends tab shows it. */
type GroupListItem = {
  /** The group's name */
  name: string;

  /** The key of its picture. May be one this version of the app doesn't know */
  icon: string;

  /** What the user is in it */
  role: GroupRole;

  /** The members who are the user's friends */
  friend_ids?: Record<UserID, true>;

  /** Whether a session is on in it */
  has_session?: boolean;
};

/** An invite to a group the user hasn't answered yet. */
type GroupListInvite = {
  /** The group's name */
  name: string;

  /** The key of the group's picture */
  icon: string;

  /** Who sent the invite */
  invited_by: UserID;

  /** When it was sent (ms) */
  invited_at: Timestamp;
};

/**
 * The user's groups and the invites waiting for them. A group is shown only if
 * it's in here, whatever else the device holds about it. Both parts are optional
 * because a single change can land before the first read.
 */
type GroupList = {
  /** The groups the user is in */
  groups?: Record<GroupID, GroupListItem>;

  /** The invites the user hasn't answered */
  invites?: Record<GroupID, GroupListInvite>;
};

/** Somebody's place in a group. */
type GroupMember = {
  /** What they are in it */
  role: GroupRole;

  /** When they joined (ms) */
  joined_at: Timestamp;
};

/** What a group shows of a person: a name and a photo, and nothing else. */
type GroupMemberProfile = {
  /** The person's display name */
  display_name: string;

  /** The person's photo, if they have one */
  photo_url?: string;
};

/** An invite somebody in the group sent, still unanswered. */
type GroupPendingInvite = {
  /** Who sent it */
  invited_by: UserID;

  /** When (ms) */
  invited_at: Timestamp;
};

/** A session that's on and shown on the group's page. */
type GroupSession = {
  /** The name the host typed. Absent when there is none: build the default */
  name?: string;

  /** When it started (ms) */
  start_time: Timestamp;

  /** Its time zone, for the default name */
  timezone?: SelectedTimezone;

  /** Whose it is. Always a member of the group */
  host_id: UserID;

  /** The host, and those in it whose live sessions the user may see today */
  member_ids: UserID[];

  /** How many more are in it */
  other_count: number;

  /** Whether the user is in it */
  is_member: boolean;
};

/**
 * One group with its people. Without a `name` it counts as not loaded: a change
 * can land before the first read, or after the group was left. Ask
 * `isGroupLoaded` before using it.
 */
type Group = {
  /** The group's id */
  id: GroupID;

  /** The group's name */
  name: string;

  /** The key of its picture. May be one this version of the app doesn't know */
  icon: string;

  /** When it was made (ms) */
  created_at: Timestamp;

  /** Whether every member may invite, or only the owner and the admins */
  members_can_invite: boolean;

  /** Everybody in the group the user may see, the user included */
  members: Record<UserID, GroupMember>;

  /** Names and photos of the members, and of the invited people the user may see */
  member_profiles?: Record<UserID, GroupMemberProfile>;

  /** Unanswered invites: all of them for the owner and admins, a member's own otherwise */
  invites?: Record<UserID, GroupPendingInvite>;

  /** Whether the user compares their month in this group */
  shares_month: boolean;

  /**
   * What the user shows of their statistics here. Never there without
   * `shares_month`. Read the two together with `getGroupSharing`
   */
  shares_statistics?: GroupStatisticsLevel;

  /** The sessions that are on */
  sessions?: Record<DrinkingSessionId, GroupSession>;
};

/** The kind of drink somebody logged most in a month. */
type GroupUsualDrink = ValueOf<typeof CONST.GROUP.USUAL>;

/** One person's month in the comparison. Never an amount. */
type GroupMonthPerson = {
  /** The days with nothing logged, of the days that are over */
  free_days?: number;

  /** The drink they logged most. Absent under three logged days */
  usual?: GroupUsualDrink;

  /** Nothing in this month or the one before, so there's no count */
  nothing_logged?: true;
};

/** One month of a group's comparison. */
type GroupMonth = {
  /** The month, as `YYYY-MM` */
  month: string;

  /** The days of it that are over */
  days: number;

  /** The user, and their friends in the group who compare too */
  people?: Record<UserID, GroupMonthPerson>;

  /** The user's own count by the same day a month earlier. Only in `current` */
  own_before?: {
    /** How many days that count is over */
    days: number;

    /** The days with nothing logged among them */
    free_days: number;
  };
};

/** The comparison of a group, always replaced as a whole. */
type GroupMonths = {
  /** This month */
  current: GroupMonth;

  /** Last month */
  previous: GroupMonth;
};

/**
 * What somebody sees of a group before they're in it: behind a link, or an
 * invite. Held by the screen, never stored. Signed out it's the name and the
 * picture only.
 */
type GroupPreview = {
  /** The group's name */
  name: string;

  /** The key of its picture */
  icon: string;

  /** How many people are in it, without those the user may not see */
  member_count?: number;

  /** Which of the user's friends are in it. Read it with `getPreviewFriendIDs` */
  friend_ids?: Record<UserID, true> | UserID[];

  /** The group's id, only for somebody who's in it already */
  group_id?: GroupID;
};

export default Group;
export type {
  GroupIconKey,
  GroupID,
  GroupList,
  GroupListInvite,
  GroupListItem,
  GroupMember,
  GroupMemberProfile,
  GroupMonth,
  GroupMonthPerson,
  GroupMonths,
  GroupPendingInvite,
  GroupPreview,
  GroupRole,
  GroupSession,
  GroupUsualDrink,
};
