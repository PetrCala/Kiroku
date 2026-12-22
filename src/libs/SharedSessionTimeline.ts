import {getSessionEntries} from '@libs/SessionEntries';
import type {SessionEntryWithId} from '@libs/SessionEntries';
import CONST from '@src/CONST';
import type {
  DrinkingSession,
  SessionMemberProfile,
  SharedSession,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

/**
 * Who had a drink in a shared session, as a row shows it: the user, another
 * member (with the profile the session carries for them), or nobody yet (an
 * unclaimed drink, RFC §7.4).
 */
type SessionDrinkOwner =
  | {kind: 'self'}
  | {
      kind: 'member';
      userID: UserID;
      profile: SessionMemberProfile | undefined;
    }
  | {kind: 'unclaimed'};

/** How many drinks one member had in a shared session, and how much. */
type MemberDrinkTally = {
  userID: UserID;
  count: number;
};

function compareEntries(a: SessionEntryWithId, b: SessionEntryWithId): number {
  if (a.ts !== b.ts) {
    return a.ts - b.ts;
  }
  if (a.id === b.id) {
    return 0;
  }
  return a.id < b.id ? -1 : 1;
}

/**
 * The shared document's live entries (no tombstones), read through the same
 * adapter as any session so a drink means the same thing everywhere.
 */
function getSharedEntries(
  shared: SharedSession | null | undefined,
): SessionEntryWithId[] {
  if (!shared?.entries) {
    return [];
  }
  // A shared session is schema 2 by definition, also when a partial update
  // has not brought the version along.
  const asSession: DrinkingSession = {
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    start_time: shared.start_time,
    end_time: shared.end_time,
    timezone: shared.timezone,
    ongoing: shared.ongoing,
    entries: shared.entries,
  };
  return getSessionEntries(asSession);
}

/**
 * Every drink of a shared session, oldest first: the user's own from their
 * copy (the live buffer or their stored slice), which shows a drink the moment
 * it is logged, and everyone else's from the shared document (RFC §4.5).
 *
 * The user's slice holds only the drinks they had (`target_uid` is them), so
 * nothing is counted twice: from the document come the drinks whose target is
 * someone else or nobody yet. Without the document, this is the user's slice.
 *
 * @param mine The user's own copy of the session
 * @param shared The whole shared session, when this device holds it
 * @param userID The signed-in user
 */
function getSharedTimelineEntries(
  mine: DrinkingSession | null | undefined,
  shared: SharedSession | null | undefined,
  userID: UserID | null | undefined,
): SessionEntryWithId[] {
  const own = getSessionEntries(mine);
  if (!shared?.entries || !userID) {
    return own;
  }
  const ownIds = new Set(own.map(entry => entry.id));
  const others = getSharedEntries(shared).filter(
    entry => entry.target_uid !== userID && !ownIds.has(entry.id),
  );
  if (others.length === 0) {
    return own;
  }
  return [...own, ...others].sort(compareEntries);
}

/**
 * Who had `entry`. A drink of the user's own is theirs to change; anyone
 * else's is only shown.
 */
function getSessionDrinkOwner(
  entry: SessionEntryWithId,
  shared: SharedSession | null | undefined,
  userID: UserID | null | undefined,
): SessionDrinkOwner {
  if (
    !entry.target_uid ||
    entry.target_uid === CONST.SHARED_SESSION.UNCLAIMED_TARGET
  ) {
    return {kind: 'unclaimed'};
  }
  if (!userID || entry.target_uid === userID) {
    return {kind: 'self'};
  }
  return {
    kind: 'member',
    userID: entry.target_uid,
    profile: shared?.member_profiles?.[entry.target_uid] ?? undefined,
  };
}

/**
 * How many drinks each member had, for the session's summary: the user's own
 * from their slice, everyone else's from the document. Members who had none
 * are listed too, with a count of 0, in the order `memberIds` gives.
 */
function getMemberDrinkTallies(
  mine: DrinkingSession | null | undefined,
  shared: SharedSession | null | undefined,
  userID: UserID | null | undefined,
  memberIds: UserID[],
): MemberDrinkTally[] {
  const counts = new Map<UserID, number>();
  getSharedTimelineEntries(mine, shared, userID).forEach(entry => {
    const owner = entry.target_uid;
    counts.set(owner, (counts.get(owner) ?? 0) + entry.count);
  });
  return memberIds.map(memberId => ({
    userID: memberId,
    count: counts.get(memberId) ?? 0,
  }));
}

export {
  getMemberDrinkTallies,
  getSessionDrinkOwner,
  getSharedEntries,
  getSharedTimelineEntries,
};
export type {MemberDrinkTally, SessionDrinkOwner};
