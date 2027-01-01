import type {User} from 'firebase/auth';
import {useOnyx} from 'react-native-onyx';
import showAlert from '@components/Alert';
import type {LocaleContextProps} from '@components/LocaleContextProvider';
import {useFirebase} from '@context/global/FirebaseContext';
import DateUtils from '@libs/DateUtils';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import * as ErrorUtils from '@libs/ErrorUtils';
import Navigation from '@libs/Navigation/Navigation';
import * as App from '@userActions/App';
import * as DS from '@userActions/DrinkingSession';
import ERRORS from '@src/ERRORS';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {DrinkingSession, SessionOpenedFrom} from '@src/types/onyx';
import useCurrentUserDrinkingSessions from './useCurrentUserDrinkingSessions';
import {useIsLeavingLiveSession} from './useIsLeavingSession';
import useLocalize from './useLocalize';

type StartContext = {
  user: User | null;
  translate: LocaleContextProps['translate'];

  /** Whether there is no live session to go back to */
  isStartingNewSession: boolean;

  /** Whether the user's sessions have loaded (see `useStartSession`) */
  isSessionDataLoaded: boolean;
};

type StartSession = {
  /**
   * Opens the live session, starting one first when there is none.
   * `openedFrom` is what a started one is made by. `onStarted` gets the started
   * session before it opens; it isn't called when a session was already live.
   * Resolves to whether a session opened. When it didn't, the user has been
   * told.
   */
  startLiveDrinkingSession: (
    openedFrom: SessionOpenedFrom,
    onStarted?: (session: DrinkingSession) => void,
  ) => Promise<boolean>;

  /** Starts a session entered after the fact, on its date screen. */
  createEditDrinkingSession: (openedFrom: SessionOpenedFrom) => Promise<void>;
};

/** Why no session can be made before the device has the user's sessions. */
function showSessionsUnavailableAlert(
  translate: LocaleContextProps['translate'],
): void {
  showAlert(
    translate('startSession.unavailableTitle'),
    translate('startSession.unavailableMessage'),
  );
}

async function startLive(
  context: StartContext,
  openedFrom: SessionOpenedFrom,
  onStarted?: (session: DrinkingSession) => void,
): Promise<boolean> {
  const {user, translate, isStartingNewSession, isSessionDataLoaded} = context;
  try {
    // Resuming an already-ongoing session is always allowed; only starting a
    // brand-new one requires the snapshot to have loaded.
    if (isStartingNewSession && !isSessionDataLoaded) {
      showSessionsUnavailableAlert(translate);
      return false;
    }
    await App.setLoadingText(translate('liveSessionScreen.loading'));
    if (isStartingNewSession) {
      const sessionId = await DS.startLiveDrinkingSession(
        user,
        DateUtils.getCurrentTimezone(),
        openedFrom,
      );
      const session = onStarted && DSUtils.getDrinkingSessionData(sessionId);
      if (session) {
        onStarted(session);
      }
    }
    DS.navigateToOngoingSessionScreen();
    return true;
  } catch (error) {
    ErrorUtils.raiseAppError(ERRORS.SESSION.START_FAILED, error);
    // The live screen clears it otherwise, and there is none.
    await App.setLoadingText(null);
    return false;
  }
}

async function createEdit(
  context: StartContext,
  openedFrom: SessionOpenedFrom,
): Promise<void> {
  const {user, translate, isSessionDataLoaded} = context;
  if (!isSessionDataLoaded) {
    showSessionsUnavailableAlert(translate);
    return;
  }
  try {
    await App.setLoadingText(translate('common.loading'));
    await DS.setIsCreatingNewSession(true);
    const {startTime, timezone} = DSUtils.getDayEntryStart(
      DateUtils.getToday(),
    );
    const newSession = await DS.getNewSessionToEdit(
      user,
      new Date(startTime),
      timezone,
      openedFrom,
    );
    if (!newSession?.id) {
      throw new Error('Failed to create a new session: no session ID');
    }
    Navigation.navigate(
      ROUTES.DRINKING_SESSION_SESSION_DATE_SCREEN.getRoute(
        newSession.id,
        ROUTES.HOME,
      ),
    );
  } catch (error) {
    await DS.setIsCreatingNewSession(false);
    ErrorUtils.raiseAppError(ERRORS.SESSION.START_FAILED, error);
  } finally {
    await App.setLoadingText(null);
  }
}

/** The two ways to start a session, for the plus button and Home's first drinks. */
function useStartSession(): StartSession {
  const {auth} = useFirebase();
  const {translate} = useLocalize();
  const drinkingSessionData = useCurrentUserDrinkingSessions();
  const [liveSessionData] = useOnyx(ONYXKEYS.ONGOING_SESSION_DATA);
  // A shared session the user is leaving is over for them, so they start a new
  // one rather than go back to it.
  const isLeavingLiveSession = useIsLeavingLiveSession();

  const context: StartContext = {
    user: auth.currentUser,
    translate,
    isStartingNewSession: isLeavingLiveSession || !liveSessionData?.ongoing,
    // The user's session snapshot is `undefined` until `app/open` delivers it (or
    // a warm cache hydrates from disk). Creating a session before then would write
    // onto a never-loaded base: the home "couldn't load" notice flips into a
    // misleading one-session calendar, and the server snapshot discards the local
    // session on reconnect. Gate new-session creation until the snapshot resolves.
    // `{}` (resolved-empty, e.g. a brand-new user) is allowed; only `undefined` is
    // blocked. This is the snapshot itself, NOT `IS_LOADING_APP`, so an
    // offline-with-warm-cache user can still log sessions.
    isSessionDataLoaded: drinkingSessionData !== undefined,
  };

  return {
    startLiveDrinkingSession: (openedFrom, onStarted) =>
      startLive(context, openedFrom, onStarted),
    createEditDrinkingSession: openedFrom => createEdit(context, openedFrom),
  };
}

export default useStartSession;
export {showSessionsUnavailableAlert};
export type {StartSession};
