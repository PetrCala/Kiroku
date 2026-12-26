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

/** The serving each drink type was last had in. */
type LatestServings = Partial<Record<DrinkKey, DrinkServing>>;

/**
 * Whether a drink is the user's own, which is what counts toward their units.
 * A legacy drink names nobody: its session had one person in it.
 */
function isOwnDrink(
  entry: Pick<SessionEntryWithId, 'target_uid'>,
  userID: UserID | undefined,
): boolean {
  return !entry.target_uid || entry.target_uid === userID;
}

/**
 * Whether its serving says anything about what the user has. In somebody else's
 * round it was picked for them.
 */
function isOwnServing(
  entry: Pick<SessionEntryWithId, 'target_uid' | 'poured_by'>,
  userID: UserID | undefined,
): boolean {
  return !entry.poured_by && isOwnDrink(entry, userID);
}

/** The drinks the user picked in `sessions`, by type and newest first. */
function collectOwnDrinks(
  sessions: readonly DrinkingSession[],
  userID: UserID | undefined,
): ServingHistory {
  const history: ServingHistory = {};
  for (const session of sessions) {
    for (const entry of getSessionEntries(session)) {
      if (isOwnServing(entry, userID)) {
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
 * Every session but the one on screen, which has a newer copy of its own
 * drinks.
 */
function getOtherSessions(
  sessions: DrinkingSessionList | undefined,
  currentSessionId: DrinkingSessionId | undefined,
): DrinkingSession[] {
  return Object.entries(sessions ?? {})
    .filter(
      ([sessionId, session]) => !!session && sessionId !== currentSessionId,
    )
    .map(([, session]) => session);
}

/**
 * The user's own drinks in the recent sessions besides the one on screen: as
 * many sessions as their drink profile is built from.
 */
function getRecentDrinks(
  sessions: DrinkingSessionList | undefined,
  userID: UserID | undefined,
  currentSessionId: DrinkingSessionId | undefined,
): ServingHistory {
  const recentSessions = getOtherSessions(sessions, currentSessionId)
    .filter(session => Number.isFinite(session.start_time))
    .sort((a, b) => b.start_time - a.start_time)
    .slice(0, SESSION_WINDOW);
  return collectOwnDrinks(recentSessions, userID);
}

/**
 * The serving the user last had each drink type in, in any session the app
 * holds besides the one on screen. There is no limit on how far back that is:
 * a drink had every few months is the one whose serving is worth keeping. A
 * drink that names none reads as the type's default, so logging one takes the
 * type back to it.
 */
function getLatestServings(
  sessions: DrinkingSessionList | undefined,
  userID: UserID | undefined,
  currentSessionId: DrinkingSessionId | undefined,
): LatestServings {
  const latest = new Map<DrinkKey, SessionEntryWithId>();
  for (const session of getOtherSessions(sessions, currentSessionId)) {
    for (const entry of getSessionEntries(session)) {
      const known = latest.get(entry.key);
      if (
        isOwnServing(entry, userID) &&
        (!known || isLaterEntry(entry, known))
      ) {
        latest.set(entry.key, entry);
      }
    }
  }
  const servings: LatestServings = {};
  for (const [drinkKey, entry] of latest) {
    servings[drinkKey] = getEntryServing(entry);
  }
  return servings;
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
  collectOwnDrinks,
  getLatestServings,
  getRecentDrinks,
  getTypedBefore,
  isOwnDrink,
};
export type {LatestServings, ServingHistory};
