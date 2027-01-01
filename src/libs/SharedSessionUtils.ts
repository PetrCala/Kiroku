import CONST from '@src/CONST';
import type {
  DrinkingSession,
  SessionMember,
  SharedSession,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import * as FeatureFlags from './FeatureFlags';

/**
 * A shared session as the app holds it: the whole document
 * (`sharedSessions_<id>`) or a member's own slice of it
 * (`cachedDrinkingSessions[uid][id]`, marked `shared: true`). Only the document
 * says who the host is and whether members may invite (`admin_uid`,
 * `members_can_invite`): the server leaves both out of a member's slice.
 */
type SharedSessionLike = DrinkingSession | SharedSession;

/** An active member, with the uid its record is keyed by. */
type ActiveMember = {
  /** The member's user ID. */
  userID: UserID;

  /** The member's record. */
  member: SessionMember;
};

/**
 * Whether shared sessions are on. The flag counts only together with
 * `SESSION_OPS`: a shared session takes ops only (whole-session writes to a
 * shared id are refused). Use it outside React; components use
 * `useSharedSessionsEnabled`.
 */
function isSharedSessionsEnabled(): boolean {
  return (
    FeatureFlags.isEnabled('SHARED_SESSIONS') &&
    FeatureFlags.isEnabled('SESSION_OPS')
  );
}

/**
 * Whether a session is a shared one: the whole document (it has `members`) or
 * a member's slice of it (`shared: true`). A solo session is neither, even one
 * that is about to be shared.
 */
function isSharedSession(
  session: SharedSessionLike | null | undefined,
): boolean {
  if (!session) {
    return false;
  }
  if ('shared' in session && session.shared === true) {
    return true;
  }
  return 'members' in session && session.members !== undefined;
}

/**
 * The members who are in the session now (not invited, left or removed), the
 * admin first, then in the order they joined. Members with no join time sort
 * after those with one, then by id, so the order never flickers.
 */
function getActiveMembers(
  shared: Pick<SharedSession, 'members'> | null | undefined,
): ActiveMember[] {
  const members = shared?.members ?? {};
  return Object.entries(members)
    .filter(
      ([, member]) => member?.status === CONST.SESSION.MEMBER_STATUS.ACTIVE,
    )
    .map(([userID, member]) => ({userID, member}))
    .sort((a, b) => {
      const aIsAdmin = a.member.role === CONST.SESSION.MEMBER_ROLE.ADMIN;
      const bIsAdmin = b.member.role === CONST.SESSION.MEMBER_ROLE.ADMIN;
      if (aIsAdmin !== bIsAdmin) {
        return aIsAdmin ? -1 : 1;
      }
      const aJoined = a.member.joined_at ?? Number.POSITIVE_INFINITY;
      const bJoined = b.member.joined_at ?? Number.POSITIVE_INFINITY;
      if (aJoined !== bJoined) {
        return aJoined < bJoined ? -1 : 1;
      }
      return a.userID < b.userID ? -1 : 1;
    });
}

/**
 * Whether `uid` is the session's admin. Ask it about the whole document, where
 * it also requires an active admin member record, like the server. A member's
 * slice doesn't carry `admin_uid`, so the answer for one is always no.
 */
function isSessionAdmin(
  session: SharedSessionLike | null | undefined,
  uid: UserID | null | undefined,
): boolean {
  if (!session || !uid || session.admin_uid !== uid) {
    return false;
  }
  if ('members' in session && session.members) {
    const member = session.members[uid];
    return (
      member?.status === CONST.SESSION.MEMBER_STATUS.ACTIVE &&
      member.role === CONST.SESSION.MEMBER_ROLE.ADMIN
    );
  }
  return true;
}

/**
 * Whether `uid` may show the join code and invite people: the admin always,
 * any other active member while "members can invite" is on. It is on unless
 * the admin turned it off, so only an explicit `false` denies. Mirrors the
 * server's `mayInvite`, which is what decides; this only hides the control.
 */
function mayInviteToSession(
  shared: SharedSession | null | undefined,
  uid: UserID | null | undefined,
): boolean {
  if (!shared || !uid) {
    return false;
  }
  if (shared.members?.[uid]?.status !== CONST.SESSION.MEMBER_STATUS.ACTIVE) {
    return false;
  }
  return isSessionAdmin(shared, uid) || shared.members_can_invite !== false;
}

/**
 * The host's name as the members see it, from the session's member profiles.
 * `undefined` when it isn't known: no document yet, no profile (a deleted
 * account), or a blank name.
 */
function getSessionHostName(
  shared:
    Pick<SharedSession, 'admin_uid' | 'member_profiles'> | null | undefined,
): string | undefined {
  const adminID = shared?.admin_uid;
  if (!adminID) {
    return undefined;
  }
  const name = shared.member_profiles?.[adminID]?.display_name?.trim();
  if (!name) {
    return undefined;
  }
  return name;
}

export {
  getActiveMembers,
  getSessionHostName,
  isSessionAdmin,
  isSharedSession,
  isSharedSessionsEnabled,
  mayInviteToSession,
};
export type {ActiveMember, SharedSessionLike};
