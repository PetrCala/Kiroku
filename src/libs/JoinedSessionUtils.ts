import CONST from '@src/CONST';
import type {
  DrinkingSession,
  DrinkingSessionId,
  DrinkingSessionList,
  JoinedInvite,
  JoinedSession,
  JoinedSessionId,
  JoinedSessionMember,
  SessionEntry,
  SessionEntryId,
} from '@src/types/onyx';
import type {
  ActiveJoinedMember,
  InvitedJoinedMember,
} from '@src/types/onyx/JoinedSession';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import * as FeatureFlags from './FeatureFlags';
import {isSchemaV2Session} from './SessionEntries';

const MS_PER_HOUR = 3_600_000;

/** Someone whose session is in the link, with the uid they're keyed by. */
type JoinedPerson = {
  /** Their user ID. */
  userID: UserID;

  /** What the link says about them. */
  member: ActiveJoinedMember;
};

/** Someone who was asked to join and hasn't answered. */
type InvitedPerson = {
  /** Their user ID. */
  userID: UserID;

  /** Who asked them, and when. */
  member: InvitedJoinedMember;
};

/** Someone a round reached. */
type RoundPerson = {
  /** Their user ID. */
  userID: UserID;

  /**
   * Their name, or `undefined` when the link doesn't say (they left it, or
   * have deleted their account).
   */
  name: string | undefined;
};

/** One of the user's own sessions, with the id it's stored under. */
type SessionForInvite = {
  /** Its id. */
  sessionId: DrinkingSessionId;

  /** The session. */
  session: DrinkingSession;
};

/**
 * Whether joined sessions are on. The flag counts only together with
 * `SESSION_OPS` and `SESSIONS_V2_SCHEMA`: a round is an op, and it names
 * drinks by their id. Use it outside React; components use
 * `useJoinedSessionsEnabled`.
 */
function isJoinedSessionsEnabled(): boolean {
  return (
    FeatureFlags.isEnabled('JOINED_SESSIONS') &&
    FeatureFlags.isEnabled('SESSION_OPS') &&
    FeatureFlags.isEnabled('SESSIONS_V2_SCHEMA')
  );
}

function isActiveJoinedMember(
  member: JoinedSessionMember | null | undefined,
): member is ActiveJoinedMember {
  return member?.status === CONST.JOINED_SESSION.MEMBER_STATUS.ACTIVE;
}

/**
 * Everybody whose session is in the link, whoever has been in it the longest
 * first. People who were only asked aren't in it.
 */
function getJoinedPeople(
  joined: Pick<JoinedSession, 'members'> | null | undefined,
): JoinedPerson[] {
  return Object.entries(joined?.members ?? {})
    .flatMap(([userID, member]) =>
      isActiveJoinedMember(member) ? [{userID, member}] : [],
    )
    .sort(
      (a, b) =>
        a.member.joined_at - b.member.joined_at ||
        (a.userID < b.userID ? -1 : 1),
    );
}

/** Everybody who was asked to join and hasn't answered, in the order of asking. */
function getInvitedPeople(
  joined: Pick<JoinedSession, 'members'> | null | undefined,
): InvitedPerson[] {
  return Object.entries(joined?.members ?? {})
    .flatMap(([userID, member]) =>
      member?.status === CONST.JOINED_SESSION.MEMBER_STATUS.INVITED
        ? [{userID, member}]
        : [],
    )
    .sort(
      (a, b) =>
        a.member.invited_at - b.member.invited_at ||
        (a.userID < b.userID ? -1 : 1),
    );
}

/** Whether the user's own session is in the link. */
function isInJoinedSession(
  joined: Pick<JoinedSession, 'members'> | null | undefined,
  userID: UserID | null | undefined,
): boolean {
  return !!userID && isActiveJoinedMember(joined?.members?.[userID]);
}

/**
 * Who gets a round logged now: the user first, whatever the link says of them,
 * then everybody whose session is still going on. Never more than fit in one
 * link, which is also the most the server takes.
 */
function getJoinedRoundTargets(
  joined: Pick<JoinedSession, 'members'> | null | undefined,
  userID: UserID,
): UserID[] {
  const others = getJoinedPeople(joined)
    .filter(person => person.userID !== userID && !person.member.ended_at)
    .map(person => person.userID);
  return [userID, ...others].slice(0, CONST.SHARED_SESSION.MAX_MEMBERS);
}

/** A member's name, or `undefined` when the link doesn't have it. */
function getJoinedMemberName(
  joined: Pick<JoinedSession, 'member_profiles'> | null | undefined,
  userID: UserID,
): string | undefined {
  const name = joined?.member_profiles?.[userID]?.display_name?.trim();
  return name === '' ? undefined : name;
}

/**
 * Everybody else a round of the user's reached, from their own drink of it. A
 * person with several drinks of the round is listed once.
 *
 * Until the server has answered, these are the people it was logged for. The
 * answer takes out those it didn't reach.
 */
function getRoundReach(
  entry: Pick<SessionEntry, 'round_targets'> | null | undefined,
  joined: Pick<JoinedSession, 'member_profiles'> | null | undefined,
  userID?: UserID,
): RoundPerson[] {
  const targets = Object.values(entry?.round_targets ?? {}).filter(
    target => !!target && target !== userID,
  );
  return [...new Set(targets)].map(target => ({
    userID: target,
    name: getJoinedMemberName(joined, target),
  }));
}

