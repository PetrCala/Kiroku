import type {SessionEntryWithId} from '@libs/SessionEntries';
import {canDeclineSharedEntry} from '@libs/SharedSessionRights';
import CONST from '@src/CONST';
import type {SharedSession} from '@src/types/onyx';
import type {Timestamp, UserID} from '@src/types/onyx/OnyxCommon';

/**
 * One round of a shared session: the drinks a single tap logged, one for each
 * person at the table and one for each person who wasn't in the session yet
 * (RFC §5.1, `add_round`).
 */
type SessionRound = {
  /** The `round_id` its drinks share */
  id: string;

  /** Its drinks that are still in the session, in the session's order */
  entries: SessionEntryWithId[];

  /**
   * The drink that speaks for it: what it was a round of, when, at which
   * serving, and who logged it
   */
  drink: SessionEntryWithId;

  /** How many drinks it stands for now */
  count: number;
};

/** One row of a session's drinks: a drink of its own, or a whole round. */
type SessionListItem =
  | {kind: 'drink'; id: string; entry: SessionEntryWithId}
  | {kind: 'round'; id: string; round: SessionRound};

/** A round with fewer drinks than this left reads as a drink like any other. */
const MIN_ROUND_ENTRIES = 2;

/**
 * The drink that speaks for the whole round: the first one nobody has changed
 * since. Someone moving their own drink half an hour back, or making it a
 * smaller one, must not move or rename everybody's round.
 */
function getRoundDrink(
  entries: readonly SessionEntryWithId[],
): SessionEntryWithId {
  return entries.find(entry => entry.edited_at === undefined) ?? entries[0];
}

function toRound(id: string, entries: SessionEntryWithId[]): SessionRound {
  return {
    id,
    entries,
    drink: getRoundDrink(entries),
    count: entries.reduce((sum, entry) => sum + entry.count, 0),
  };
}

/** When a row's drink or round was. */
function getItemTime(item: SessionListItem): Timestamp {
  return item.kind === 'round' ? item.round.drink.ts : item.entry.ts;
}

/**
 * A session's drinks as the rows that show them: a round is one row, however
 * many people it was for, and every other drink is a row of its own. The rows
 * are in the order they happened, as `entries` are.
 *
 * @param entries The session's drinks, oldest first
 */
function getSessionListItems(
  entries: readonly SessionEntryWithId[],
): SessionListItem[] {
  const byRound = new Map<string, SessionEntryWithId[]>();
  for (const entry of entries) {
    if (entry.round_id) {
      const inRound = byRound.get(entry.round_id);
      if (inRound) {
        inRound.push(entry);
      } else {
        byRound.set(entry.round_id, [entry]);
      }
    }
  }

  const items: SessionListItem[] = [];
  const listedRounds = new Set<string>();
  for (const entry of entries) {
    const roundID = entry.round_id;
    const inRound = roundID ? byRound.get(roundID) : undefined;
    if (!roundID || !inRound || inRound.length < MIN_ROUND_ENTRIES) {
      items.push({kind: 'drink', id: entry.id, entry});
    } else if (!listedRounds.has(roundID)) {
      listedRounds.add(roundID);
      items.push({
        kind: 'round',
        id: roundID,
        round: toRound(roundID, inRound),
      });
    }
  }
  // A round sits at its own time, which is not always its first drink's. The
  // sort is stable, so rows of the same time keep the order they came in.
  return items.sort((a, b) => getItemTime(a) - getItemTime(b));
}

/**
 * The user's own drinks in a round. One as a rule, none when it isn't theirs
 * (any more), and more once they claim one that was for nobody yet.
 */
function getOwnRoundEntries(
  round: SessionRound,
  userID: UserID | undefined,
): SessionEntryWithId[] {
  return userID
    ? round.entries.filter(entry => entry.target_uid === userID)
    : [];
}

/** How many of a round's drinks belong to nobody yet. */
function getUnclaimedCount(round: SessionRound): number {
  return round.entries.reduce(
    (sum, entry) =>
      entry.target_uid === CONST.SHARED_SESSION.UNCLAIMED_TARGET
        ? sum + entry.count
        : sum,
    0,
  );
}

/** Who had a round's drinks, the user first, then in the round's order. */
function getRoundTargetIDs(round: SessionRound, userID?: UserID): UserID[] {
  const targets = round.entries
    .map(entry => entry.target_uid)
    .filter(target => target !== CONST.SHARED_SESSION.UNCLAIMED_TARGET);
  const unique = [...new Set(targets)];
  return userID && unique.includes(userID)
    ? [userID, ...unique.filter(target => target !== userID)]
    : unique;
}

/**
 * A member's name as the others see it, or `undefined` when it isn't known (a
 * deleted account, or a document that hasn't brought the profiles along).
 */
function getMemberName(
  shared: SharedSession | null | undefined,
  memberID: UserID,
): string | undefined {
  const name = shared?.member_profiles?.[memberID]?.display_name?.trim();
  return name === '' ? undefined : name;
}

/**
 * Whether a drink is one someone else logged for the user, which they may say
 * isn't theirs. Their own they simply remove.
 */
function isLoggedByOther(
  entry: SessionEntryWithId,
  shared: SharedSession | null | undefined,
  userID: UserID | undefined,
): boolean {
  return (
    canDeclineSharedEntry(shared, entry, userID) && entry.author_uid !== userID
  );
}

/**
 * Whether the user may give a drink to the table for someone who isn't here
 * yet: one they logged themselves, that is theirs.
 */
function isOwnDrinkToGive(
  entry: SessionEntryWithId,
  shared: SharedSession | null | undefined,
  userID: UserID | undefined,
): boolean {
  return (
    canDeclineSharedEntry(shared, entry, userID) && entry.author_uid === userID
  );
}

/**
 * How many people "not here yet" still stands for. Someone who has joined
 * since the number was set is at the table now and gets their drink as a
 * member, so they no longer count as missing.
 *
 * @param absentCount The number as it was set
 * @param activeCountThen How many people were in the session at the time
 * @param activeCountNow How many are in it now
 */
function getStillAbsentCount(
  absentCount: number,
  activeCountThen: number,
  activeCountNow: number,
): number {
  const joined = Math.max(0, activeCountNow - activeCountThen);
  return Math.max(0, absentCount - joined);
}

export {
  getItemTime,
  getMemberName,
  getOwnRoundEntries,
  getRoundTargetIDs,
  getSessionListItems,
  getStillAbsentCount,
  getUnclaimedCount,
  isLoggedByOther,
  isOwnDrinkToGive,
};
export type {SessionListItem, SessionRound};
