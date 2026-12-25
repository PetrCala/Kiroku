import CONST from '@src/CONST';
import type {
  DrinkingSession,
  DrinkingSessionId,
  Group,
  GroupIconKey,
  GroupID,
  GroupList,
  GroupListInvite,
  GroupListItem,
  GroupMember,
  GroupMemberProfile,
  GroupMonth,
  GroupMonths,
  GroupPreview,
  GroupRole,
  GroupSession,
  GroupUsualDrink,
  SessionInviteOutcome,
  SharedSession,
} from '@src/types/onyx';
import type Locale from '@src/types/onyx/Locale';
import type {UserID, UserList} from '@src/types/onyx/OnyxCommon';
import {isBlocked} from './BlockUtils';
import * as FeatureFlags from './FeatureFlags';
import {normalizeInviteCode} from './FriendInviteUtils';
import LocaleUtils from './LocaleUtils';
import ProfanityFilter from './ProfanityFilter';
import {getFriendInviteRowStatus} from './SessionInviteUtils';
import type {
  FriendInviteRowStatus,
  FriendInviteState,
} from './SessionInviteUtils';
import {isSharedSession, isSharedSessionsEnabled} from './SharedSessionUtils';

/**
 * The rules of groups (docs/groups.md), without React and without requests:
 * who may do what, who is shown in which order, and what the month says.
 *
 * The server decides all of it again. What's here only keeps the app from
 * offering what would be refused.
 */

/** One of the user's groups, with its id. */
type GroupListEntry = GroupListItem & {
  /** The group's id */
  groupID: GroupID;
};

/** An invite to a group, with the group's id. */
type GroupInviteEntry = GroupListInvite & {
  /** The id of the group the invite is to */
  groupID: GroupID;
};

/** Somebody in a group, ready to be listed. */
type GroupMemberEntry = {
  /** Who it is */
  userID: UserID;

  /** Their role, and when they joined */
  member: GroupMember;

  /** Their name and photo. Absent when the server sent none */
  profile: GroupMemberProfile | undefined;

  /** Whether it's the user */
  isMe: boolean;
};

/** Somebody invited to a group who hasn't answered. */
type GroupInvitedEntry = {
  /** Who was invited */
  userID: UserID;

  /** Who sent the invite */
  invitedBy: UserID;

  /** Their name and photo. Absent when the server sent none */
  profile: GroupMemberProfile | undefined;

  /** Whether the user may take the invite back */
  canWithdraw: boolean;
};

/** What the user may do in a group as a whole. */
type GroupPermissions = {
  /** Send invites, and show the link and the QR code */
  canInvite: boolean;

  /** Change the name and the picture */
  canEdit: boolean;

  /** Choose who may invite */
  canSetWhoInvites: boolean;

  /** Give the group a new link */
  canResetLink: boolean;

  /** Hand the group over to somebody */
  canHandOver: boolean;

  /** End the group for everyone */
  canDelete: boolean;
};

/** What the user may do with one member. */
type GroupMemberPermissions = {
  /** Take them out of the group */
  canRemove: boolean;

  /** Make them an admin */
  canMakeAdmin: boolean;

  /** Make them a plain member again */
  canUnmakeAdmin: boolean;
};

/** One person's row in the comparison. */
type GroupMonthRow = {
  /** Who it is */
  userID: UserID;

  /** Their name and photo. Absent when the server sent none */
  profile: GroupMemberProfile | undefined;

  /** Whether it's the user */
  isMe: boolean;

  /** Days with nothing logged. Absent when there's no count to show */
  freeDays: number | undefined;

  /** The days that are over, the same for everybody */
  days: number;

  /** What they drink most, if anything stands out */
  usual: GroupUsualDrink | undefined;

  /** Nothing logged in either month: say that instead of a number */
  hasNothingLogged: boolean;

  /** The user's own count by the same day a month earlier, on their row only */
  freeDaysBefore: number | undefined;
};

