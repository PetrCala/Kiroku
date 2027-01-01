import {convertUnitsToColors} from '@libs/DataHandling';
import DrinkData from '@libs/DrinkData';
import {roundToTwoDecimalPlaces} from '@libs/NumberUtils';
import {resolvePalette} from '@libs/SessionColorPalettes';
import {
  entryUnits,
  getSessionEntries,
  sumEntryUnits,
} from '@libs/SessionEntries';
import type {SessionEntryWithId} from '@libs/SessionEntries';
import CONST from '@src/CONST';
import type {
  DrinkingSession,
  DrinkKey,
  DrinksToUnits,
  Preferences,
  SessionColorPalette,
} from '@src/types/onyx';
import type {Timestamp, UserID} from '@src/types/onyx/OnyxCommon';

/** How many drinks of one type a session holds. */
type SessionDrinkCount = {
  key: DrinkKey;
  count: number;
};

/** One drink of the night, as a block of the scale. */
type SessionDrinkBlock = {
  /** Its units by the owner's factors, which is how wide the block is. */
  units: number;

  /** The colour of the level the night had reached with this drink. */
  color: string;
};

/**
 * The drinks one block of the scale stands for, by type. A block that was
 * merged from neighbours holds all of theirs, and a drink that counts 0 units
 * and has no block goes with the next block, or with the last one.
 */
type SessionBlockDrinks = Partial<Record<DrinkKey, number>>;

/**
 * Above this many drinks, neighbours of one colour become one block. The gaps
 * between more of them would leave nothing to see, and each one is a view.
 */
const MAX_SINGLE_DRINK_BLOCKS = 48;

/** What `SessionNumberBlock` draws. Plain numbers and colours, no wording. */
type SessionNumbers = {
  /** Total units by the owner's own per-drink factors, 2 decimals. */
  units: number;

  /** The session's colour by its units, or the palette's black for a blackout. */
  unitsColor: string;

  isBlackout: boolean;

  /** Whether the session is running now, so its duration is "so far". */
  isLive: boolean;

  /** How long it ran, or has run so far. `undefined` when nobody knows. */
  durationMs: number | undefined;

  /** Per-type counts, non-zero only, in `DrinkData` order. */
  drinkCounts: SessionDrinkCount[];

  /** The night drink by drink, in the order it was drunk. */
  drinkBlocks: SessionDrinkBlock[];

  /**
   * The drinks each block stands for, one entry per block of `drinkBlocks`.
   * Together they hold every drink of `drinkCounts`. Only the session replay
   * reads it (docs/session-replay.md, 4.2), to count the drinks up as the
   * blocks land.
   */
  blockDrinks?: SessionBlockDrinks[];

  /**
   * When each block of `drinkBlocks` was drunk, one per block: the time of its
   * drink, and for a block merged from neighbours the time of the first of
   * them. A drink that counts 0 units has no block, so its time is in none.
   * Only the session replay reads it (docs/session-replay.md, 8), to land a
   * timed night's blocks in its own rhythm.
   */
  blockTimes?: Timestamp[];
};

type GetSessionNumbersOptions = {
  /**
   * The session owner's drawing preferences, never the viewer's: the same
   * night has to add up to the same number here and in the owner's calendar.
   */
  preferences:
    | Partial<Pick<Preferences, 'drinks_to_units' | 'units_to_colors'>>
    | undefined;

  /** The palette to draw in, from `useResolvedPalette`. */
  palette: SessionColorPalette | undefined;

  /** The session's owner, so a legacy session's drinks carry the right author. */
  ownerID?: UserID;

  /** "Now", for how long a live session has run. */
  now: number;
};

/**
 * Whether a session is running now. One that was never closed stops counting
 * after `SESSION_EXPIRY`, as in the friend list: it says `ongoing` for good,
 * and nobody is still out.
 */
function isSessionLive(session: DrinkingSession, now: number): boolean {
  return (
    session.ongoing === true && now - session.start_time <= CONST.SESSION_EXPIRY
  );
}

/**
 * How long a session ran, or has run so far, where that is known. A session
 * entered afterwards has a date and no times, and one that was never closed
 * has no end.
 */
function getKnownDuration(
  session: DrinkingSession,
  now: number,
): number | undefined {
  if (session.type === CONST.SESSION.TYPES.EDIT) {
    return undefined;
  }
  if (session.ongoing) {
    return isSessionLive(session, now)
      ? Math.max(0, now - session.start_time)
      : undefined;
  }
  const duration =
    (session.end_time ?? session.start_time) - session.start_time;
  return duration > 0 ? duration : undefined;
}

/**
 * How many drinks of each type there are, in `DrinkData` order. That order is
 * the same for everybody; the session screen's is the signed-in user's own
 * ranking, which would be wrong on a friend's session.
 */
function countDrinks(entries: SessionEntryWithId[]): SessionDrinkCount[] {
  const countsByKey = new Map<DrinkKey, number>();
  for (const entry of entries) {
    countsByKey.set(entry.key, (countsByKey.get(entry.key) ?? 0) + entry.count);
  }
  return DrinkData.map(({key}) => ({
    key,
    count: countsByKey.get(key) ?? 0,
  })).filter(({count}) => count > 0);
}

