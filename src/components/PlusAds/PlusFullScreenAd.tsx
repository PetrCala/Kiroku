import {useIsFocused} from '@react-navigation/native';
import React, {useCallback, useEffect, useState} from 'react';
// The page covers everything on Home and draws its own close button, so it
// takes React Native's modal directly.
import {Modal} from 'react-native';
import useNudge from '@hooks/useNudge';
import getPlatform from '@libs/getPlatform';
import Navigation from '@libs/Navigation/Navigation';
import type {PlusAdId} from '@libs/Plus/plan';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import PlusFullScreenPage from './PlusFullScreenPage';

/**
 * From the moment the page is all the way up, how long its buttons take no tap.
 * They come up where the plus button was, and somebody may be reaching for that.
 */
const BUTTONS_REST_MS = 400;

/** Android says that the page is up when its slide begins. This is the slide. */
const ANDROID_SLIDE_MS = 200;

/**
 * Our own ad as a page over Home (docs/premium.md, 4), the loudest of the
 * three. It comes up on a return to Home, some hours after a finished session,
 * if `useNudge` says so, and never while Home isn't the screen in front:
 * whatever opens over Home, the session somebody is logging for one, takes it
 * down.
 *
 * It can be closed from its first moment: by the X, by a drag down and by
 * Android's back button. "Not now" and the other button wait for a moment, so
 * that a tap meant for Home doesn't land on them.
 */
function PlusFullScreenAd() {
  const isFocused = useIsFocused();
  const nudge = useNudge('FULL_SCREEN');
  const isVisible = !!nudge && isFocused;
  const dueId = nudge?.ad.id;
  // The ad stays drawn while the page slides away, when there's none any more.
  const [id, setId] = useState<PlusAdId>();
  if (dueId && dueId !== id) {
    setId(dueId);
  }
  // As in the photo viewer: a page that was dragged away needs no slide of its
  // own, and on iOS the modal would hold every touch until that had ended.
  // Android would build a new dialog for the change, so it keeps its slide.
  const [isDraggedAway, setIsDraggedAway] = useState(false);
  const [isFullyUp, setIsFullyUp] = useState(false);
  const [areButtonsOn, setAreButtonsOn] = useState(false);
  const [wasVisible, setWasVisible] = useState(isVisible);
  if (isVisible !== wasVisible) {
    setWasVisible(isVisible);
    if (isVisible) {
      setIsDraggedAway(false);
      setIsFullyUp(false);
      setAreButtonsOn(false);
    }
  }
  useEffect(() => {
    if (!isVisible || !isFullyUp) {
      return;
    }
    const slideMs =
      getPlatform() === CONST.PLATFORM.ANDROID ? ANDROID_SLIDE_MS : 0;
    const timer = setTimeout(
      () => setAreButtonsOn(true),
      slideMs + BUTTONS_REST_MS,
    );
    return () => clearTimeout(timer);
  }, [isVisible, isFullyUp]);

  const onShown = nudge?.onShown;
  useEffect(() => {
    if (!isVisible) {
      return;
    }
    onShown?.();
  }, [isVisible, onShown]);

  const onDismiss = nudge?.onDismiss;
  const close = useCallback(() => {
    onDismiss?.();
  }, [onDismiss]);
  const startDragClose = useCallback(() => setIsDraggedAway(true), []);
  const open = () => {
    if (!nudge) {
      return;
    }
    nudge.onOpen();
    Navigation.navigate(ROUTES.SETTINGS_PLUS.getRoute('full_screen'));
  };

  if (!id) {
    return null;
  }
  return (
    <Modal
      visible={isVisible}
      transparent
      animationType={
        isDraggedAway && getPlatform() === CONST.PLATFORM.IOS ? 'none' : 'slide'
      }
      statusBarTranslucent
      navigationBarTranslucent
      supportedOrientations={['portrait', 'portrait-upside-down']}
      onShow={() => setIsFullyUp(true)}
      onRequestClose={close}
      testID="plus-full-screen">
      <PlusFullScreenPage
        id={id}
        areButtonsOn={areButtonsOn}
        onOpen={open}
        onClose={close}
        onDragCloseStart={startDragClose}
      />
    </Modal>
  );
}

PlusFullScreenAd.displayName = 'PlusFullScreenAd';

export default PlusFullScreenAd;
