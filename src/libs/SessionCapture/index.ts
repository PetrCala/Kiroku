import type {AddEntryOverrides} from '@libs/DrinkingSessionUtils';
import {rankDrinkKeys} from '@libs/DrinkRanking';
import type {DrinkProfile} from '@libs/DrinkRanking/types';
import {
  getDefaultServing,
  getDrinkServings,
  getEntryServing,
  getSessionEntries,
  isSameServing,
} from '@libs/SessionEntries';
import type {DrinkServing, SessionEntryWithId} from '@libs/SessionEntries';
import type {DrinkingSession, DrinkKey} from '@src/types/onyx';

/**
 * How many usual drink types the capture bar offers as one-tap buttons. Four
 * leaves room for the "All" door in the same row; the rest of the types are
 * one tap further, behind it.
 */
const USUAL_DRINK_COUNT = 4;

const MINUTE_MS = 60_000;

/** A drink the capture bar can log in one tap: a type and the serving it adds. */
type QuickAddDrink = {
  drinkKey: DrinkKey;

  /** The serving the tap logs. Undefined only for a type with no default. */
  serving: DrinkServing | undefined;
};

/** What the big button logs, and whether that repeats a drink of this session. */
type SameAgainDrink = QuickAddDrink & {
  /** False while the session has no drinks and the button offers a usual. */
  isRepeat: boolean;
};

/**
 * The user's usual drink types for a session: the top of their own order
 * (`rankDrinkKeys`).
 *
 * That order reads finished sessions only, so nothing logged in this session
 * moves it: the buttons built from it stay where they are all night. It is
 * deliberately not `rankQuickAdd`, which pulls the latest drink to the front
 * and so shifts every other button each time the user switches drinks.
 */
function getUsualDrinkKeys(
  profile: DrinkProfile,
  session: DrinkingSession | undefined,
): DrinkKey[] {
  return rankDrinkKeys(profile, session).slice(0, USUAL_DRINK_COUNT);
}

/**
 * The latest drink of a session, optionally of one type: the one with the
 * newest drink time, not the one typed in last. A wine added for half an hour
 * ago is not the user's latest drink, and must not become "same again".
 *
 * Drinks at the same time fall back to when they were logged, then to their
 * id. That is what orders a session entered after the fact, where every drink
 * lands on the session's own time.
 */
function getLatestEntry(
  session: DrinkingSession | null | undefined,
  drinkKey?: DrinkKey,
): SessionEntryWithId | undefined {
  let latest: SessionEntryWithId | undefined;
  for (const entry of getSessionEntries(session)) {
    if (drinkKey && entry.key !== drinkKey) {
      continue;
    }
    if (!latest || isLaterEntry(entry, latest)) {
      latest = entry;
    }
  }
  return latest;
}

function isLaterEntry(a: SessionEntryWithId, b: SessionEntryWithId): boolean {
  if (a.ts !== b.ts) {
    return a.ts > b.ts;
  }
  if (a.created_at !== b.created_at) {
    return a.created_at > b.created_at;
  }
  return a.id > b.id;
}

/**
 * The serving a one-tap add of `drinkKey` logs: the serving of the latest
 * drink of that type in this session, and the type's default before the first
 * one. Someone on 0.5 l of 7% tonight gets that again from the same button,
 * without the app having to remember it past the session.
 */
function getQuickAddServing(
  session: DrinkingSession | null | undefined,
  drinkKey: DrinkKey,
): DrinkServing | undefined {
  const latest = getLatestEntry(session, drinkKey);
  return latest ? getEntryServing(latest) : getDefaultServing(drinkKey);
}

/**
 * What the big button logs: the latest drink again, serving included. With no
 * drinks yet there is nothing to repeat, so it offers the first usual at its
 * default serving.
 */
function getSameAgainDrink(
  session: DrinkingSession | null | undefined,
  usualDrinkKeys: readonly DrinkKey[],
): SameAgainDrink | undefined {
  const latest = getLatestEntry(session);
  if (latest) {
    return {
      drinkKey: latest.key,
      serving: getEntryServing(latest),
      isRepeat: true,
    };
  }
  const drinkKey = usualDrinkKeys.at(0);
  if (!drinkKey) {
    return undefined;
  }
  return {drinkKey, serving: getDefaultServing(drinkKey), isRepeat: false};
}

/**
 * The serving fields an add carries for `serving`. The type's default is left
 * off: an entry without a serving reads as the default (RFC §4.3), so stamping
 * it would say nothing.
 */
function getServingOverrides(
  drinkKey: DrinkKey,
  serving: DrinkServing | undefined,
): Pick<AddEntryOverrides, 'volume_ml' | 'abv'> {
  const defaultServing = getDefaultServing(drinkKey);
  if (!serving || (defaultServing && isSameServing(serving, defaultServing))) {
    return {};
  }
  return {volume_ml: serving.ml, abv: serving.abv};
}

/** A serving as the `liveSessionScreen.serving` string takes it. */
function getServingLabelParams(serving: DrinkServing): {
  ml: number;
  abv: number;
} {
  // The entry stores strength as a fraction; the label shows percent, to one
  // decimal at most.
  return {ml: serving.ml, abv: Math.round(serving.abv * 1000) / 10};
}

/**
 * The servings a logged drink can be switched to: its type's presets, and its
 * own serving in front when no preset matches it (typed on another device, or
 * a preset that has since changed), so opening the drink never shows it as
 * something it is not.
 */
function getServingChoices(
  entry: Pick<SessionEntryWithId, 'key' | 'volume_ml' | 'abv'>,
): DrinkServing[] {
  const choices = getDrinkServings(entry.key);
  const current = getEntryServing(entry);
  if (current && !choices.some(choice => isSameServing(choice, current))) {
    choices.unshift(current);
  }
  return choices;
}

/**
 * How many minutes before it was logged a drink happened, to the minute. 0 for
 * a drink logged as it was had; 30 for one added "30 min ago". An add stamps
 * the two times a few milliseconds apart, hence the rounding.
 */
function getMinutesBeforeLogged(
  entry: Pick<SessionEntryWithId, 'ts' | 'created_at'>,
): number {
  return Math.round((entry.created_at - entry.ts) / MINUTE_MS);
}

/** The time of a drink that happened `minutes` before it was logged. */
function getTimeBeforeLogged(
  entry: Pick<SessionEntryWithId, 'created_at'>,
  minutes: number,
): number {
  return entry.created_at - minutes * MINUTE_MS;
}

export {
  USUAL_DRINK_COUNT,
  getLatestEntry,
  getMinutesBeforeLogged,
  getServingChoices,
  getTimeBeforeLogged,
  getQuickAddServing,
  getSameAgainDrink,
  getServingLabelParams,
  getServingOverrides,
  getUsualDrinkKeys,
};
export type {QuickAddDrink, SameAgainDrink};
