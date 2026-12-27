import type {OnyxEntry} from 'react-native-onyx';
import {getDefaultSessionName} from '@libs/SessionName';
import type {SharedSessionErrorKind} from '@userActions/SharedSession';
import CONST from '@src/CONST';
import type {TranslationPaths} from '@src/languages/types';
import type {
  DrinkingSession,
  DrinkingSessionId,
  JoinedInvite,
  JoinedSessionMember,
  SessionInvite,
  SessionInviteOutcome,
  SessionMember,
  UserDataList,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type Locale from '@src/types/onyx/Locale';
import type {DayStartHour} from '@src/types/onyx/Preferences';
import type {SelectedTimezone} from '@src/types/onyx/UserData';

/**
 * Friend invites to a shared session (Sessions v2 W6a, RFC §7.2 "Not there
 * yet"): the pending invites the Home card lists, and the state of each friend
 * in the picker that sends them. Pure helpers, so the card and the picker stay
 * thin and the rules are tested on their own.
 */

/** A pending invite with the session id it is keyed by. */
type PendingSessionInvite = SessionInvite & {
  /** The session the invite is for: the key it is stored under. */
  sessionId: DrinkingSessionId;
};

/** What people are invited to: a shared session, or a link of joined ones. */
type InviteTarget = OnyxEntry<{
  members?: Record<UserID, SessionMember | JoinedSessionMember>;
}>;

/** Who sent an invite, as far as the card can show them. */
type SessionInviter = {
  /** The inviter's uid, absent when it is unusable (a deleted account). */
  userID?: UserID;

  /** Their display name, absent when unknown: show a generic inviter. */
  displayName?: string;

  /** Their avatar url, absent when there is none or they are unknown. */
  photoUrl?: string;
};

/**
 * Where a friend stands in the picker:
 * - `member`: in the session already, nothing to send.
 * - `invited`: has a pending invite, nothing to send.
 * - `selectable`: may be picked.
 */
type FriendInviteState = 'member' | 'invited' | 'selectable';

/**
 * What a friend's row shows: `selectable` (a circle to pick them), or where
 * they stand: in the session, invited by this screen just now, invited before,
 * named in a send while already invited, or refused (`unable`, one word for
 * every reason, so it never hints at a block).
 */
type FriendInviteRowStatus =
  | 'selectable'
  | 'member'
  | 'invited_now'
  | 'invited'
  | 'already_invited'
  | 'unable';

/**
 * The uid the server writes in place of an account that no longer exists
 * (kiroku-api `DELETED_REPORTER_UID` and the account deletion of W6a).
 */
const DELETED_ACCOUNT_UID = 'deleted_account';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * The pending invites of `userDataList[uid].session_invites`, newest first.
 * Entries the server removed (`null`) or that carry no inviter are dropped, so
 * a half-written record never renders as a blank row. Invites with no time
 * sort last, then by session id, so the order never flickers.
 */
function getPendingSessionInvites(
  invites: Record<DrinkingSessionId, SessionInvite | null> | null | undefined,
): PendingSessionInvite[] {
  if (!isPlainObject(invites)) {
    return [];
  }
  return Object.entries(invites)
    .filter(
      (entry): entry is [DrinkingSessionId, SessionInvite] =>
        isPlainObject(entry[1]) &&
        typeof entry[1].invited_by === 'string' &&
        !!entry[1].invited_by,
    )
    .map(([sessionId, invite]) => ({...invite, sessionId}))
    .sort((a, b) => {
      const aTime =
        typeof a.invited_at === 'number'
          ? a.invited_at
          : Number.NEGATIVE_INFINITY;
      const bTime =
        typeof b.invited_at === 'number'
          ? b.invited_at
          : Number.NEGATIVE_INFINITY;
      if (aTime !== bTime) {
        return bTime - aTime;
      }
      return a.sessionId < b.sessionId ? -1 : 1;
    });
}

/**
 * Who sent `invite`, from the profiles the app holds. A deleted account, or an
 * inviter whose profile is not there (yet, or any more), has no name: the card
 * shows a generic person then.
 */
function getSessionInviter(
  invite: Pick<SessionInvite, 'invited_by'>,
  userDataList: OnyxEntry<UserDataList>,
): SessionInviter {
  const userID = invite.invited_by;
  if (!userID || userID === DELETED_ACCOUNT_UID) {
    return {};
  }
  const profile = userDataList?.[userID]?.profile;
  const displayName = profile?.display_name?.trim();
  const photoUrl = profile?.photo_url;
  // An empty name or url is as good as none.
  return {
    userID,
    ...(displayName ? {displayName} : {}),
    ...(photoUrl ? {photoUrl} : {}),
  };
}

/**
 * The inviters the card needs a profile for and does not have: real accounts
 * only, each once.
 */
function getMissingInviterIDs(
  invites: Array<Pick<SessionInvite, 'invited_by'>>,
  userDataList: OnyxEntry<UserDataList>,
): UserID[] {
  const missing = new Set<UserID>();
  for (const invite of invites) {
    const userID = invite.invited_by;
    if (
      userID &&
      userID !== DELETED_ACCOUNT_UID &&
      !userDataList?.[userID]?.profile
    ) {
      missing.add(userID);
    }
  }
  return [...missing];
}

/**
 * The name an invite shows for its session: the one the host typed, or the
 * generated default. The invite does not carry the session's start, so the
 * default is read off the time of the invite, in the viewer's timezone. The
 * session is live when the invite is sent, so that is the same evening in
 * practice (RFC §15 lists it).
 */
function getSessionInviteName(
  invite: Pick<SessionInvite, 'name' | 'invited_at'>,
  timezone?: SelectedTimezone,
  locale?: Locale,
): string {
  const typed = invite.name?.trim();
  if (typed) {
    return typed;
  }
  return getDefaultSessionName(
    {
      start_time:
        typeof invite.invited_at === 'number' ? invite.invited_at : Date.now(),
      ongoing: true,
      timezone,
    },
    // The invite doesn't say when the host's day starts.
    CONST.DAY_BOUNDARY.MIDNIGHT,
    locale,
  );
}

type JoinedInviteTimes = Pick<
  JoinedInvite,
  'start_time' | 'end_time' | 'timezone' | 'ongoing'
>;

/**
 * The inviter's session, as far as an invite to join it tells: enough for its
 * name and its day. The invite doesn't say whether it was logged live. It's taken
 * to have been when it took some time, because one entered afterwards starts and
 * ends at one stamp until somebody gives it hours.
 */
function getInvitedSession(
  invite: JoinedInviteTimes,
): JoinedInviteTimes & Pick<DrinkingSession, 'type'> {
  const {
    start_time: startTime,
    end_time: endTime = startTime,
    timezone,
    ongoing,
  } = invite;
  return {
    start_time: startTime,
    end_time: endTime,
    timezone,
    ongoing,
    type:
      ongoing || endTime > startTime
        ? CONST.SESSION.TYPES.LIVE
        : CONST.SESSION.TYPES.EDIT,
  };
}

/**
 * The same for an invite to join sessions. That one carries when the inviter's
 * session started, and where, so the default name is the one they see.
 *
 * @param dayStartHour The hour the inviter's day starts at. Midnight where it
 * isn't known.
 */
function getJoinedInviteName(
  invite: JoinedInviteTimes & Pick<JoinedInvite, 'name'>,
  dayStartHour: DayStartHour,
  locale?: Locale,
): string {
  const typed = invite.name?.trim();
  if (typed) {
    return typed;
  }
  return getDefaultSessionName(getInvitedSession(invite), dayStartHour, locale);
}

/**
 * Where `userID` stands in the session, as the picker shows them before
 * anything is sent: in it, invited, or free to pick. Someone who left or was
 * removed is pickable; the server answers them `unable` like any other refusal.
 */
function getFriendInviteState(
  userID: UserID,
  shared: InviteTarget,
): FriendInviteState {
  const status = shared?.members?.[userID]?.status;
  if (status === CONST.SESSION.MEMBER_STATUS.ACTIVE) {
    return 'member';
  }
  if (status === CONST.SESSION.MEMBER_STATUS.INVITED) {
    return 'invited';
  }
  return 'selectable';
}

/**
 * How many more people the session can take an invite for. The server counts
 * active members and pending invites against the cap, so that every pending
 * invite could still be accepted; a session that is still solo has its owner
 * in it. Never more than one call may name.
 */
function getRemainingInviteSlots(shared: InviteTarget): number {
  const members = shared?.members;
  const reserved = members
    ? Object.values(members).filter(
        member =>
          member?.status === CONST.SESSION.MEMBER_STATUS.ACTIVE ||
          member?.status === CONST.SESSION.MEMBER_STATUS.INVITED,
      ).length
    : 1;
  return Math.max(0, CONST.SHARED_SESSION.MAX_MEMBERS - reserved);
}

/**
 * What a friend's row in the picker shows, from where they stand in the session
 * and what the last send answered for them. Being in the session wins, then an
 * invite sent from this screen, then one that was already pending, then a
 * refusal; a refused friend can't be picked again on this visit, since asking
 * again a moment later gets the same answer.
 */
function getFriendInviteRowStatus(
  state: FriendInviteState,
  outcome: SessionInviteOutcome | undefined,
): FriendInviteRowStatus {
  const OUTCOME = CONST.SHARED_SESSION.INVITE_OUTCOME;
  if (state === 'member' || outcome === OUTCOME.ALREADY_MEMBER) {
    return 'member';
  }
  if (outcome === OUTCOME.INVITED) {
    return 'invited_now';
  }
  if (outcome === OUTCOME.ALREADY_INVITED) {
    return 'already_invited';
  }
  if (state === 'invited') {
    return 'invited';
  }
  if (outcome === OUTCOME.UNABLE) {
    return 'unable';
  }
  return 'selectable';
}

/**
 * The picker's message for each way a send can fail. A 409 is a session that
 * is full or over, and so is a 404 (the session is gone). A 428 can't happen
 * on an invite, so it reads as any other failure. An invite that would share a
 * solo session while the user is in another shared one says so.
 */
const INVITE_ERROR_KEYS: Record<
  SharedSessionErrorKind | 'still_saving',
  TranslationPaths
> = {
  conflict: 'sharedSessionInvites.picker.error.conflict',
  leave_current_required: 'sharedSessionOps.leaveCurrentRequired',
  leave_joined_required: 'joinedSession.error.leaveToShare',
  not_found: 'sharedSessionInvites.picker.error.conflict',
  unable: 'sharedSessionInvites.picker.error.unable',
  permission: 'sharedSessionInvites.picker.error.unable',
  unprocessable: 'sharedSessionInvites.picker.error.conflict',
  rate_limited: 'sharedSessionInvites.picker.error.rateLimited',
  offline: 'sharedSessionInvites.picker.error.offline',
  still_saving: 'sharedSessionJoin.error.stillSaving',
  needs_friendship: 'sharedSessionInvites.picker.error.generic',
  unknown: 'sharedSessionInvites.picker.error.generic',
};

/** The picker's message for a send that failed in the given way. */
function getSharedSessionInviteErrorKey(
  kind: keyof typeof INVITE_ERROR_KEYS,
): TranslationPaths {
  return INVITE_ERROR_KEYS[kind];
}

/**
 * Toggle `userID` in the picker's selection, keeping it within `limit`. Picking
 * one more than the session has room for leaves the selection as it is.
 */
function toggleInviteSelection(
  selected: UserID[],
  userID: UserID,
  limit: number,
): UserID[] {
  if (selected.includes(userID)) {
    return selected.filter(id => id !== userID);
  }
  if (selected.length >= limit) {
    return selected;
  }
  return [...selected, userID];
}

/**
 * What a send did, for the picker's summary: how many were invited now, and
 * how many could not be. "Already invited" and "already a member" are neither:
 * nothing needed sending for them.
 */
function summarizeInviteOutcomes(
  outcomes: Record<UserID, SessionInviteOutcome>,
): {invited: number; unable: number} {
  let invited = 0;
  let unable = 0;
  for (const outcome of Object.values(outcomes)) {
    if (outcome === CONST.SHARED_SESSION.INVITE_OUTCOME.INVITED) {
      invited += 1;
    } else if (outcome === CONST.SHARED_SESSION.INVITE_OUTCOME.UNABLE) {
      unable += 1;
    }
  }
  return {invited, unable};
}

export {
  DELETED_ACCOUNT_UID,
  getFriendInviteRowStatus,
  getFriendInviteState,
  getInvitedSession,
  getJoinedInviteName,
  getMissingInviterIDs,
  getPendingSessionInvites,
  getRemainingInviteSlots,
  getSessionInviteName,
  getSessionInviter,
  getSharedSessionInviteErrorKey,
  summarizeInviteOutcomes,
  toggleInviteSelection,
};
export type {
  FriendInviteRowStatus,
  FriendInviteState,
  PendingSessionInvite,
  SessionInviter,
};