/** How many people usually drink one kind of drink. */
type GroupDrinkCount = {
  /** The kind */
  usual: GroupUsualDrink;

  /** How many people, never how many drinks */
  count: number;
};

/** A session on a group's page, with its id. */
type GroupSessionEntry = GroupSession & {
  /** The session's id */
  sessionId: DrinkingSessionId;
};

/**
 * What the big button on a group's page does:
 * - `start`: begin a session with the group.
 * - `bring`: the user has a session of their own on, so it's shared.
 * - `open`: they're in one that's somebody else's, or theirs is here already.
 */
type GroupStartKind = 'start' | 'bring' | 'open';

/** The people a line of text names, and how many it only counts. */
type PeopleSummary = {
  /** The first few names */
  names: string[];

  /** Everybody else */
  otherCount: number;
};

/** How many people a line of text names before it counts the rest. */
const MAX_NAMES_IN_TEXT = 2;

/** Why a group can't have a name. */
type GroupNameProblem = 'empty' | 'too_long' | 'profanity';

const {ROLE} = CONST.GROUP;

/** Push ids, the only ids a group has. The server refuses anything else. */
const GROUP_ID_PATTERN = /^[A-Za-z0-9_-]{20}$/;

/** Who comes first in a list of members. */
const ROLE_ORDER: Record<GroupRole, number> = {
  [ROLE.OWNER]: 0,
  [ROLE.ADMIN]: 1,
  [ROLE.MEMBER]: 2,
};

/** The order drinks are named in when as many people drink one as another. */
const USUAL_ORDER: readonly GroupUsualDrink[] = Object.values(
  CONST.GROUP.USUAL,
);

const ICONS: Partial<Record<string, string>> = CONST.GROUP.ICONS;
const DRINK_ICONS: readonly string[] = CONST.GROUP.DRINK_ICONS;

/**
 * Whether groups are on. Use it outside React; components use
 * `useGroupsEnabled`.
 */
function isGroupsEnabled(): boolean {
  return FeatureFlags.isEnabled('GROUPS');
}

/**
 * Whether statistics can be compared in a group. Use it outside React;
 * components use `useGroupStatisticsEnabled`, which decides whether anybody gets
 * as far as asking.
 */
function isGroupStatisticsEnabled(): boolean {
  return isGroupsEnabled() && FeatureFlags.isEnabled('GROUP_STATISTICS');
}

/**
 * Whether a group can have sessions: groups together with shared sessions. Use
 * it outside React; components use `useGroupSessionsEnabled`.
 */
function isGroupSessionsEnabled(): boolean {
  return isGroupsEnabled() && isSharedSessionsEnabled();
}

/** Whether something out of a link can be a group's id. */
function isGroupID(value: unknown): value is GroupID {
  return typeof value === 'string' && GROUP_ID_PATTERN.test(value);
}

/**
 * The code from a group's link, trimmed and lowercased, or `undefined` if it
 * can't be one. It has the same shape as a friend invite's.
 */
function normalizeGroupCode(raw: unknown): string | undefined {
  return normalizeInviteCode(raw);
}

/** The link to a group, also what its QR code holds. */
function getGroupLink(code: string): string {
  return `${CONST.GROUP.LINK_BASE_URL}${code}`;
}

/**
 * Whether the device holds the group itself, and not just a change to it that
 * landed before the first read or after the user left.
 */
function isGroupLoaded(group: Group | null | undefined): group is Group {
  return !!group?.name && !!group.members;
}

/** The emoji for a picture's key. `undefined` for one this app doesn't know. */
function getGroupEmoji(icon: string | undefined): string | undefined {
  // A key such as `constructor` would otherwise find something on the prototype.
  return icon !== undefined && getGroupIconKeys().some(key => key === icon)
    ? ICONS[icon]
    : undefined;
}

/** The first letter of a group's name, for a picture this app doesn't know. */
function getGroupInitial(name: string | undefined): string {
  // By code points, so a name that starts with an emoji keeps it whole.
  return ([...(name?.trim() ?? '')].at(0) ?? '').toLocaleUpperCase();
}

