import * as ErrorUtils from '@libs/ErrorUtils';
import Navigation from '@libs/Navigation/Navigation';
import * as DS from '@userActions/DrinkingSession';
import ERRORS from '@src/ERRORS';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {DrinkingSession, DrinkingSessionId} from '@src/types/onyx';

async function openRunningSession(
  sessionId: DrinkingSessionId,
  session: DrinkingSession,
  liveSessionId: DrinkingSessionId | undefined,
): Promise<void> {
  if (liveSessionId && liveSessionId !== sessionId) {
    // Another session is live on this device, so this one is a session the
    // server still flags ongoing that nobody is logging into (orphaned by an
    // earlier bug, or started elsewhere). Open it in the edit flow, whose save
    // closes it, instead of swapping it into the live buffer over the session
    // the user is actually in.
    await DS.navigateToEditSessionScreen(sessionId, {
      ...session,
      ongoing: false,
    });
    return;
  }
  if (!liveSessionId) {
    await DS.updateLocalData(ONYXKEYS.ONGOING_SESSION_DATA, session, sessionId);
  }
  // The live buffer already holds this session: it is at least as fresh as the
  // snapshot copy, so navigate without overwriting it.
  DS.navigateToOngoingSessionScreen();
}

/**
 * Open one of the user's own sessions from a list: the page of a finished one,
 * the live screen of a running one.
 *
 * @param session - for a session the user is just leaving, with `ongoing` off:
 *   its live screen would only close again
 * @param liveSessionId - the session in the live buffer, if one is running
 */
function openOwnSession(
  sessionId: DrinkingSessionId,
  session: DrinkingSession,
  liveSessionId: DrinkingSessionId | undefined,
): void {
  if (!session.ongoing) {
    Navigation.navigate(ROUTES.DRINKING_SESSION_SUMMARY.getRoute(sessionId));
    return;
  }
  openRunningSession(sessionId, session, liveSessionId).catch(
    (error: unknown) =>
      ErrorUtils.raiseAppError(ERRORS.SESSION.LOAD_FAILED, error),
  );
}

export default openOwnSession;