/**
 * Whether the user may take a drink back from everybody it was poured for: it's
 * their own drink of a round of theirs.
 */
function isOwnPouredRound(
  entry: Pick<SessionEntry, 'round_id' | 'round_targets'> | null | undefined,
): boolean {
  return !!entry?.round_id && !!entry.round_targets;
}

/**
 * A session's drinks without what says whom they were had with, for whatever
 * shows or sends the drinks alone.
 */
function withoutRoundPeople<TEntry extends Partial<SessionEntry>>(
  entries: Record<SessionEntryId, TEntry> | undefined,
): Record<SessionEntryId, TEntry> | undefined {
  if (
    !entries ||
    !Object.values(entries).some(
      entry => !!entry?.poured_by || !!entry?.round_targets,
    )
  ) {
    return entries;
  }
  return Object.fromEntries(
    Object.entries(entries).map(([entryId, entry]) => {
      if (!entry) {
        return [entryId, entry];
      }
      const drink = {...entry};
      delete drink.poured_by;
      delete drink.round_targets;
      return [entryId, drink];
    }),
  );
}

/** From when to when a session went on. One that's running, until now. */
function getInterval(
  session: Pick<DrinkingSession, 'start_time' | 'end_time' | 'ongoing'>,
  now: number,
): [start: number, end: number] {
  const {start_time: start, end_time: end, ongoing} = session;
  return [start, Math.max(start, ongoing ? now : (end ?? start))];
}

/**
 * Which of the user's own sessions an invite may be about, the closest first:
 * those within a day of the inviter's, which is as far apart as the server
 * links them. A shared session can't be linked, and neither can one stored the
 * old way.
 */
function getSessionsForInvite(
  sessions: DrinkingSessionList | null | undefined,
  invite: Pick<JoinedInvite, 'start_time' | 'end_time' | 'ongoing'>,
  now: number,
): SessionForInvite[] {
  const maxDistance = CONST.JOINED_SESSION.MAX_HOURS_APART * MS_PER_HOUR;
  // An invite says how things were when it was sent, and can be a week old.
  const [start, end] = getInterval(
    {...invite, end_time: invite.end_time ?? invite.start_time},
    Math.min(now, invite.start_time + maxDistance),
  );
  return Object.entries(sessions ?? {})
    .filter(
      ([, session]) =>
        Number.isFinite(session?.start_time) &&
        isSchemaV2Session(session) &&
        !session.shared,
    )
    .map(([sessionId, session]) => {
      const [ownStart, ownEnd] = getInterval(session, now);
      return {
        sessionId,
        session,
        distance: Math.max(0, start - ownEnd, ownStart - end),
      };
    })
    .filter(({distance}) => distance <= maxDistance)
    .sort(
      (a, b) =>
        a.distance - b.distance ||
        Math.abs(a.session.start_time - start) -
          Math.abs(b.session.start_time - start) ||
        (a.sessionId < b.sessionId ? -1 : 1),
    )
    .map(({sessionId, session}) => ({sessionId, session}));
}

/**
 * The invites that can still be answered, newest first. One that has run out
 * stays on the device until the server clears it away, and one that isn't here
 * whole can't be shown.
 */
function getPendingJoinedInvites(
  invites: Record<JoinedSessionId, JoinedInvite | null> | null | undefined,
  now: number,
): JoinedInvite[] {
  const oldest =
    now - CONST.JOINED_SESSION.INVITE_LIFETIME_DAYS * 24 * MS_PER_HOUR;
  return Object.values(invites ?? {})
    .filter(
      (invite): invite is JoinedInvite =>
        !!invite?.joined_id &&
        !!invite.invited_by &&
        Number.isFinite(invite.start_time) &&
        invite.invited_at > oldest,
    )
    .sort(
      (a, b) =>
        b.invited_at - a.invited_at || (a.joined_id < b.joined_id ? -1 : 1),
    );
}

/**
 * Whether an invite is to join people who are out now, and not to add an evening
 * that is over. Nobody tells it when the evening ends, so after a while it's
 * taken to have. Either answer can be wrong and still lead to the right place: a
 * session that's running is offered for a past evening as well, and the server
 * refuses to add an evening while somebody is out.
 */
function isLiveInvite(
  invite: Pick<JoinedInvite, 'ongoing' | 'invited_at'>,
  now: number,
): boolean {
  return (
    invite.ongoing === true &&
    now - invite.invited_at <
      CONST.JOINED_SESSION.INVITE_LIVE_HOURS * MS_PER_HOUR
  );
}

/** Everybody in the link but the user, with their names. */
function getOtherJoinedPeople(
  joined: Pick<JoinedSession, 'members' | 'member_profiles'> | null | undefined,
  userID: UserID | null | undefined,
): RoundPerson[] {
  return getJoinedPeople(joined)
    .filter(person => person.userID !== userID)
    .map(person => ({
      userID: person.userID,
      name: getJoinedMemberName(joined, person.userID),
    }));
}

export {
  getInvitedPeople,
  getJoinedMemberName,
  getJoinedPeople,
  getJoinedRoundTargets,
  getOtherJoinedPeople,
  getPendingJoinedInvites,
  getRoundReach,
  getSessionsForInvite,
  isInJoinedSession,
  isJoinedSessionsEnabled,
  isLiveInvite,
  isOwnPouredRound,
  withoutRoundPeople,
};
export type {InvitedPerson, JoinedPerson, RoundPerson, SessionForInvite};
