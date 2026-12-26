import CONST from '@src/CONST';
import type {
  JoinedSession,
  JoinedSessionMember,
  SessionEntry,
  SessionEntryId,
} from '@src/types/onyx';
import type {ActiveJoinedMember} from '@src/types/onyx/JoinedSession';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import * as FeatureFlags from './FeatureFlags';

/** Someone whose session is in the link, with the uid they're keyed by. */
type JoinedPerson = {
  /** Their user ID. */
  userID: UserID;

  /** What the link says about them. */
  member: ActiveJoinedMember;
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

/** The entry fields only the server writes, which say where a drink came from. */
const ROUND_ORIGIN_FIELDS = [
  'round_id',
  'poured_by',
  'round_targets',
] as const satisfies ReadonlyArray<keyof SessionEntry>;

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

export {
  getJoinedMemberName,
  getJoinedPeople,
  getJoinedRoundTargets,
  getRoundReach,
  isInJoinedSession,
  isJoinedSessionsEnabled,
  isOwnPouredRound,
  ROUND_ORIGIN_FIELDS,
  withoutRoundPeople,
};
export type {JoinedPerson, RoundPerson};
