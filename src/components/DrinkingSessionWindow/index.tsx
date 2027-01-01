import React, {useState, useEffect, useMemo, useRef} from 'react';
import {View} from 'react-native';
import {useSharedValue} from 'react-native-reanimated';
import showAlert from '@components/Alert';
import {useFirebase} from '@context/global/FirebaseContext';
import * as DS from '@userActions/DrinkingSession';
import * as DrinkRemoval from '@userActions/DrinkRemoval';
import * as SessionDelete from '@userActions/SessionDelete';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import Text from '@components/Text';
import type {DrinkingSession} from '@src/types/onyx';
import type {SessionEntryId} from '@src/types/onyx/SessionEntries';
import DrinkTypesView from '@components/DrinkTypesView';
import ElapsedTime from '@components/ElapsedTime';
import SessionDetailsWindow from '@components/SessionDetailsWindow';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import FillerView from '@components/FillerView';
import OfflineIndicator from '@components/OfflineIndicator';
import CONST from '@src/CONST';
import useAndroidBackButtonHandler from '@hooks/useAndroidBackButtonHandler';
import useAvailableUnits from '@hooks/useAvailableUnits';
import useCurrentUserPreferences from '@hooks/useCurrentUserPreferences';
import useFeatureFlag from '@hooks/useFeatureFlag';
import useLocalize from '@hooks/useLocalize';
import useOwnDayStartHour from '@hooks/useOwnDayStartHour';
import useSessionDescription from '@hooks/useSessionDescription';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import useThemeStyles from '@hooks/useThemeStyles';
import useTheme from '@hooks/useTheme';
import BottomActionBar from '@components/BottomActionBar';
import Button from '@components/Button';
import ConfirmModal from '@components/ConfirmModal';
import {useIsFocused} from '@react-navigation/native';
import * as ErrorUtils from '@libs/ErrorUtils';
import * as App from '@userActions/App';
import {convertUnitsToColors, getUnitsScaleStep} from '@libs/DataHandling';
import {resolvePalette} from '@libs/SessionColorPalettes';
import ScrollView from '@components/ScrollView';
import Log from '@libs/Log';
import DateUtils from '@libs/DateUtils';
import Navigation from '@libs/Navigation/Navigation';
import useShouldShowCaptureUI from '@hooks/useShouldShowCaptureUI';
import useIsTogether from '@hooks/useIsTogether';
import useJoinedSessionsEnabled from '@hooks/useJoinedSessionsEnabled';
import useOpenJoinedSession from '@hooks/useOpenJoinedSession';
import useOpenSharedSession from '@hooks/useOpenSharedSession';
import useRoundProfiles from '@hooks/useRoundProfiles';
import useSharedSessionAccess from '@hooks/useSharedSessionAccess';
import LeaveJoinedSessionModal from '@components/JoinedSession/LeaveJoinedSessionModal';
import LeaveSessionModal from '@components/SharedSession/LeaveSessionModal';
import getFormerMemberNotice from '@libs/getFormerMemberNotice';
import {getSessionDisplayName} from '@libs/SessionName';
import {getSharedTimelineEntries} from '@libs/SharedSessionTimeline';
import ClaimDrinksDoor from '@components/SharedSession/ClaimDrinksDoor';
import ROUTES from '@src/ROUTES';
import variables from '@styles/variables';
import isEqual from 'lodash/isEqual';
import type {User} from 'firebase/auth';
import ERRORS from '@src/ERRORS';
import useWithoutHeldDrinks from '@hooks/useWithoutHeldDrinks';
import AddDrinkPanel from './AddDrinkPanel';
import AllDrinksDoor from './AllDrinksDoor';
import OneTapPanel from './OneTapPanel';
import SessionHeader from './SessionHeader';
import SessionOpRejectionToast from './SessionOpRejectionToast';
import SessionDetailsTab from './SessionDetailsTab';
import SessionSummaryRow from './SessionSummaryRow';
import SessionDrinkList from './SessionDrinkList';
import SessionTabs from './SessionTabs';
import SessionTabPager from './SessionTabPager';
import EveryoneTab from './EveryoneTab';
import {getTabPosition} from './sessionTabPosition';
import LivePeopleButton from './LivePeopleButton';
import PouredDrinkNote from './PouredDrinkNote';
import SessionUndoToast from './SessionUndoToast';
import useDrinkButtonsMode from './useDrinkButtonsMode';
import useDrinkRemoval from './useDrinkRemoval';
import useRoundTargets from './useRoundTargets';
import useShownPouredDrinks from './useShownPouredDrinks';
import useSessionUndo from './useSessionUndo';
import type {UndoOffer} from './useSessionUndo';
import type {SessionTab} from './SessionTabs';
import type DrinkingSessionWindowProps from './types';

