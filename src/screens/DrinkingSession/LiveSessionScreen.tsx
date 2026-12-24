import React, {useState} from 'react';
import CONST from '@src/CONST';
import type {StackScreenProps} from '@react-navigation/stack';
import type {DrinkingSessionNavigatorParamList} from '@libs/Navigation/types';
import type SCREENS from '@src/SCREENS';
import {useOnyx} from 'react-native-onyx';
import ONYXKEYS from '@src/ONYXKEYS';
import DrinkingSessionWindow from '@components/DrinkingSessionWindow';
import LocationTaggingPrompt from '@components/LocationTaggingPrompt';
import ScreenWrapper from '@components/ScreenWrapper';
import FullScreenLoadingIndicator from '@components/FullscreenLoadingIndicator';
import useCurrentUserDrinkingSessions from '@hooks/useCurrentUserDrinkingSessions';
import useIsLeavingSession from '@hooks/useIsLeavingSession';
import * as App from '@userActions/App';
import type DeepValueOf from '@src/types/utils/DeepValueOf';
import Navigation from '@libs/Navigation/Navigation';
import type {Route} from '@src/ROUTES';
import ROUTES from '@src/ROUTES';

type LiveSessionScreenProps = StackScreenProps<
  DrinkingSessionNavigatorParamList,
  typeof SCREENS.DRINKING_SESSION.LIVE
>;

function LiveSessionScreen({route}: LiveSessionScreenProps) {
  const {sessionId, backTo} = route.params;
  // The live editing buffer. Mutations persist themselves through the standard
  // action pipeline (see DrinkingSession.scheduleLiveSessionPersist), so the
  // screen no longer runs its own debounced sync.
  const [session] = useOnyx(ONYXKEYS.ONGOING_SESSION_DATA);

  // Once the user leaves a shared session there is nothing left to do in it. The
  // buffer keeps it until the server has confirmed they left, so this takes the
  // same way out as a session that was closed somewhere else.
  const isLeaving = useIsLeavingSession(sessionId);

  // The host took the user out of the session. Closing on them without a word
  // would look like a crash, so this ends on the summary, which says so.
  const wasRemoved =
    useCurrentUserDrinkingSessions()?.[sessionId]?.member_status ===
    CONST.SHARED_SESSION.MEMBER_STATUS.REMOVED;

  // The buffer is this screen's session only while it holds one under the
  // screen's id. It is cleared when the session ends or is deleted, here or
  // on another device or tab, and Home may later hand it a different session.
  const bufferedSession =
    session && (!session.id || session.id === sessionId) ? session : undefined;

  // Ending or discarding a session clears ONGOING_SESSION_DATA *before* the
  // navigation lands. Hold the last loaded session so this screen keeps
  // rendering its content while it slides out, instead of flipping to the
  // initial-load indicator mid-transition. The genuine initial gap (buffer not
  // yet populated) still shows the loader. Mirrors EditSessionScreen.
  //
  // The held copy is for showing only. Once the buffer no longer holds the
  // session, `isHeldCopy` stops the window from saving or discarding it, and
  // makes it leave when the session was closed somewhere else (Kiroku#1934).
  const [displaySession, setDisplaySession] = useState(bufferedSession);
  if (bufferedSession && bufferedSession !== displaySession) {
    setDisplaySession(bufferedSession);
  }

  const onNavigateBack = (
    action: DeepValueOf<typeof CONST.NAVIGATION.SESSION_ACTION>,
  ) => {
    if (action === CONST.NAVIGATION.SESSION_ACTION.SAVE || wasRemoved) {
      // REPLACE the live screen with the summary rather than pushing on top of
      // it. The session is saved and its buffer is cleared, so this screen has
      // nothing left to show: leaving it on the stack made every system back
      // affordance (Android back, the iOS swipe, browser back) land on a dead
      // loading screen. Replacing means the summary is the only session screen
      // in the stack, and any way back out of it closes the modal onto
      // whatever the flow was opened over.
      Navigation.navigate(
        ROUTES.DRINKING_SESSION_SUMMARY.getRoute(sessionId),
        CONST.NAVIGATION.TYPE.UP,
      );
      return;
    }
    // BACK and DISCARD leave the flow. `backTo` only steers those: a saved
    // session always ends on its summary, whatever route opened the screen.
    if (backTo) {
      Navigation.navigate(backTo as Route);
      return;
    }
    // Use dismissModal instead of navigate(HOME) to avoid double animation
    // The home screen is already underneath the modal
    Navigation.dismissModal();
  };

  if (!displaySession) {
    return <FullScreenLoadingIndicator />;
  }

  return (
    <ScreenWrapper
      testID={LiveSessionScreen.displayName}
      shouldShowOfflineIndicator={false}
      // Clear the "loading" overlay that Home shows while the session is created
      // only once the modal has finished sliding over Home. Clearing it earlier
      // (e.g. on focus) uncovers Home mid-transition and flashes its content.
      onEntryTransitionEnd={() => {
        App.setLoadingText(null);
      }}>
      <DrinkingSessionWindow
        onNavigateBack={onNavigateBack}
        sessionId={sessionId}
        session={displaySession}
        isHeldCopy={!bufferedSession || isLeaving}
        onyxKey={ONYXKEYS.ONGOING_SESSION_DATA}
        type={CONST.SESSION.TYPES.LIVE}
      />
      <LocationTaggingPrompt session={bufferedSession} />
    </ScreenWrapper>
  );
}

LiveSessionScreen.displayName = 'Live Session Screen';
export default LiveSessionScreen;
