import {startOfToday, startOfTomorrow} from 'date-fns';
import {useSyncExternalStore} from 'react';
import Visibility from '@libs/Visibility';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';

/**
 * Look at the day again at midnight, and whenever the app comes to the front or
 * leaves it: a timer doesn't run reliably while the phone sleeps.
 */
function subscribe(onLook: () => void): () => void {
  let midnight: ReturnType<typeof setTimeout>;
  const waitForMidnight = () => {
    clearTimeout(midnight);
    midnight = setTimeout(() => {
      onLook();
      waitForMidnight();
    }, startOfTomorrow().getTime() - Date.now());
  };
  waitForMidnight();
  const stopWatchingApp = Visibility.onVisibilityChange(() => {
    onLook();
    waitForMidnight();
  });
  return () => {
    clearTimeout(midnight);
    stopWatchingApp();
  };
}

function getToday(): Timestamp {
  return startOfToday().getTime();
}

/**
 * When today began, on this device's clock. It renders again only when the day
 * changes, and any other render reads the day afresh. For a time that moves with
 * the minutes see `useNow`.
 */
function useToday(): Timestamp {
  return useSyncExternalStore(subscribe, getToday);
}

export default useToday;