function DrinkingSessionWindow({
  onNavigateBack,
  sessionId,
  session: storedSession,
  isHeldCopy = false,
  onyxKey,
  type,
}: DrinkingSessionWindowProps) {
  const {auth} = useFirebase();
  const user = auth.currentUser;
  const styles = useThemeStyles();
  const dayStartHour = useOwnDayStartHour();
  const theme = useTheme();
  const {translate} = useLocalize();
  const preferences = useCurrentUserPreferences();
  // A shared session takes fewer changes than a solo one (no photo changes, no
  // delete). Its name, its times and its end are the host's, and everyone can
  // leave it.
  const {
    isShared,
    sharedSession: storedSharedSession,
    canEnd,
    canInvite,
    canLeave,
    canRename,
    canSetTimes,
    formerStatus: membershipEnd,
  } = useSharedSessionAccess(sessionId, storedSession);
  // All of the screen leaves out a round the user has just removed, while its
  // removal waits for the undo.
  const {session, sharedSession} = useWithoutHeldDrinks(sessionId, {
    session: storedSession,
    sharedSession: storedSharedSession,
  });
  const sessionRef = useRef<DrinkingSession | undefined>(session);
  // Session details
  const [totalUnits, setTotalUnits] = useState<number>(0);
  const [sessionColor, setSessionColor] = useState<string>(
    () => resolvePalette(preferences?.session_color_palette).green,
  );
  // const [dbSyncSuccessful, setDbSyncSuccessful] = useState(false);
  const [discardModalVisible, setDiscardModalVisible] =
    useState<boolean>(false);
  const [shouldShowLeaveConfirmation, setShouldShowLeaveConfirmation] =
    useState(false);
  // A button for each drink in the wheel's place (docs/one-tap-logging.md).
  const isOneTapLoggingOn = useFeatureFlag('ONE_TAP_LOGGING');
  // The drink just added, which the list marks as its row appears, and what
  // was just removed or handed on, while the offer to take that back is up.
  const [highlightedEntryId, setHighlightedEntryId] =
    useState<SessionEntryId | null>(null);
  const {
    offer: undoOffer,
    setOffer: setUndoOffer,
    undo,
  } = useSessionUndo(sessionId, setHighlightedEntryId, isOneTapLoggingOn);
  // While the sheet of every drink is up, the offer to undo shows in there and
  // not on the screen under it: one removal, one offer.
  const [isAllDrinksVisible, setIsAllDrinksVisible] = useState(false);
  const [isDrinkSheetVisible, setIsDrinkSheetVisible] = useState(false);
  const [activeTab, setActiveTab] = useState<SessionTab>(
    CONST.SESSION.SCREEN_TABS.ADD,
  );
  const [isEndConfirmVisible, setIsEndConfirmVisible] = useState(false);
  const [isLeaveConfirmVisible, setIsLeaveConfirmVisible] = useState(false);
  const [isLeaveJoinedVisible, setIsLeaveJoinedVisible] = useState(false);
  // The capture screen is built on entry ids (a drink is edited, timed and
  // removed by its id), so it shows wherever the capture UI does. Any other
  // session keeps the screen it has always had, further down.
  const shouldShowCaptureUI = useShouldShowCaptureUI(session);
  useOpenSharedSession(sessionId, isShared && !membershipEnd);
  // Rounds go to the people this device knows are out, so it asks who that is.
  useOpenJoinedSession(session.joined_id);
  const roundProfiles = useRoundProfiles(session);
  // While somebody is out with them, there's a tab for that.
  const areJoinedSessionsOn = useJoinedSessionsEnabled();
  const isLiveScreen = type === CONST.SESSION.TYPES.LIVE;
  const isTogether = useIsTogether(isLiveScreen ? session : undefined);
  // It can go at any moment, and somebody who comes later doesn't bring the user
  // back to it.
  if (!isTogether && activeTab === CONST.SESSION.SCREEN_TABS.EVERYONE) {
    setActiveTab(CONST.SESSION.SCREEN_TABS.ADD);
  }
  if (!isTogether && isLeaveJoinedVisible) {
    setIsLeaveJoinedVisible(false);
  }
  const onLeavePress =
    canLeave && !isHeldCopy ? () => setIsLeaveConfirmVisible(true) : undefined;
  // Someone who left may still change what is theirs alone, which is all on the
  // second tab. The drinks are the session's, and the server takes no more
  // changes to them from outside it. The live screen is on its way out by then,
  // and stays as it is until it's gone.
  const formerStatus = isLiveScreen ? undefined : membershipEnd;
  const shownTab = formerStatus ? CONST.SESSION.SCREEN_TABS.DETAILS : activeTab;
  // Where the tabs are on their way from one to another: under a finger, or
  // sliding over after a press.
  const tabPosition = useSharedValue(getTabPosition(shownTab));
  // Everyone's drinks and the members show once this device holds the whole
  // shared session; until then the screen is the user's own slice.
  const hasSharedDocument = isShared && !!sharedSession?.members;
  const sessionIsLive = session?.ongoing;
  const description = useSessionDescription(session);
  // Saving a past session's edits is anyone's; ending a live shared session is
  // its admin's. A member has Leave in End's place.
  const shouldShowFinish = !sessionIsLive || canEnd;
  const deleteSessionWording = session.ongoing
    ? translate('common.discard')
    : translate('common.delete');

  const isFocused = useIsFocused();
  const canShowRejection = isFocused && !undoOffer;
  // A drink's sheet and the sheet of every drink cover the add panel too.
  const isAddTabInUse =
    isFocused &&
    shownTab === CONST.SESSION.SCREEN_TABS.ADD &&
    !isAllDrinksVisible &&
    !isDrinkSheetVisible;
  // With a removed drink that can still be brought back: an add counts it too.
  const availableUnits = useAvailableUnits(storedSession, isShared);
  const {canLogRounds} = useRoundTargets(
    session,
    hasSharedDocument ? sharedSession : undefined,
  );
  const drinkButtonsMode = useDrinkButtonsMode(
    isOneTapLoggingOn && isAddTabInUse,
    canLogRounds,
  );
  const {removeLatestDrink} = useDrinkRemoval({
    session,
    sharedSession: hasSharedDocument ? sharedSession : undefined,
    userID: user?.uid,
    roundProfiles,
    onUndoOffer: setUndoOffer,
  });
  const undoOnScreen = (offer: UndoOffer) => {
    undo(offer);
    drinkButtonsMode.keepMode();
  };
  // The note about a drink from somebody else has the place of the offer to undo.
  const pouredNote = useShownPouredDrinks(
    session,
    isLiveScreen && !isShared && isAddTabInUse && !undoOffer,
  );
  // Whether one of the two is there, in the one spot they have.
  const isMessageShown = !!undoOffer || pouredNote.drinks.length > 0;
  // Set once this window is on its way out: by its own save or discard, which
  // empty the buffer and then navigate themselves, or by the leave below.
  const isLeavingRef = useRef(false);

  const hasSessionChanged = () => !isEqual(sessionRef.current, session);

  const isSaveDisabled = totalUnits <= 0 && !formerStatus;
  // They may never have logged that many themselves.
  const hasPouredDrinks = Object.values(session.entries ?? {}).some(
    entry => !!entry?.poured_by && !entry.deleted,
  );

  const saveSession = (usr: User | null) => {
    (async () => {
      if (!session || !usr) {
        return;
      }
      // A held copy is never written back. The session it shows was ended or
      // deleted somewhere else, and saving it would create it again on the
      // server (Kiroku#1934).
      if (isHeldCopy) {
        return;
      }
      if (totalUnits > CONST.MAX_ALLOWED_UNITS) {
        Log.warn('DrinkingSessionWindow - saveSession - Max units exceeded');
        showAlert(
          translate('liveSessionScreen.tooManyUnits.title'),
          translate(
            hasPouredDrinks
              ? 'liveSessionScreen.tooManyUnits.messageWithPoured'
              : 'liveSessionScreen.tooManyUnits.message',
            {maxUnits: CONST.MAX_ALLOWED_UNITS},
          ),
        );
        return null;
      }
      if (isSaveDisabled) {
        return;
      }

      await App.setLoadingText(
        translate(
          sessionIsLive
            ? 'liveSessionScreen.ending'
            : 'liveSessionScreen.saving',
        ),
      );
      const newSessionData: DrinkingSession = {
        ...session,
        end_time: session?.ongoing ? Date.now() : session.end_time,
        // A saved session is never ongoing. Set the flag explicitly rather than
        // `delete`-ing it: cachedDrinkingSessions writes are merges, and a merge
        // can't clear a key by omission: an omitted `ongoing` leaves a stale
        // `ongoing: true` in the cache, which re-triggers the "in a session"
        // banner now that screens read sessions from the cache.
        ongoing: false,
      };
      delete newSessionData.id;

      try {
        isLeavingRef.current = true;
        // Ahead of the end, which would leave a removed round in the session.
        DrinkRemoval.sendHeldDrinkRemoval();
        await DS.saveDrinkingSessionData(
          usr.uid,
          newSessionData,
          sessionId,
          onyxKey,
          !!sessionIsLive, // Update status if the session is live
        );
        // Reroute to session summary, do not allow user to return
        onNavigateBack(CONST.NAVIGATION.SESSION_ACTION.SAVE);
      } catch (error) {
        isLeavingRef.current = false;
        ErrorUtils.raiseAppError(ERRORS.SESSION.SAVE_FAILED, error);
      } finally {
        await App.setLoadingText(null);
      }
    })();
  };

  const handleDiscardSession = () => {
    // A saved session can be brought back for a few seconds, so there's
    // nothing to ask: it goes the way it does from a list (Kiroku's shared
    // undo, `actions/SessionDelete`). A running session can't, nor can one that
    // only exists in this window.
    if (!sessionIsLive && DS.isSessionStored(user?.uid, sessionId)) {
      isLeavingRef.current = true;
      SessionDelete.holdSessionDelete(sessionId, session);
      DS.clearEditBuffer();
      onNavigateBack(CONST.NAVIGATION.SESSION_ACTION.DISCARD);
      return;
    }
    setDiscardModalVisible(true);
  };

  const handleConfirmDiscard = () => {
    (async () => {
      if (!user) {
        return;
      }
      // A held copy is never discarded either: when the session was ended
      // somewhere else, this would delete the finished session (Kiroku#1934).
      if (isHeldCopy) {
        setDiscardModalVisible(false);
        return;
      }
      try {
        setDiscardModalVisible(false);
        await App.setLoadingText(
          translate('liveSessionScreen.discardingSession', {
            discardWord: sessionIsLive ? 'Discarding' : 'Deleting',
          }),
        );
        isLeavingRef.current = true;
        await DS.removeDrinkingSessionData(
          user.uid,
          sessionId,
          onyxKey,
          !!sessionIsLive,
        );
        onNavigateBack(CONST.NAVIGATION.SESSION_ACTION.DISCARD);
      } catch (error) {
        isLeavingRef.current = false;
        ErrorUtils.raiseAppError(ERRORS.SESSION.DISCARD_FAILED, error);
      } finally {
        await App.setLoadingText(null);
      }
    })();
  };

  const confirmGoBack = () => {
    setShouldShowLeaveConfirmation(false);
    onNavigateBack(CONST.NAVIGATION.SESSION_ACTION.BACK);
  };

  /** If an update is pending, update immediately before navigating away
   */
  const handleBackPress = () => {
    if (!sessionIsLive && hasSessionChanged()) {
      setShouldShowLeaveConfirmation(true); // Unsaved changes
      return;
    }
    confirmGoBack();
  };

  // A held copy that this window did not produce means the session was ended
  // or deleted somewhere else: another device, another tab, the auto-close
  // sweep. There is nothing left to do here, so leave the way Back does. Only
  // while focused, so the screen that closes is this one, and a sub-screen on
  // top is left alone until the user comes back from it.
  useEffect(() => {
    if (!isHeldCopy || !isFocused || isLeavingRef.current) {
      return;
    }
    isLeavingRef.current = true;
    onNavigateBack(CONST.NAVIGATION.SESSION_ACTION.BACK);
  }, [isHeldCopy, isFocused, onNavigateBack]);

  // The sheet of every drink closes once there is none left to show, however the
  // last one went. The screen under it has the offer to undo.
  const drinkCount = getSharedTimelineEntries(
    session,
    hasSharedDocument ? sharedSession : undefined,
    user?.uid,
  ).reduce((sum, entry) => sum + entry.count, 0);
  if (isAllDrinksVisible && drinkCount === 0) {
    setIsAllDrinksVisible(false);
  }

  // The discard confirmation has nothing to confirm once the copy is held.
  if (isHeldCopy && discardModalVisible) {
    setDiscardModalVisible(false);
  }

  // Update the hooks whenever drinks change
  useMemo(() => {
    if (!preferences) {
      return;
    }
    const newTotalUnits = DSUtils.calculateTotalUnits(
      session,
      preferences.drinks_to_units,
      true,
    );
    const newSessionColor = convertUnitsToColors(
      totalUnits,
      preferences.units_to_colors,
      preferences.session_color_palette,
    );
    setTotalUnits(newTotalUnits);
    setSessionColor(newSessionColor);
  }, [session, preferences, totalUnits]);

  // Android's back button does what the arrow in the header does.
  useAndroidBackButtonHandler(() => {
    handleBackPress();
    return true;
  });

  const confirmModals = (
    <>
      {hasSharedDocument ? (
        <LeaveSessionModal
          sessionId={sessionId}
          sharedSession={sharedSession}
          userID={user?.uid}
          isVisible={isLeaveConfirmVisible ? !isHeldCopy : false}
          onClose={() => setIsLeaveConfirmVisible(false)}
        />
      ) : null}
      <ConfirmModal
        danger
        title={translate(
          sessionIsLive
            ? 'liveSessionScreen.discardSessionPrompt'
            : 'liveSessionScreen.deleteSessionPrompt',
        )}
        onConfirm={handleConfirmDiscard}
        onCancel={() => setDiscardModalVisible(false)}
        isVisible={discardModalVisible}
        prompt={translate('liveSessionScreen.discardSessionNote', description)}
        confirmText={translate(
          sessionIsLive
            ? 'liveSessionScreen.discardSessionConfirm'
            : 'sessionMenu.delete',
        )}
        cancelText={translate('liveSessionScreen.keepSession')}
        shouldShowCancelButton
      />
      <ConfirmModal
        title={translate('common.warning')}
        onConfirm={() => confirmGoBack()} // No changes to the session object
        onCancel={() => setShouldShowLeaveConfirmation(false)}
        isVisible={shouldShowLeaveConfirmation}
        prompt={translate('liveSessionScreen.unsavedChangesWarning')}
        confirmText={translate('common.yes')}
        cancelText={translate('common.no')}
        shouldShowCancelButton
      />
    </>
  );

  if (shouldShowCaptureUI) {
    const loadedSharedSession = hasSharedDocument ? sharedSession : undefined;
    const onDrinkAdded = (added: {entryId: SessionEntryId}) =>
      setHighlightedEntryId(added.entryId);
    const onRoundAdded = (
      round: Omit<Extract<UndoOffer, {kind: 'roundAdded'}>, 'kind'>,
    ) => {
      setHighlightedEntryId(round.entryIds.at(0) ?? null);
      setUndoOffer({kind: 'roundAdded', ...round});
    };
    const onRoundRefused = () =>
      setUndoOffer({kind: 'roundRefused', id: String(Date.now())});
    // The way to every drink, in the spot the offer to undo and the note come up
    // in. It's away while either is there, so that a tap meant for one never
    // lands on the other.
    const drinkDoors = isMessageShown ? null : (
      <>
        {!!sessionIsLive && (
          <ClaimDrinksDoor
            sessionId={session.id}
            sharedSession={hasSharedDocument ? sharedSession : undefined}
            userID={user?.uid}
          />
        )}
        {drinkCount > 0 && (
          <AllDrinksDoor
            count={drinkCount}
            onPress={() => setIsAllDrinksVisible(true)}
          />
        )}
      </>
    );
    return (
      <>
        {/* The header carries what the legacy screen spreads over a heading
            and a bottom bar: the name (renamed in place) over when the
            session runs from, and the action that ends or saves it. The rest
            of the session's details have the second tab, and the bottom of
            the screen is left to drinks. */}
        <SessionHeader
          sessionId={sessionId}
          session={session}
          onBackPress={handleBackPress}
          // Ending a live session asks first. Saving a past one is the step
          // its edits were waiting for, so it goes straight through.
          onFinishPress={
            sessionIsLive
              ? () => setIsEndConfirmVisible(true)
              : () => saveSession(user)
          }
          isFinishDisabled={isSaveDisabled}
          canRename={canRename}
          shouldShowFinish={shouldShowFinish}
          onLeavePress={onLeavePress}
          accessory={
            isLiveScreen && !isHeldCopy ? (
              <LivePeopleButton
                sessionId={sessionId}
                session={session}
                sharedSession={hasSharedDocument ? sharedSession : undefined}
                canInvite={canInvite}
                isTogether={isTogether}
                onEveryonePress={() =>
                  setActiveTab(CONST.SESSION.SCREEN_TABS.EVERYONE)
                }
              />
            ) : null
          }
        />
        {!formerStatus && (
          <SessionTabs
            activeTab={activeTab}
            onTabPress={setActiveTab}
            position={tabPosition}
            isTogether={isTogether}
          />
        )}
        {!!sharedSession && (
          <SessionOpRejectionToast
            sessionId={sessionId}
            sharedSession={sharedSession}
            isVisible={canShowRejection}
          />
        )}
        {/* A swipe left goes on to the next tab and a swipe right comes back,
            both under the finger. A left swipe on a drink row is the row's: it
            removes the drink. A right swipe on Add is the card's, and goes back
            home. */}
        <SessionTabPager
          activeTab={shownTab}
          onTabChange={setActiveTab}
          position={tabPosition}
          isSwipeEnabled={!formerStatus}
          addPanel={
            <>
              {/* The offer to undo a removal floats over the totals: clear of
                the drinks it is about and of the controls that add one. */}
              <View>
                <SessionSummaryRow
                  session={session}
                  totalUnits={totalUnits}
                  unitsColor={sessionColor}
                  unitsStep={getUnitsScaleStep(
                    totalUnits,
                    preferences?.units_to_colors,
                  )}
                  accessory={isOneTapLoggingOn ? drinkDoors : undefined}
                />
                <SessionUndoToast
                  offer={isAllDrinksVisible ? null : undoOffer}
                  onUndo={undoOnScreen}
                  isActionFirst={isOneTapLoggingOn}
                />
                {!isShared && (
                  <PouredDrinkNote
                    drinks={pouredNote.drinks}
                    markSeen={pouredNote.markSeen}
                    profiles={roundProfiles}
                    onNotMine={({entryId, entry}) => {
                      DrinkRemoval.holdJoinedDrinkRemoval(
                        sessionId,
                        entryId,
                        'own',
                      );
                      setUndoOffer({
                        kind: 'drinkRemoved',
                        id: entryId,
                        entry: {...entry, id: entryId},
                        isHeld: true,
                      });
                    }}
                    onShow={() => setIsAllDrinksVisible(true)}
                    isActionFirst={isOneTapLoggingOn}
                  />
                )}
              </View>
              {/* Only the last drink stays in sight, in a strip of one height
                from before the first drink on. With one-tap logging the counts
                are on the buttons, and only the sheets are left of it. */}
              <SessionDrinkList
                session={session}
                highlightedEntryId={highlightedEntryId}
                onUndoOffer={setUndoOffer}
                isAllDrinksVisible={isAllDrinksVisible}
                onAllDrinksVisibilityChange={setIsAllDrinksVisible}
                onDrinkSheetVisibilityChange={setIsDrinkSheetVisible}
                undoOffer={undoOffer}
                onUndo={undo}
                sharedSession={hasSharedDocument ? sharedSession : undefined}
                userID={user?.uid}
                roundProfiles={roundProfiles}
                shouldShowLastDrink={!isOneTapLoggingOn}
              />
              {/* The rest of the screen is for adding a drink. */}
              {isOneTapLoggingOn ? (
                <OneTapPanel
                  session={session}
                  availableUnits={availableUnits}
                  sharedSession={loadedSharedSession}
                  onDrinkAdded={onDrinkAdded}
                  onRoundAdded={onRoundAdded}
                  onRoundRefused={onRoundRefused}
                  modeControls={drinkButtonsMode}
                  onRemoveDrink={removeLatestDrink}
                />
              ) : (
                <AddDrinkPanel
                  session={session}
                  sharedSession={loadedSharedSession}
                  onDrinkAdded={onDrinkAdded}
                  onRoundAdded={onRoundAdded}
                  onRoundRefused={onRoundRefused}
                  isActive={isAddTabInUse}
                />
              )}
            </>
          }
          detailsPanel={
            <SessionDetailsTab
              sessionId={sessionId}
              session={session}
              shouldAllowDateChange={
                type !== CONST.SESSION.TYPES.LIVE && !isShared
              }
              shouldAllowTimezoneChange={!session?.ongoing && canSetTimes}
              shouldAllowTimesChange={canSetTimes}
              shouldShowPhotos={!isShared}
              shouldAllowDiscard={!isShared}
              onLeavePress={shouldShowFinish ? onLeavePress : undefined}
              notice={getFormerMemberNotice(session, formerStatus, translate)}
              discardLabel={translate('liveSessionScreen.discardSession', {
                discardWord: deleteSessionWording,
              })}
              onDiscardPress={handleDiscardSession}
            />
          }
          everyonePanel={
            isTogether && session.joined_id ? (
              <EveryoneTab
                sessionId={sessionId}
                session={session}
                joinedID={session.joined_id}
                isInFront={shownTab === CONST.SESSION.SCREEN_TABS.EVERYONE}
                onLeavePress={() => setIsLeaveJoinedVisible(true)}
              />
            ) : undefined
          }
        />
        {/* The screen opts out of the wrapper's own offline notice. This one
            is at the bottom of the screen, in the same place for every tab. */}
        <OfflineIndicator />
        {/* Not on the tab it's asked from, which goes with the answer. */}
        {areJoinedSessionsOn && isLiveScreen && !isShared ? (
          <LeaveJoinedSessionModal
            sessionId={sessionId}
            isVisible={isLeaveJoinedVisible}
            onClose={() => setIsLeaveJoinedVisible(false)}
          />
        ) : null}
        <ConfirmModal
          title={translate('liveSessionScreen.endSessionPrompt')}
          prompt={translate('liveSessionScreen.endSessionNote')}
          onConfirm={() => {
            setIsEndConfirmVisible(false);
            saveSession(user);
          }}
          onCancel={() => setIsEndConfirmVisible(false)}
          isVisible={isEndConfirmVisible}
          confirmText={translate('liveSessionScreen.endSession')}
          cancelText={translate('liveSessionScreen.keepGoing')}
          shouldShowCancelButton
        />
        {confirmModals}
      </>
    );
  }

  return (
    <>
      <HeaderWithBackButton onBackButtonPress={handleBackPress} />
      <ScrollView contentContainerStyle={[styles.w100]}>
        <View style={styles.pt2}>
          <View style={[styles.alignItemsCenter, styles.ph5]}>
            {/* The name leads, the way it does on the detail page and in every
                list a session appears in, and the pencil next to it renames
                without a trip through the details below. What the heading used
                to say, the time the session runs from or the day it happened
                on, moves to the supporting line. */}
            <PressableWithFeedback
              accessibilityLabel={translate('sessionNameScreen.title')}
              accessibilityRole={CONST.ROLE.BUTTON}
              onPress={() =>
                Navigation.navigate(
                  ROUTES.DRINKING_SESSION_SESSION_NAME_SCREEN.getRoute(
                    sessionId,
                    session?.ongoing
                      ? ROUTES.DRINKING_SESSION_LIVE.getRoute(sessionId)
                      : ROUTES.DRINKING_SESSION_EDIT.getRoute(sessionId),
                  ),
                )
              }
              // A shared session's name is its host's to change.
              disabled={!canRename}
              style={[styles.flexRow, styles.alignItemsCenter]}
              testID="session-name-heading">
              <Text style={styles.textHeadlineH2} numberOfLines={1}>
                {getSessionDisplayName(session, dayStartHour)}
              </Text>
              {!canRename ? null : (
                <Icon
                  src={KirokuIcons.Edit}
                  fill={theme.icon}
                  width={variables.iconSizeSmall}
                  height={variables.iconSizeSmall}
                  additionalStyles={[styles.ml2]}
                />
              )}
            </PressableWithFeedback>
            {session?.ongoing ? (
              <View
                style={[styles.flexRow, styles.alignItemsCenter, styles.mt1]}>
                <Text style={styles.textLabelSupporting}>
                  {`${translate('liveSessionScreen.sessionFrom')} ${DateUtils.getLocalizedTime(session.start_time, session.timezone)} · `}
                </Text>
                <ElapsedTime
                  startTime={session.start_time}
                  style={styles.textLabelSupporting}
                  testID="session-elapsed-time"
                />
              </View>
            ) : (
              <Text style={[styles.textLabelSupporting, styles.mt1]}>
                {`${translate('liveSessionScreen.sessionOn')} ${DSUtils.getLocalizedSessionDay(session, dayStartHour, CONST.DATE.MONTH_DAY_YEAR_ABBR_FORMAT)}`}
              </Text>
            )}
          </View>
        </View>
        <View
          style={[
            styles.pb2,
            styles.alignItemsCenter,
            styles.justifyContentCenter,
          ]}>
          <Text
            testID="session-total-units"
            style={[
              styles.sessionUnitCountText(sessionColor),
              styles.shadowStrong,
            ]}>
            {totalUnits}
          </Text>
        </View>
        <DrinkTypesView session={session} />
        {!!sessionIsLive && (
          <Text
            testID="session-autosave-hint"
            style={[
              styles.textLabelSupporting,
              styles.textAlignCenter,
              styles.ph4,
              styles.pb2,
            ]}>
            {translate('liveSessionScreen.drinksAutoSaved')}
          </Text>
        )}
        <SessionDetailsWindow
          sessionId={sessionId}
          session={session}
          onBlackoutChange={(value: boolean) =>
            DS.updateBlackout(session, value)
          }
          shouldAllowDateChange={type !== CONST.SESSION.TYPES.LIVE && !isShared}
          // No time-of-day row: editing it comes with the capture UI
          // (`set_times`). Without it a session keeps the whole-day shift it
          // has always had.
          shouldAllowTimezoneChange={
            !session?.ongoing && canSetTimes
            // session.type !== CONST.SESSION.TYPES.LIVE // Enable this down the line
          }
        />
        <FillerView />
      </ScrollView>
      <BottomActionBar containerStyle={styles.gap2}>
        {/* Each button is wrapped in a flex:1 view so the pair splits the row
            evenly; the wrapper (not the button) carries the flex, so the
            buttons keep their natural height instead of stretching vertically.
            The visible labels stay short because half of a 375pt-wide screen
            (small iPhones, iPhone apps on iPad) can't fit "Discard Session"
            on the button's one line at larger text sizes. The full phrase
            stays as the accessibility label.
            A live session persists each drink as it's logged, so its primary
            action is "End session" (it stamps the end time); "Save" is only
            for edits of a past session, which are held until the press. */}
        {/* A shared session is not deleted from here but left, and only its
            admin ends it (the capture layout's rules, for when it falls back
            to this one). */}
        {onLeavePress ? (
          <View style={styles.flex1}>
            <Button
              large
              text={translate('sharedSessionAdmin.leave')}
              accessibilityLabel={translate('sharedSessionAdmin.leaveSession')}
              style={styles.buttonLarge}
              onPress={onLeavePress}
            />
          </View>
        ) : null}
        {isShared ? null : (
          <View style={styles.flex1}>
            <Button
              large
              text={deleteSessionWording}
              accessibilityLabel={translate(
                'liveSessionScreen.discardSession',
                {
                  discardWord: deleteSessionWording,
                },
              )}
              style={styles.buttonLarge}
              onPress={handleDiscardSession}
            />
          </View>
        )}
        {shouldShowFinish ? (
          <View style={styles.flex1}>
            <Button
              success
              large
              isDisabled={isSaveDisabled}
              text={translate(
                sessionIsLive ? 'liveSessionScreen.endSession' : 'common.save',
              )}
              accessibilityLabel={translate(
                sessionIsLive
                  ? 'liveSessionScreen.endSession'
                  : 'liveSessionScreen.saveSession',
              )}
              style={styles.buttonLargeSuccess}
              onPress={() => saveSession(user)}
            />
          </View>
        ) : null}
      </BottomActionBar>
      {confirmModals}
    </>
  );
}

export default DrinkingSessionWindow;