/** The keys to choose from, in the order the picker shows them. */
function getGroupIconKeys(): GroupIconKey[] {
  return Object.keys(CONST.GROUP.ICONS) as GroupIconKey[];
}

/** The picture a new group starts with: any but a drink. */
function getRandomGroupIcon(random: () => number = Math.random): GroupIconKey {
  const keys = getGroupIconKeys().filter(key => !DRINK_ICONS.includes(key));
  return keys[Math.floor(random() * keys.length)];
}

/** A group's name as it's sent: one line, without spaces around it. */
function normalizeGroupName(name: string): string {
  return name.replace(/\s+/g, ' ').trim();
}

/** What's wrong with a group's name, if anything. The server checks it again. */
function getGroupNameProblem(name: string): GroupNameProblem | undefined {
  const normalized = normalizeGroupName(name);
  if (normalized === '') {
    return 'empty';
  }
  if ([...normalized].length > CONST.GROUP.NAME_MAX_LENGTH) {
    return 'too_long';
  }
  return ProfanityFilter.containsProfanity(normalized)
    ? 'profanity'
    : undefined;
}

/** Names in the order of the app's language. */
function getNameComparator(locale: Locale | undefined) {
  const intlLocale = LocaleUtils.getIntlLocale(locale ?? CONST.LOCALES.DEFAULT);
  return (a: string | undefined, b: string | undefined): number =>
    (a ?? '').localeCompare(b ?? '', intlLocale);
}

/** Plain string order, the last word when everything else is the same. */
function compareIDs(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  return a < b ? -1 : 1;
}

/**
 * The user's groups for the strip: those with a session on first, since that's
 * what the strip is looked at for, then by name.
 */
function getSortedGroups(
  list: GroupList | null | undefined,
  locale?: Locale,
): GroupListEntry[] {
  const compareNames = getNameComparator(locale);
  return Object.entries(list?.groups ?? {})
    .filter(([, group]) => !!group?.name)
    .map(([groupID, group]) => ({...group, groupID}))
    .sort(
      (a, b) =>
        Number(!!b.has_session) - Number(!!a.has_session) ||
        compareNames(a.name, b.name) ||
        compareIDs(a.groupID, b.groupID),
    );
}

/** The invites waiting for an answer, the newest first. */
function getSortedGroupInvites(
  list: GroupList | null | undefined,
): GroupInviteEntry[] {
  return Object.entries(list?.invites ?? {})
    .filter(([, invite]) => !!invite?.name)
    .map(([groupID, invite]) => ({...invite, groupID}))
    .sort(
      (a, b) =>
        (b.invited_at ?? 0) - (a.invited_at ?? 0) ||
        compareIDs(a.groupID, b.groupID),
    );
}

/** What the user is in the group. `undefined` when they aren't in it. */
function getGroupRole(
  group: Group | null | undefined,
  userID: UserID | undefined,
): GroupRole | undefined {
  return userID ? group?.members?.[userID]?.role : undefined;
}

function isOwnerOrAdmin(role: GroupRole | undefined): boolean {
  return role === ROLE.OWNER || role === ROLE.ADMIN;
}

/** What the user may do in the group (docs/groups.md, 5.2). */
function getGroupPermissions(
  group: Group | null | undefined,
  userID: UserID | undefined,
): GroupPermissions {
  const role = getGroupRole(group, userID);
  const isManager = isOwnerOrAdmin(role);
  const isOwner = role === ROLE.OWNER;
  return {
    canInvite: isManager || (!!role && group?.members_can_invite !== false),
    canEdit: isManager,
    canSetWhoInvites: isManager,
    canResetLink: isManager,
    canHandOver: isOwner,
    canDelete: isOwner,
  };
}

/**
 * What the user may do with one member. An admin can't remove another admin, so
 * two of them can't fight over a group, and nobody does any of it to themselves.
 */