/** Adds drinks of one type to what a block stands for. */
function addBlockDrinks(
  drinks: SessionBlockDrinks,
  key: DrinkKey,
  count: number,
): void {
  // eslint-disable-next-line no-param-reassign -- the block's own tally, built up drink by drink
  drinks[key] = (drinks[key] ?? 0) + count;
}

/**
 * The night drink by drink, from entries already sorted by time. An entry of
 * count 3 is three blocks, half a drink is a block half as wide, and a drink
 * that counts 0 units has none. The colour is that of the total so far, rounded
 * like the session's own, so the last block always has the session's colour.
 *
 * `blockDrinks` says which drinks each block stands for, and `blockTimes` when
 * each block's first drink was had.
 */
function getDrinkBlocks(
  entries: ReadonlyArray<Pick<SessionEntryWithId, 'key' | 'count' | 'ts'>>,
  getColor: (units: number) => string,
  drinksToUnits: DrinksToUnits | undefined,
): {
  blocks: SessionDrinkBlock[];
  blockDrinks: SessionBlockDrinks[];
  blockTimes: Timestamp[];
} {
  const drinks = entries.map(({key, count, ts}) => ({
    key,
    count,
    ts,
    unitsEach: entryUnits({key, count: 1}, drinksToUnits),
  }));
  const drinkCount = drinks.reduce(
    (sum, {count, unitsEach}) => (unitsEach > 0 ? sum + Math.ceil(count) : sum),
    0,
  );
  const isMerged = drinkCount > MAX_SINGLE_DRINK_BLOCKS;

  const blocks: SessionDrinkBlock[] = [];
  const blockDrinks: SessionBlockDrinks[] = [];
  const blockTimes: Timestamp[] = [];
  // The drinks without a block that the next block takes along.
  let waiting: Array<{key: DrinkKey; count: number}> = [];
  let total = 0;
  for (const {key, count, ts, unitsEach} of drinks) {
    if (!(unitsEach > 0)) {
      waiting.push({key, count});
    } else {
      for (let left = count; left > 0; left -= 1) {
        const share = Math.min(1, left);
        const units = unitsEach * share;
        total += units;
        const color = getColor(roundToTwoDecimalPlaces(total));
        const previous = blocks.at(-1);
        const previousDrinks = blockDrinks.at(-1);
        if (isMerged && previous?.color === color && previousDrinks) {
          previous.units += units;
          addBlockDrinks(previousDrinks, key, share);
        } else {
          const own: SessionBlockDrinks = {};
          waiting.forEach(drink => addBlockDrinks(own, drink.key, drink.count));
          waiting = [];
          addBlockDrinks(own, key, share);
          blocks.push({units, color});
          blockDrinks.push(own);
          blockTimes.push(ts);
        }
      }
    }
  }
  // Whatever came after the last block goes with it.
  const lastDrinks = blockDrinks.at(-1);
  if (lastDrinks) {
    waiting.forEach(drink =>
      addBlockDrinks(lastDrinks, drink.key, drink.count),
    );
  }
  return {blocks, blockDrinks, blockTimes};
}

/** A session's numbers for `SessionNumberBlock`, v2 and legacy alike. */
function getSessionNumbers(
  session: DrinkingSession,
  {preferences, palette, ownerID, now}: GetSessionNumbersOptions,
): SessionNumbers {
  const entries = getSessionEntries(session, ownerID);
  const units = roundToTwoDecimalPlaces(
    sumEntryUnits(entries, preferences?.drinks_to_units),
  );
  const isBlackout = session.blackout === true;
  const getColor = (unitsSoFar: number) =>
    isBlackout
      ? resolvePalette(palette).black
      : convertUnitsToColors(unitsSoFar, preferences?.units_to_colors, palette);

  const {blocks, blockDrinks, blockTimes} = getDrinkBlocks(
    entries,
    getColor,
    preferences?.drinks_to_units,
  );

  return {
    units,
    unitsColor: getColor(units),
    isBlackout,
    isLive: isSessionLive(session, now),
    durationMs: getKnownDuration(session, now),
    drinkCounts: countDrinks(entries),
    drinkBlocks: blocks,
    blockDrinks,
    blockTimes,
  };
}

/**
 * One person's numbers among those of a night had together
 * (docs/joined-sessions.md, 8.1): the session's own, without how long it ran.
 * A session entered afterwards has no length, and one that was started only
 * to be in it and then filled in has minutes, which beside the others' hours
 * read as a mistake. The session's own card and page still say it.
 */
function getJoinedSessionNumbers(
  session: DrinkingSession,
  options: GetSessionNumbersOptions,
): SessionNumbers {
  return {...getSessionNumbers(session, options), durationMs: undefined};
}

export {
  countDrinks,
  getJoinedSessionNumbers,
  getSessionNumbers,
  isSessionLive,
  MAX_SINGLE_DRINK_BLOCKS,
};
export type {
  SessionNumbers,
  SessionBlockDrinks,
  SessionDrinkBlock,
  SessionDrinkCount,
  GetSessionNumbersOptions,
};
