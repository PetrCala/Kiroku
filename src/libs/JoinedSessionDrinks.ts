import isEqual from 'lodash/isEqual';
import pick from 'lodash/pick';
import pickBy from 'lodash/pickBy';
import type {
  DrinkingSession,
  SessionEntry,
  SessionEntryId,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type SessionEntries from '@src/types/onyx/SessionEntries';
import {isSchemaV2Session} from './SessionEntries';
import {
  getEntryPatch,
  isOlderVersion,
  isSameDrink,
} from './SessionEntryVersions';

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

/** Where a drink's round came from and whom it reached. Only the server says. */
const ROUND_FIELDS = ['round_id', 'poured_by', 'round_targets'] as const;

/** The drink itself, without what is said of its round. */
function withoutRoundOrigin(entry: SessionEntry): SessionEntry {
  const drink = {...entry};
  ROUND_FIELDS.forEach(field => delete drink[field]);
  return drink;
}

/**
 * What the open version of a drink becomes next to the stored one. The open one
 * can hold a change of the user's that isn't stamped (another day moves the
 * drinks along with the session), so it stays, with three exceptions:
 *
 * - The drink was taken back or removed, which is final.
 * - Both say the same, and the stored one has the server's stamps.
 * - The stored one was changed after `startedFrom`. A later stamp alone isn't
 *   that: the server puts its own on a drink it was only told of. What the user
 *   changed since goes on top.
 *
 * What the stored one says of the round is always taken.
 */
function getSettledEntry(
  stored: SessionEntry,
  open: SessionEntry,
  startedFrom: SessionEntry,
): SessionEntry {
  if (stored.deleted) {
    return stored;
  }
  const theirs = withoutRoundOrigin(stored);
  const mine = withoutRoundOrigin(open);
  if (isSameDrink(theirs, mine)) {
    return stored;
  }
  const base = withoutRoundOrigin(startedFrom);
  return isOlderVersion(base, theirs)
    ? {
        ...stored,
        ...pickBy(
          mine,
          (value, field) => !isEqual(value, base[field as keyof SessionEntry]),
        ),
      }
    : {...mine, ...pick(stored, ROUND_FIELDS)};
}

/**
 * The drinks of `stored` that `open` lacks, and the ones that say something
 * else in it (`getSettledEntry`), tombstones included, as they are to be in
 * `open`. Empty for a session nobody else puts drinks into.
 *
 * @param startedFrom The session as it was when the user began to change `open`.
 *   For a live one that's `open` itself, whose changes go out one by one.
 */
function getArrivedEntries(
  stored: DrinkingSession | null | undefined,
  open: DrinkingSession,
  startedFrom: DrinkingSession = open,
): SessionEntries {
  if (
    !stored ||
    !isSchemaV2Session(open) ||
    (!takesDrinksFromOthers(stored) && !takesDrinksFromOthers(open))
  ) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(stored.entries ?? {}).flatMap(([entryId, entry]) => {
      const mine = open.entries?.[entryId];
      if (!entry || !mine) {
        return entry ? [[entryId, entry]] : [];
      }
      const settled = getSettledEntry(
        entry,
        mine,
        startedFrom.entries?.[entryId] ?? entry,
      );
      return isEqual(settled, mine) ? [] : [[entryId, settled]];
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

/** `open` with what `getArrivedEntries` says it doesn't have yet. */
function withArrivedEntries(
  open: DrinkingSession,
  stored: DrinkingSession | null | undefined,
  startedFrom?: DrinkingSession,
): DrinkingSession {
  const arrived = getArrivedEntries(stored, open, startedFrom);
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