function getGroupMemberPermissions(
  group: Group | null | undefined,
  userID: UserID | undefined,
  targetID: UserID,
): GroupMemberPermissions {
  const role = getGroupRole(group, userID);
  const targetRole = getGroupRole(group, targetID);
  if (!role || !targetRole || userID === targetID) {
    return {canRemove: false, canMakeAdmin: false, canUnmakeAdmin: false};
  }
  const isOwner = role === ROLE.OWNER;
  return {
    canRemove: isOwner || (role === ROLE.ADMIN && targetRole === ROLE.MEMBER),
    canMakeAdmin: isOwner && targetRole === ROLE.MEMBER,
    canUnmakeAdmin: isOwner && targetRole === ROLE.ADMIN,
  };
}

/**
 * Whether the user may take back the invite of `invitedID`: their own always,
 * anybody's as an admin or the owner.
 */
function canWithdrawGroupInvite(
  group: Group | null | undefined,
  userID: UserID | undefined,
  invitedID: UserID,
): boolean {
  const role = getGroupRole(group, userID);
  const invite = group?.invites?.[invitedID];
  if (!role || !invite) {
    return false;
  }
  return isOwnerOrAdmin(role) || invite.invited_by === userID;
}

/**
 * The members in the order the list shows them: the user, the owner, the
 * admins, then the rest by when they joined (docs/groups.md, 4.6).
 */
function getSortedGroupMembers(
  group: Group | null | undefined,
  userID: UserID | undefined,
): GroupMemberEntry[] {
  return Object.entries(group?.members ?? {})
    .filter(([, member]) => !!member)
    .map(([memberID, member]) => ({
      userID: memberID,
      member,
      profile: group?.member_profiles?.[memberID],
      isMe: memberID === userID,
    }))
    .sort(
      (a, b) =>
        Number(b.isMe) - Number(a.isMe) ||
        ROLE_ORDER[a.member.role] - ROLE_ORDER[b.member.role] ||
        a.member.joined_at - b.member.joined_at ||
        compareIDs(a.userID, b.userID),
    );
}

/** The unanswered invites the user may see, the oldest first. */
function getInvitedToGroup(
  group: Group | null | undefined,
  userID: UserID | undefined,
): GroupInvitedEntry[] {
  return Object.entries(group?.invites ?? {})
    .filter(([, invite]) => !!invite)
    .sort(
      ([aID, a], [bID, b]) =>
        a.invited_at - b.invited_at || compareIDs(aID, bID),
    )
    .map(([invitedID, invite]) => ({
      userID: invitedID,
      invitedBy: invite.invited_by,
      profile: group?.member_profiles?.[invitedID],
      canWithdraw: canWithdrawGroupInvite(group, userID, invitedID),
    }));
}

/**
 * Who the group can be handed to: everybody else, whoever has been in it the
 * longest first, which is the one to preselect (docs/groups.md, G7).
 */
function getHandOverCandidates(
  group: Group | null | undefined,
  userID: UserID | undefined,
): GroupMemberEntry[] {
  return getSortedGroupMembers(group, userID)
    .filter(entry => !entry.isMe)
    .sort(
      (a, b) =>
        a.member.joined_at - b.member.joined_at ||
        compareIDs(a.userID, b.userID),
    );
}

/**
 * The members who are the user's friends right now. Goes by the user's own
 * friend list, so somebody unfriended or blocked since the last read is out at
 * once. In a fixed order, so it can be compared from one render to the next.
 */
function getFriendsInGroup(
  group: Group | null | undefined,
  userID: UserID | undefined,
  friends: UserList | undefined,
  blocked?: UserList,
): UserID[] {
  return Object.keys(group?.members ?? {})
    .filter(
      memberID =>
        memberID !== userID &&
        !!friends?.[memberID] &&
        !isBlocked(blocked, memberID),
    )
    .sort(compareIDs);
}

/** How many members, the user aside, aren't their friends. */
function countNonFriendsInGroup(
  group: Group | null | undefined,
  userID: UserID | undefined,
  friends: UserList | undefined,
): number {
  return Object.keys(group?.members ?? {}).filter(
    memberID => memberID !== userID && !friends?.[memberID],
  ).length;
}

