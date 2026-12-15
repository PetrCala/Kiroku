import {convertUnitsToColors, getUnitsScaleStep} from '@libs/DataHandling';
import DrinkData from '@libs/DrinkData';
import {roundToTwoDecimalPlaces} from '@libs/NumberUtils';
import {resolvePalette} from '@libs/SessionColorPalettes';
import {getSessionEntries, sumEntryUnits} from '@libs/SessionEntries';
import type {SessionEntryWithId} from '@libs/SessionEntries';
import CONST from '@src/CONST';
import type {
  DrinkingSession,
  DrinkKey,
  Preferences,
  SessionColorPalette,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

/** How many drinks of one type a session holds. */
type SessionDrinkCount = {
  key: DrinkKey;
  count: number;
};

/** What `SessionNumberBlock` draws. Plain numbers and colours, no wording. */
type SessionNumbers = {
  /** Total units by the owner's own per-drink factors, 2 decimals. */
  units: number;

  /** The step of the scale the units fall on (`getUnitsScaleStep`), 0 to 3. */
  unitsStep: number;

  /** The session's colour: that step's, or the palette's black for a blackout. */
  unitsColor: string;

  /** Whether the scale is one unbroken line instead of steps. */
  isBlackout: boolean;

  /** Whether the session is running now, so its duration is "so far". */
  isLive: boolean;

  /** How long it ran, or has run so far. `undefined` when nobody knows. */
  durationMs: number | undefined;

  /** Per-type counts, non-zero only, in `DrinkData` order. */
  drinkCounts: SessionDrinkCount[];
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

  return {
    units,
    unitsStep: getUnitsScaleStep(units, preferences?.units_to_colors),
    unitsColor: isBlackout
      ? resolvePalette(palette).black
      : convertUnitsToColors(units, preferences?.units_to_colors, palette),
    isBlackout,
    isLive: isSessionLive(session, now),
    durationMs: getKnownDuration(session, now),
    drinkCounts: countDrinks(entries),
  };
}

export {countDrinks, getSessionNumbers, isSessionLive};
export type {SessionNumbers, SessionDrinkCount, GetSessionNumbersOptions};
