import * as SessionLocations from '@userActions/SessionLocations';
import type {DrinkingSession} from '@src/types/onyx';
import useCurrentUserPreferences from './useCurrentUserPreferences';

/**
 * Tag a drink just logged in a live session with where the user is, when they
 * opted in to that. Takes the time the drink was logged at.
 */
function useCaptureDrinkLocation(
  session: DrinkingSession | undefined,
): (ts: number) => void {
  const preferences = useCurrentUserPreferences();

  return ts => {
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
  };
}

export default useCaptureDrinkLocation;
