import * as SessionLocations from '@userActions/SessionLocations';
import type {DrinkingSession, Preferences} from '@src/types/onyx';
import useCurrentUserPreferences from './useCurrentUserPreferences';

/**
 * Tag a drink just logged in a live session with where the user is, when they
 * opted in to that. Takes the time the drink was logged at.
 */
function captureDrinkLocation(
  session: DrinkingSession | undefined,
  preferences: Preferences | undefined,
  ts: number,
): void {
  if (
    session?.ongoing !== true ||
    !session.id ||
    preferences?.track_location_during_sessions !== true
  ) {
    return;
  }
  // Fire-and-forget: capture must never block the drink-add UX.
  // captureForTimestamp swallows its own errors internally; the .catch
  // is a belt-and-suspenders no-op to satisfy no-floating-promises.
  SessionLocations.captureForTimestamp(session.id, ts).catch(() => {});
}

/** `captureDrinkLocation` for the session a component shows. */
function useCaptureDrinkLocation(
  session: DrinkingSession | undefined,
): (ts: number) => void {
  const preferences = useCurrentUserPreferences();

  return ts => captureDrinkLocation(session, preferences, ts);
}

export default useCaptureDrinkLocation;
export {captureDrinkLocation};
