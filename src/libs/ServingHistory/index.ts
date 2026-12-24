import {SESSION_WINDOW} from '@libs/DrinkRanking';
import {getServingSteps, isLaterEntry} from '@libs/SessionCapture';
import type {ServingDimension} from '@libs/SessionCapture';
import {getEntryServing, getSessionEntries} from '@libs/SessionEntries';
import type {DrinkServing, SessionEntryWithId} from '@libs/SessionEntries';
import {isServingValueInRange, roundServingValue} from '@libs/ServingInput';
import type {
  DrinkingSession,
  DrinkingSessionId,
  DrinkingSessionList,
  DrinkKey,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

/** How many values "Typed before" offers. */
const MAX_TYPED_BEFORE = 3;

/** The user's own drinks of each type, newest first. */
type ServingHistory = Partial<Record<DrinkKey, SessionEntryWithId[]>>;

/**
 * Whether a drink is the user's own, which is what counts toward their units.
 * A legacy drink names nobody: its session had one person in it.
 */
function isOwnDrink(
  entry: SessionEntryWithId,
  userID: UserID | undefined,
): boolean {
  return !entry.target_uid || entry.target_uid === userID;
}

/** The user's own drinks of `sessions`, by type and newest first. */
function collectOwnDrinks(
  sessions: readonly DrinkingSession[],
  userID: UserID | undefined,
): ServingHistory {
  const history: ServingHistory = {};
  for (const session of sessions) {
    for (const entry of getSessionEntries(session)) {
      if (isOwnDrink(entry, userID)) {
        (history[entry.key] ??= []).push(entry);
      }
    }
  }
  for (const drinks of Object.values(history)) {
    drinks.sort((a, b) => (isLaterEntry(a, b) ? -1 : 1));
  }
  return history;
}

/**
 * What the user drank on other nights, from the sessions the app already
 * holds: the recent ones, as many as their drink profile is built from.
 * `currentSessionId` is left out, because the session on screen has a newer
 * copy of its own drinks.
 */
function buildServingHistory(
  sessions: DrinkingSessionList | undefined,
  userID: UserID | undefined,
  currentSessionId: DrinkingSessionId | undefined,
): ServingHistory {
  const recentSessions = Object.entries(sessions ?? {})
    .filter(
      ([sessionId, session]) =>
        !!session &&
        sessionId !== currentSessionId &&
        Number.isFinite(session.start_time),
    )
    .map(([, session]) => session)
    .sort((a, b) => b.start_time - a.start_time)
    .slice(0, SESSION_WINDOW);
  return collectOwnDrinks(recentSessions, userID);
}

/**
 * The serving the user's latest drink of a type was had in. A drink that names
 * none reads as the type's default, so logging one takes the type back to it.
 */
function getLatestServing(
  history: ServingHistory,
  drinkKey: DrinkKey,
): DrinkServing | undefined {
  const latest = history[drinkKey]?.at(0);
  return latest ? getEntryServing(latest) : undefined;
}

/**
 * The values the number pad offers as "Typed before": what the user had this
 * type in that the steppers don't stop at, newest first. Tonight's drinks
 * count too, and the value on screen is left out.
 */
function getTypedBefore(
  histories: readonly ServingHistory[],
  drinkKey: DrinkKey,
  dimension: ServingDimension,
  valueOnScreen: number | undefined,
): number[] {
  const steps = getServingSteps(drinkKey, dimension);
  const drinks = histories
    .flatMap(history => history[drinkKey] ?? [])
    .sort((a, b) => (isLaterEntry(a, b) ? -1 : 1));
  const values = new Set<number>();
  for (const drink of drinks) {
    const serving = getEntryServing(drink);
    if (!serving) {
      continue;
    }
    // Rounded the way a typed value is, so one that came from elsewhere with
    // more decimals is not offered twice under the same label.
    const value = roundServingValue(dimension, serving[dimension]);
    if (
      value !== valueOnScreen &&
      !steps.includes(value) &&
      isServingValueInRange(dimension, value)
    ) {
      values.add(value);
    }
    if (values.size === MAX_TYPED_BEFORE) {
      break;
    }
  }
  return [...values];
}

export {
  buildServingHistory,
  collectOwnDrinks,
  getLatestServing,
  getTypedBefore,
};
export type {ServingHistory};