/** Where somebody stands before they're invited to the group. */
function getGroupInviteState(
  group: Group | null | undefined,
  userID: UserID,
): FriendInviteState {
  if (group?.members?.[userID]) {
    return 'member';
  }
  return group?.invites?.[userID] ? 'invited' : 'selectable';
}

/**
 * What a friend's row in the group's picker shows. Only `selectable` ones can
 * be ticked. The same states as when inviting to a session.
 */
function getGroupInviteRowStatus(
  group: Group | null | undefined,
  userID: UserID,
  outcome?: SessionInviteOutcome,
): FriendInviteRowStatus {
  return getFriendInviteRowStatus(getGroupInviteState(group, userID), outcome);
}

/**
 * How many more people can be invited: members and unanswered invites count
 * together. A member sees only the invites they sent, so for them it can be
 * fewer, and the server has the last word.
 */
function getRemainingGroupSlots(group: Group | null | undefined): number {
  const taken =
    Object.keys(group?.members ?? {}).length +
    Object.keys(group?.invites ?? {}).length;
  return Math.max(
    0,
    Math.min(CONST.GROUP.MAX_MEMBERS - taken, CONST.GROUP.MAX_MEMBERS - 1),
  );
}

/**
 * Tick everybody from a group at once in a session's invite picker. The ones
 * who can't be invited stay out, and so does whoever no longer fits.
 */
function addGroupToSelection(
  selected: UserID[],
  friendIDs: UserID[],
  canSelect: (userID: UserID) => boolean,
  limit: number,
): UserID[] {
  const added = friendIDs.filter(
    friendID => !selected.includes(friendID) && canSelect(friendID),
  );
  return [...selected, ...added.slice(0, Math.max(0, limit - selected.length))];
}

/**
 * Which month to open on. On the 1st this month has no days that are over yet,
 * so it's the last one.
 */
function getGroupMonthToShow(
  months: GroupMonths | null | undefined,
): keyof GroupMonths {
  return months && months.current.days === 0 ? 'previous' : 'current';
}

/**
 * The rows of the comparison: the user first and everybody else by name, never
 * by the counts (docs/groups.md, 6.2). The server already chose who's in it;
 * somebody who left or was unfriended since is taken out here.
 */
function getGroupMonthRows({
  group,
  month,
  userID,
  friends,
  locale,
}: {
  group: Group | null | undefined;
  month: GroupMonth | null | undefined;
  userID: UserID | undefined;
  friends: UserList | undefined;
  locale?: Locale;
}): GroupMonthRow[] {
  if (!month) {
    return [];
  }
  const compareNames = getNameComparator(locale);
  return Object.entries(month.people ?? {})
    .filter(
      ([personID, person]) =>
        !!person &&
        !!group?.members?.[personID] &&
        (personID === userID || !!friends?.[personID]),
    )
    .map(([personID, person]) => {
      const isMe = personID === userID;
      return {
        userID: personID,
        profile: group?.member_profiles?.[personID],
        isMe,
        freeDays: person.nothing_logged ? undefined : person.free_days,
        days: month.days,
        usual: person.usual,
        hasNothingLogged: !!person.nothing_logged,
        freeDaysBefore: isMe ? month.own_before?.free_days : undefined,
      };
    })
    .sort(
      (a, b) =>
        Number(b.isMe) - Number(a.isMe) ||
        compareNames(a.profile?.display_name, b.profile?.display_name) ||
        compareIDs(a.userID, b.userID),
    );
}

/**
 * What the group drinks: how many people have each kind as their usual, the
 * most common first. Counts people, never drinks.
 */
function getGroupDrinks(rows: GroupMonthRow[]): GroupDrinkCount[] {
  return USUAL_ORDER.map(usual => ({
    usual,
    count: rows.filter(row => row.usual === usual).length,
  }))
    .filter(({count}) => count > 0)
    .sort((a, b) => b.count - a.count);
}

