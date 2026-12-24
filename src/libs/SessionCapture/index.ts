import type {AddEntryOverrides} from '@libs/DrinkingSessionUtils';
import {
  getDefaultServing,
  getDrinkServings,
  getEntryServing,
  getSessionEntries,
  isSameServing,
} from '@libs/SessionEntries';
import type {DrinkServing, SessionEntryWithId} from '@libs/SessionEntries';
import {getUsualServing} from '@libs/UsualDrinks';
import CONST from '@src/CONST';
import type {DrinkingSession, DrinkKey, UsualDrinks} from '@src/types/onyx';

const MINUTE_MS = 60_000;

/** The two things a serving is made of, and a stepper each on the screen. */
type ServingDimension = keyof DrinkServing;

/** Which way a press of a stepper moves: down a step or up one. */
type StepDirection = -1 | 1;

/**
 * The latest drink of a session, optionally of one type: the one with the
 * newest drink time, not the one typed in last. A wine added for half an hour
 * ago is not the user's latest drink, and must not be where the wheel starts.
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

/** Whether `a` was had after `b`; see `getLatestEntry` for how ties are settled. */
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
 * The serving offered for `drinkKey` before the user changes it, the first of
 * these there is:
 *
 * 1. the serving of the latest drink of that type in this session,
 * 2. the serving they had it in on another night (`earlierServing`, from
 *    `ServingHistory`),
 * 3. their usual serving,
 * 4. the type's default.
 *
 * Someone on 0.5 l of 7% tonight gets that again when the wheel is back on
 * beer, and next week too, whatever they said they usually have.
 *
 * A usual serving counts only here, when a drink is about to be logged, and is
 * stamped on it (`getServingOverrides`). A logged drink that names no serving
 * still reads as the type's default, so changing what is usual never changes
 * history.
 */
function getQuickAddServing(
  session: DrinkingSession | null | undefined,
  drinkKey: DrinkKey,
  earlierServing?: DrinkServing,
  usualDrinks?: UsualDrinks,
): DrinkServing | undefined {
  const latest = getLatestEntry(session, drinkKey);
  return latest
    ? getEntryServing(latest)
    : (earlierServing ??
        getUsualServing(usualDrinks, drinkKey) ??
        getDefaultServing(drinkKey));
}

/**
 * The drink the session screen's wheel starts on: the session's latest drink,
 * so one tap repeats it, and before the first drink the top of the user's own
 * order.
 */
function getStartingDrinkKey(
  session: DrinkingSession | null | undefined,
  rankedDrinkKeys: readonly DrinkKey[],
): DrinkKey | undefined {
  return getLatestEntry(session)?.key ?? rankedDrinkKeys.at(0);
}

/** The values a stepper walks through for a drink type, smallest first. */
function getServingSteps(
  drinkKey: DrinkKey,
  dimension: ServingDimension,
): readonly number[] {
  return CONST.DRINK_SERVING_STEPS[drinkKey]?.[dimension] ?? [];
}

/**
 * The value one press of a stepper leads to, or `undefined` when there is no
 * further step that way.
 *
 * It is the next step past the current value, not the neighbour of the
 * current step, so a serving that sits between two steps (logged on another
 * device, or a step that has since changed) moves to the nearest one in the
 * direction pressed instead of jumping over it.
 */
function getNextServingStep(
  drinkKey: DrinkKey,
  serving: DrinkServing,
  dimension: ServingDimension,
  direction: StepDirection,
): number | undefined {
  const steps = getServingSteps(drinkKey, dimension);
  const current = serving[dimension];
  if (direction > 0) {
    return steps.find(step => step > current);
  }
  return [...steps].reverse().find(step => step < current);
}

/** `serving` after one press of a stepper; unchanged at the end of its steps. */
function stepServing(
  drinkKey: DrinkKey,
  serving: DrinkServing,
  dimension: ServingDimension,
  direction: StepDirection,
): DrinkServing {
  const next = getNextServingStep(drinkKey, serving, dimension, direction);
  return next === undefined ? serving : {...serving, [dimension]: next};
}

/**
 * How many of its newest drinks the session screen shows in a window this
 * tall. The drinks give way before the controls that add one do.
 */
function getVisibleDrinkCount(windowHeight: number): number {
  const tier = CONST.SESSION.LAST_DRINKS_SHOWN_BY_HEIGHT.find(
    ({minWindowHeight}) => windowHeight >= minWindowHeight,
  );
  return tier?.count ?? CONST.SESSION.LAST_DRINKS_SHOWN;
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
  getLatestEntry,
  getMinutesBeforeLogged,
  getNextServingStep,
  getServingChoices,
  getServingSteps,
  getStartingDrinkKey,
  getTimeBeforeLogged,
  getQuickAddServing,
  getServingLabelParams,
  getServingOverrides,
  getVisibleDrinkCount,
  isLaterEntry,
  stepServing,
};
export type {ServingDimension, StepDirection};
