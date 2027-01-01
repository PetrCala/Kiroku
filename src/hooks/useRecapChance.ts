import {useEffect, useState, useSyncExternalStore} from 'react';
import {Linking} from 'react-native';
import {useSplashScreenStateContext} from '@context/global/SplashScreenStateContext';
import addInputListener from '@libs/addInputListener';
import getPlatform from '@libs/getPlatform';
import * as RecapOpening from '@libs/RecapOpening';
import type {RecapChanceEnd} from '@libs/RecapOpening';
import * as PushNotificationActions from '@userActions/PushNotification';
import CONST from '@src/CONST';

/** What the app was launched with, if not from its icon. */
async function getWayIn(): Promise<RecapChanceEnd | undefined> {
  try {
    const [url, route] = await Promise.all([
      // On web this is the page's own address, and a reload keeps it.
      getPlatform() === CONST.PLATFORM.WEB ? null : Linking.getInitialURL(),
      PushNotificationActions.getInitialNotificationRoute(),
    ]);
    if (url) {
      return 'link';
    }
    return route ? 'notification' : undefined;
  } catch {
    // It can't be ruled out.
    return 'link';
  }
}

/**
 * Follows the recap's chance to open by itself (`RecapOpening`), and ends it for
 * everything that doesn't depend on what's stored: the time is up, the user did
 * something, a link brought them here. That they put the app away it notices
 * itself.
 *
 * It does so whether or not the recap is switched on. On a test install the flag
 * can come a moment after the launch, and what happened before that counts too.
 * Touches are noticed by the screens (`AuthScreens`), a tapped notification by
 * `actions/PushNotification`.
 *
 * @returns Whether the recap may open: the user sees the app, and nothing has
 *   come first
 */
function useRecapChance(): boolean {
  const {splashScreenState} = useSplashScreenStateContext();
  const isSplashGone = splashScreenState === CONST.BOOT_SPLASH_STATE.HIDDEN;
  // At a launch the splash waits for these screens. If it's gone already, the
  // user has just signed in, or the screens came too late: either way nobody
  // noticed what they did before.
  const [isLate] = useState(isSplashGone);
  const [isWayInKnown, setIsWayInKnown] = useState(isSplashGone);
  const chance = useSyncExternalStore(
    RecapOpening.subscribe,
    RecapOpening.getChance,
  );
  const returnNo = useSyncExternalStore(
    RecapOpening.subscribe,
    RecapOpening.getReturnNo,
  );
  // Somebody can still come before a screen that's on its way up.
  const isRunning =
    isSplashGone && (chance === 'waiting' || chance === 'opening');
  const isInSight = isSplashGone && isWayInKnown;

  useEffect(() => {
    if (isLate) {
      RecapOpening.endChance('late');
      return;
    }
    let isUnmounted = false;
    getWayIn().then(wayIn => {
      if (isUnmounted) {
        return;
      }
      if (wayIn) {
        RecapOpening.endChance(wayIn);
      }
      setIsWayInKnown(true);
    });
    return () => {
      isUnmounted = true;
    };
  }, [isLate]);

  useEffect(() => {
    const links = Linking.addEventListener('url', () =>
      RecapOpening.endChance('link'),
    );
    return () => links.remove();
  }, []);

  // From the return, and at a launch from the moment the splash is gone.
  useEffect(() => {
    if (!isSplashGone) {
      return;
    }
    RecapOpening.startCounting();
    const timer = setTimeout(
      () => RecapOpening.endChance('time'),
      CONST.MORNING_RECAP.SYNC_WAIT,
    );
    return () => clearTimeout(timer);
  }, [isSplashGone, returnNo]);

  // Anew on every return, so that no screen that has mounted since keeps
  // Android's back button to itself.
  useEffect(() => {
    if (!isRunning) {
      return;
    }
    return addInputListener(() => RecapOpening.endChance('button'));
  }, [isRunning, returnNo]);

  // For the screen of a big release, which takes the same chance and is put up
  // from elsewhere.
  useEffect(() => {
    RecapOpening.setInSight(isInSight);
    return () => RecapOpening.setInSight(false);
  }, [isInSight]);

  return isInSight && chance === 'waiting';
}

export default useRecapChance;
