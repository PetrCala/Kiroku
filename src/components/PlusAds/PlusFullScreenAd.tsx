import React, {useCallback, useEffect, useRef, useState} from 'react';
import {BackHandler} from 'react-native';
import {useIsHomeInFront} from '@hooks/useHomeLook';
import useKeyboardShortcut from '@hooks/useKeyboardShortcut';
import useNudge from '@hooks/useNudge';
import getPlatform from '@libs/getPlatform';
import Navigation from '@libs/Navigation/Navigation';
import * as HomeLook from '@libs/Plus/homeLook';
import type {PlusAdId} from '@libs/Plus/plan';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import PlusFullScreenPage from './PlusFullScreenPage';

/**
 * From the moment the page is all the way up, how long its buttons take no tap.
 * They come up where the plus button was, and somebody may be reaching for that.
 */
const BUTTONS_REST_MS = 400;

/**
 * Where the page is. Only `up` is it there for anybody: before that and after
 * it, it slides, and every touch goes to what's below. It leaves over Home
 * (`closing`) or over the plan that they asked for (`opening`).
 */
type Stage = 'coming' | 'up' | 'closing' | 'opening';

type PlusFullScreenAdProps = {
  /** The page is up, over everything else, or no longer */
  onCover: (isCovered: boolean) => void;
};

/**
 * Our own ad as a page over Home (docs/premium.md, 4), the loudest of the
 * three. It comes up on a return to Home, some hours after a finished session,
 * if `useNudge` says so, and never while Home isn't the screen in front:
 * whatever opens over Home, the session somebody is logging for one, takes it
 * away at once.
 *
 * It's drawn over the screens and isn't a native modal, because iOS drops every
 * touch while it puts one up. Until this is all the way up they reach Home, and
 * the first one takes it away (`useNudge`), without a slide over what they're
 * doing.
 *
 * Once it's up it can be closed right away: by the X, by a drag down, by
 * Android's back button and by Escape. "Not now" and the other button wait for a
 * moment, so that a tap meant for Home doesn't land on them.
 */
function PlusFullScreenAd({onCover}: PlusFullScreenAdProps) {
  const nudge = useNudge('FULL_SCREEN');
  const [stage, setStage] = useState<Stage>();
  // Without an ad it has no use for where Home is, and doesn't listen.
  const isHomeInFront = useIsHomeInFront(!!nudge || !!stage);
  const isDue = !!nudge && isHomeInFront;
  const [wasDue, setWasDue] = useState(false);
  const [areButtonsOn, setAreButtonsOn] = useState(false);
  // The ad stays drawn while the page slides away, when there's none any more.
  const dueID = nudge?.ad.id;
  const [id, setID] = useState<PlusAdId>();
  if (dueID && dueID !== id) {
    setID(dueID);
  }
  if (isDue !== wasDue) {
    setWasDue(isDue);
    if (isDue) {
      setStage('coming');
      setAreButtonsOn(false);
    } else if (stage === 'coming' || stage === 'up') {
      setStage(undefined);
    }
  }
  if (stage === 'closing' && !isHomeInFront) {
    setStage(undefined);
  }

  const isUp = stage === 'up';
  useEffect(() => {
    if (!isUp) {
      return;
    }
    const timer = setTimeout(() => setAreButtonsOn(true), BUTTONS_REST_MS);
    return () => clearTimeout(timer);
  }, [isUp]);
  useEffect(() => {
    if (!isUp) {
      return;
    }
    onCover(true);
    return () => onCover(false);
  }, [isUp, onCover]);

  const onShown = nudge?.onShown;
  useEffect(() => {
    if (!isUp) {
      return;
    }
    onShown?.();
  }, [isUp, onShown]);

  const isClosing = stage === 'closing';
  useEffect(() => {
    if (!isClosing) {
      return;
    }
    return HomeLook.subscribeToHomeTouch(() => setStage(undefined));
  }, [isClosing]);

  // One answer for each time it's up. A drag takes a moment to get it off the
  // screen, and the back button or the X can be quicker than that.
  const isAnswered = useRef(false);
  useEffect(() => {
    if (!isUp) {
      return;
    }
    isAnswered.current = false;
  }, [isUp]);
  const onDismiss = nudge?.onDismiss;
  const dismiss = useCallback(() => {
    if (isAnswered.current) {
      return;
    }
    isAnswered.current = true;
    onDismiss?.();
  }, [onDismiss]);
  const close = useCallback(() => {
    setStage('closing');
    dismiss();
  }, [dismiss]);
  const closeByDrag = useCallback(() => {
    // The finger has taken it off the screen already.
    setStage(undefined);
    dismiss();
  }, [dismiss]);
  const open = () => {
    if (!nudge || isAnswered.current) {
      return;
    }
    isAnswered.current = true;
    setStage('opening');
    nudge.onOpen();
    Navigation.navigate(ROUTES.SETTINGS_PLUS.getRoute('full_screen'));
  };

  useKeyboardShortcut(CONST.KEYBOARD_SHORTCUTS.ESCAPE, close, {isActive: isUp});
  useEffect(() => {
    if (!isUp || getPlatform() !== CONST.PLATFORM.ANDROID) {
      return;
    }
    // The last one to listen is the first to hear, so it goes before Home.
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        close();
        return true;
      },
    );
    return () => subscription.remove();
  }, [isUp, close]);

  const finishComing = useCallback(
    () => setStage(current => (current === 'coming' ? 'up' : current)),
    [],
  );
  const finishLeaving = useCallback(
    () =>
      setStage(current =>
        current === 'closing' || current === 'opening' ? undefined : current,
      ),
    [],
  );

  if (!stage || !id) {
    return null;
  }
  return (
    <PlusFullScreenPage
      id={id}
      isUp={isUp}
      isLeaving={stage === 'closing' || stage === 'opening'}
      areButtonsOn={areButtonsOn}
      onUp={finishComing}
      onGone={finishLeaving}
      onOpen={open}
      onClose={close}
      onDragClose={closeByDrag}
    />
  );
}

PlusFullScreenAd.displayName = 'PlusFullScreenAd';

export default PlusFullScreenAd;
