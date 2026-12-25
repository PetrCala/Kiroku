import React, {useCallback, useEffect, useState} from 'react';
// The page covers everything on Home and draws its own close button, so it
// takes React Native's modal directly.
import {Modal} from 'react-native';
import {useIsHomeInFront} from '@hooks/useHomeLook';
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
 *
 * Until it's all the way up it's only on its way. If `useNudge` takes it back by
 * then, because they touched Home or opened its menu, it's gone at once and
 * doesn't slide away over what they're doing.
 */
function PlusFullScreenAd() {
  const nudge = useNudge('FULL_SCREEN');
  // Without an ad it has no use for where Home is, and doesn't listen.
  const isHomeInFront = useIsHomeInFront(!!nudge);
  const isVisible = !!nudge && isHomeInFront;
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
  const [isTakenBack, setIsTakenBack] = useState(false);
  const [areButtonsOn, setAreButtonsOn] = useState(false);
  const [wasVisible, setWasVisible] = useState(isVisible);
  if (isVisible !== wasVisible) {
    setWasVisible(isVisible);
    if (isVisible) {
      setIsDraggedAway(false);
      setIsFullyUp(false);
      setAreButtonsOn(false);
    }
    setIsTakenBack(!isVisible && !isFullyUp);
  }
  const isUp = isVisible && isFullyUp;
  const slideMs =
    getPlatform() === CONST.PLATFORM.ANDROID ? ANDROID_SLIDE_MS : 0;
  useEffect(() => {
    if (!isUp) {
      return;
    }
    const timer = setTimeout(
      () => setAreButtonsOn(true),
      slideMs + BUTTONS_REST_MS,
    );
    return () => clearTimeout(timer);
  }, [isUp, slideMs]);

  const onShown = nudge?.onShown;
  useEffect(() => {
    if (!isUp) {
      return;
    }
    const timer = setTimeout(() => onShown?.(), slideMs);
    return () => clearTimeout(timer);
  }, [isUp, slideMs, onShown]);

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

  const isIOS = getPlatform() === CONST.PLATFORM.IOS;
  if (!id || (isTakenBack && !isIOS)) {
    return null;
  }
  return (
    <Modal
      // iOS can't take away what is still on its way up: it would stay there for
      // good. So that goes as soon as it's up, with nothing on it until then.
      visible={isVisible || (isTakenBack && !isFullyUp)}
      transparent
      animationType={isIOS && (isDraggedAway || isTakenBack) ? 'none' : 'slide'}
      statusBarTranslucent
      navigationBarTranslucent
      supportedOrientations={['portrait', 'portrait-upside-down']}
      onShow={() => setIsFullyUp(true)}
      onRequestClose={close}
      testID="plus-full-screen">
      {!isTakenBack && (
        <PlusFullScreenPage
          id={id}
          areButtonsOn={areButtonsOn}
          onOpen={open}
          onClose={close}
          onDragCloseStart={startDragClose}
        />
      )}
    </Modal>
  );
}

PlusFullScreenAd.displayName = 'PlusFullScreenAd';

// Home renders several times as a session starts. This doesn't go along.
export default React.memo(PlusFullScreenAd);
