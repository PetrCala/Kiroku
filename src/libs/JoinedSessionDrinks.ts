import isEqual from 'lodash/isEqual';
import type {
  DrinkingSession,
  SessionEntry,
  SessionEntryId,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type SessionEntries from '@src/types/onyx/SessionEntries';
import {isSchemaV2Session} from './SessionEntries';
import {getEntryPatch, isOlderVersion} from './SessionEntryVersions';

/**
 * Drinks that other people put into the user's own session, by logging a round
 * in a joined session. They arrive in the stored copy
 * (`cachedDrinkingSessions`). An open session is edited in a buffer of its own,
 * which knows nothing of them until it's told.
 *
 * Nothing is ever taken out of the buffer because the stored copy lacks it: a
 * drink that is gone is a tombstone in both (RFC §4.3), and one that is
 * missing hasn't got there yet.
 */

/**
 * Whether somebody else may change the drinks of this session: it's linked to
 * others, or was when a round came. Someone who has left the link can still
 * have a round taken back.
 */
function takesDrinksFromOthers(
  session: DrinkingSession | null | undefined,
): boolean {
  return (
    !!session?.joined_id ||
    Object.values(session?.entries ?? {}).some(
      entry => !!entry?.poured_by || !!entry?.round_targets,
    )
  );
}

/** The drink itself, without where its round came from and whom it reached. */
function withoutRoundOrigin(entry: SessionEntry): SessionEntry {
  const drink = {...entry};
  delete drink.round_id;
  delete drink.poured_by;
  delete drink.round_targets;
  return drink;
}

/**
 * Whether the stored version of a drink is behind the open one. What it says of
 * its round is only ever the server's to say, and doesn't move the drink's own
 * stamps, so it counts for nothing here.
 */
function isBehind(stored: SessionEntry, open: SessionEntry): boolean {
  return isOlderVersion(withoutRoundOrigin(stored), withoutRoundOrigin(open));
}

/**
 * The drinks of `stored` that `open` lacks or has an older version of,
 * tombstones included. Empty for a session nobody else puts drinks into.
 */
function getArrivedEntries(
  stored: DrinkingSession | null | undefined,
  open: DrinkingSession,
): SessionEntries {
  if (
    !stored ||
    !isSchemaV2Session(open) ||
    (!takesDrinksFromOthers(stored) && !takesDrinksFromOthers(open))
  ) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(stored.entries ?? {}).filter(([entryId, entry]) => {
      const mine = open.entries?.[entryId];
      return (
        !!entry && (!mine || (!isEqual(mine, entry) && !isBehind(entry, mine)))
      );
    }),
  );
}

/** What to merge into the open session for the drinks that arrived. */
function getArrivedEntriesPatch(
  arrived: SessionEntries,
  open: DrinkingSession,
): Record<string, Record<string, unknown>> {
  return Object.fromEntries(
    Object.entries(arrived).map(([entryId, entry]) => [
      entryId,
      getEntryPatch(entry, open.entries?.[entryId]),
    ]),
  );
}

/** `open` with the drinks of `stored` it doesn't have yet. */
function withArrivedEntries(
  open: DrinkingSession,
  stored: DrinkingSession | null | undefined,
): DrinkingSession {
  const arrived = getArrivedEntries(stored, open);
  return Object.keys(arrived).length > 0
    ? {...open, entries: {...open.entries, ...arrived}}
    : open;
}

/** A drink somebody else logged for the user. */
type PouredDrink = {
  /** Its id in the user's session. */
  entryId: SessionEntryId;

  /** The drink itself. */
  entry: SessionEntry;

  /** Whose round it was. */
  pouredBy: UserID;
};

/**
 * The drinks in the session that others logged for the user, the earliest
 * logged first. Those taken back, or removed by the user, aren't among them.
 */
function getPouredDrinks(
  session: Pick<DrinkingSession, 'entries'> | null | undefined,
): PouredDrink[] {
  return Object.entries(session?.entries ?? {})
    .flatMap(([entryId, entry]) =>
      entry?.poured_by && !entry.deleted
        ? [{entryId, entry, pouredBy: entry.poured_by}]
        : [],
    )
    .sort(
      (a, b) =>
        (a.entry.created_at ?? a.entry.ts) -
          (b.entry.created_at ?? b.entry.ts) ||
        (a.entryId < b.entryId ? -1 : 1),
    );
}

/** The poured drinks of the session the user hasn't been told of. */
function getNewPouredDrinks(
  session: Pick<DrinkingSession, 'entries'> | null | undefined,
  seenIds: ReadonlySet<SessionEntryId>,
): PouredDrink[] {
  return getPouredDrinks(session).filter(({entryId}) => !seenIds.has(entryId));
}

export {
  getArrivedEntries,
  getArrivedEntriesPatch,
  getNewPouredDrinks,
  getPouredDrinks,
  takesDrinksFromOthers,
  withArrivedEntries,
};
export type {PouredDrink};
