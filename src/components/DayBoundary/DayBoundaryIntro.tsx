import React, {useEffect, useState} from 'react';
import {Modal} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import {useIsSessionPhotoViewerOpen} from '@components/SessionPhotoViewer/openViewers';
import useFeatureFlag from '@hooks/useFeatureFlag';
import {getChosenDayStartHour} from '@libs/DayBoundary';
import * as DayBoundaryActions from '@userActions/DayBoundary';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSessionList, Preferences} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type {DayStartHour} from '@src/types/onyx/Preferences';
import DayBoundaryIntroContent from './DayBoundaryIntroContent';
import isDayBoundaryIntroDue from './isDayBoundaryIntroDue';

type DayBoundaryIntroProps = {
  /** The signed-in user */
  userID: UserID;

  /** Their preferences, or undefined while they're loading */
  preferences: Preferences | undefined;

  /** Their own sessions */
  sessions: DrinkingSessionList | undefined;

  /** Whether Home is the screen in front */
  isHomeFocused: boolean;

  /** Whether Home shows the user's data, with at least one session in it */
  isHomeReady: boolean;

  isSessionOngoing: boolean;

  /** Whether the feed's own one-time screen comes first */
  isFeedIntroDue: boolean;
};

/**
 * The popup that asks once when the user's day starts (docs/day-boundary.md). It
 * slides up over Home for somebody who hasn't chosen an hour, and the hour they
 * choose is stored for the account, midnight included, so no device asks again.
 * Closed without a choice, it stores only that, on this device.
 *
 * It decides itself when it's due (`isDayBoundaryIntroDue`), and comes up at most
 * once in a launch: from then on it's done, even if the server refuses the
 * choice and the account has none again.
 */
function DayBoundaryIntro({
  userID,
  preferences,
  sessions,
  isHomeFocused,
  isHomeReady,
  isSessionOngoing,
  isFeedIntroDue,
}: DayBoundaryIntroProps) {
  const isEnabled = useFeatureFlag('DAY_BOUNDARY');
  const [isLoadingApp] = useOnyx(ONYXKEYS.IS_LOADING_APP);
  const [isUserDataHydrated] = useOnyx(ONYXKEYS.USER_DATA_HYDRATED);
  const [modal] = useOnyx(ONYXKEYS.MODAL);
  const isPhotoOpen = useIsSessionPhotoViewerOpen();
  const [closed, closedResult] = useOnyx(ONYXKEYS.DAY_BOUNDARY_INTRO_CLOSED);
  const isClosedLoaded = closedResult.status === 'loaded';
  // A cancelled or failed `app/open` ends the loading too, and only a successful
  // one says that the account has no hour.
  const hasAccountLoaded =
    isLoadingApp === false && isUserDataHydrated === true;
  const [phase, setPhase] = useState<'waiting' | 'open' | 'done'>('waiting');

  // Something came first while it was up: a session that started, another screen,
  // or the user's choice from another device. Nobody closed it, so nothing is
  // remembered. Adjusted during render, so it never shows over that for a frame.
  if (
    phase === 'open' &&
    (isSessionOngoing ||
      !isHomeFocused ||
      getChosenDayStartHour(preferences) !== undefined)
  ) {
    setPhase('done');
  }

  useEffect(() => {
    if (
      phase !== 'waiting' ||
      !isClosedLoaded ||
      !isDayBoundaryIntroDue({
        isEnabled,
        preferences,
        hasAccountLoaded,
        isHomeFocused,
        isHomeReady,
        isSessionOngoing,
        isFeedIntroDue,
        modal,
        isPhotoOpen,
        closed,
        now: Date.now(),
      })
    ) {
      return;
    }
    // Whatever changes on Home meanwhile starts the wait again.
    const timer = setTimeout(
      () => setPhase('open'),
      CONST.DAY_BOUNDARY_INTRO.OPEN_DELAY,
    );
    return () => clearTimeout(timer);
  }, [
    phase,
    isClosedLoaded,
    isEnabled,
    preferences,
    hasAccountLoaded,
    isHomeFocused,
    isHomeReady,
    isSessionOngoing,
    isFeedIntroDue,
    modal,
    isPhotoOpen,
    closed,
  ]);

  // Either can come once more while the popup is sliding away.
  const onConfirm = (hour: DayStartHour) => {
    if (phase !== 'open') {
      return;
    }
    setPhase('done');
    DayBoundaryActions.setDayStartHour(hour);
  };

  const onClose = () => {
    if (phase !== 'open') {
      return;
    }
    setPhase('done');
    DayBoundaryActions.rememberDayBoundaryIntroClosed(closed);
  };

  return (
    <Modal
      visible={phase === 'open'}
      transparent
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      supportedOrientations={['portrait', 'portrait-upside-down']}
      onRequestClose={onClose}
      testID="day-boundary-intro">
      {preferences ? (
        <DayBoundaryIntroContent
          userID={userID}
          preferences={preferences}
          sessions={sessions}
          onConfirm={onConfirm}
          onClose={onClose}
        />
      ) : null}
    </Modal>
  );
}

DayBoundaryIntro.displayName = 'DayBoundaryIntro';

export default DayBoundaryIntro;
