import type {ValueOf} from 'type-fest';
import type CONST from '@src/CONST';

/** Which screen a pending link reopens. */
type PendingInviteKind = ValueOf<typeof CONST.FRIEND_INVITE.PENDING_KIND>;

/**
 * A link opened while signed out, kept so its screen can reopen after sign-in
 * and onboarding: a friend invite ("Add friend"), a shared session's join
 * link (the Join screen) or a group's. Cleared once it is resumed, when it expires, and on
 * sign-out. The key keeps its name from when only friend invites used it.
 */
type PendingFriendInvite = {
  /** The code from the link */
  code: string;

  /** When the link was opened (ms since epoch), used to expire stale codes */
  createdAt: number;

  /**
   * Which kind of link it was. Absent means a friend invite, which is all a
   * stash from an older build can be.
   */
  kind?: PendingInviteKind;
};

export default PendingFriendInvite;
export type {PendingInviteKind};