/** The sessions that are on in the group, the one that started last first. */
function getGroupSessions(
  group: Group | null | undefined,
): GroupSessionEntry[] {
  return Object.entries(group?.sessions ?? {})
    .filter(([, session]) => !!session?.host_id)
    .map(([sessionId, session]) => ({...session, sessionId}))
    .sort(
      (a, b) =>
        b.start_time - a.start_time || compareIDs(a.sessionId, b.sessionId),
    );
}

/**
 * What the big button on the group's page does for somebody with this live
 * session, or with none (docs/groups.md, 4.8).
 *
 * @param shared - the whole shared session, when the live one is shared. Only
 *   it says who the host is, so without it the session counts as somebody
 *   else's: opening it is always fine, bringing the group in might be refused.
 */
function getGroupStartKind({
  group,
  liveSessionId,
  liveSession,
  shared,
  userID,
}: {
  group: Group | null | undefined;
  liveSessionId: DrinkingSessionId | undefined;
  liveSession: DrinkingSession | null | undefined;
  shared: Pick<SharedSession, 'admin_uid'> | null | undefined;
  userID: UserID | undefined;
}): GroupStartKind {
  if (!liveSessionId || !liveSession?.ongoing) {
    return 'start';
  }
  if (group?.sessions?.[liveSessionId]) {
    return 'open';
  }
  if (isSharedSession(liveSession) && shared?.admin_uid !== userID) {
    return 'open';
  }
  return 'bring';
}

/**
 * People as a line of text needs them: the first names, and how many more there
 * are ("Kuba, Terka and 2 more"). Somebody without a name is among the rest.
 *
 * @param getName - the name to show for a user, if there is one
 * @param otherCount - people the reader may only know the number of
 */
function summarizePeople(
  userIDs: UserID[],
  getName: (userID: UserID) => string | undefined,
  otherCount = 0,
): PeopleSummary {
  const names = userIDs
    .map(userID => getName(userID)?.trim() ?? '')
    .filter(name => name !== '')
    .slice(0, MAX_NAMES_IN_TEXT);
  return {names, otherCount: userIDs.length - names.length + otherCount};
}

/** The user's friends in a group they aren't in yet, from its preview. */
function getPreviewFriendIDs(preview: GroupPreview | undefined): UserID[] {
  const friendIDs = preview?.friend_ids ?? [];
  return Array.isArray(friendIDs) ? friendIDs : Object.keys(friendIDs);
}

export {
  addGroupToSelection,
  canWithdrawGroupInvite,
  compareIDs,
  countNonFriendsInGroup,
  getFriendsInGroup,
  getGroupDrinks,
  getGroupEmoji,
  getGroupIconKeys,
  getGroupInitial,
  getGroupInviteRowStatus,
  getGroupInviteState,
  getGroupLink,
  getGroupMemberPermissions,
  getGroupMonthRows,
  getGroupMonthToShow,
  getGroupNameProblem,
  getGroupPermissions,
  getGroupRole,
  getGroupSessions,
  getGroupStartKind,
  getHandOverCandidates,
  getInvitedToGroup,
  getNameComparator,
  getPreviewFriendIDs,
  getRandomGroupIcon,
  getRemainingGroupSlots,
  getSortedGroupInvites,
  getSortedGroupMembers,
  getSortedGroups,
  isGroupID,
  isGroupLoaded,
  isGroupSessionsEnabled,
  isGroupsEnabled,
  isGroupStatisticsEnabled,
  normalizeGroupCode,
  normalizeGroupName,
  summarizePeople,
};
export type {
  GroupDrinkCount,
  GroupInvitedEntry,
  GroupInviteEntry,
  GroupListEntry,
  GroupMemberEntry,
  GroupMemberPermissions,
  GroupMonthRow,
  GroupNameProblem,
  GroupPermissions,
  GroupSessionEntry,
  GroupStartKind,
  PeopleSummary,
};
