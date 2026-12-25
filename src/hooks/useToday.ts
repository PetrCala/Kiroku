import {addDays} from 'date-fns';
import {useSyncExternalStore} from 'react';
import {dateStringToDate, formatDate} from '@libs/DataHandling';
import {getDeviceTimezone} from '@libs/TimezoneUtils';
import Visibility from '@libs/Visibility';
import {getDay, getStartOfDay} from '@libs/ZonedTime';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';

/** The last look at the clock, which holds from midnight to midnight. */
let known: {today: Timestamp; from: Timestamp; until: Timestamp} | undefined;

const listeners = new Set<() => void>();
let stopWatching: (() => void) | undefined;

/**
 * Asks `Intl` for the timezone and never `Date` for the day: on a phone that
 * lands in another country, `Date` can stay on the clock from launch until the
 * app is started again.
 */
function lookAtClock(now: Timestamp) {
  const timezone = getDeviceTimezone();
  const day = getDay(now, timezone);
  const noon = dateStringToDate(day);
  return {
    today: noon.getTime(),
    from: getStartOfDay(day, timezone),
    until: getStartOfDay(formatDate(addDays(noon, 1)), timezone),
  };
}

function getKnown() {
  const now = Date.now();
  if (!known || now < known.from || now >= known.until) {
    known = lookAtClock(now);
  }
  return known;
}

function getToday(): Timestamp {
  return getKnown().today;
}

/**
 * Look again at midnight, and whenever the app comes to the front or leaves it:
 * a timer doesn't run reliably while the phone sleeps.
 */
function watch(): () => void {
  let midnight: ReturnType<typeof setTimeout>;
  const waitForMidnight = () => {
    clearTimeout(midnight);
    midnight = setTimeout(look, getKnown().until - Date.now());
  };
  function look() {
    known = undefined;
    waitForMidnight();
    listeners.forEach(listener => listener());
  }
  waitForMidnight();
  const stopWatchingApp = Visibility.onVisibilityChange(look);
  return () => {
    clearTimeout(midnight);
    stopWatchingApp();
    known = undefined;
  };
}

/** Every screen shares one watch: a feed can hold dozens of cards. */
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  stopWatching ??= watch();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      stopWatching?.();
      stopWatching = undefined;
    }
  };
}

/**
 * Today where the device is, as a `Date` stands for a day: its noon (see
 * `dateStringToDate`). It renders again only when the day changes. For a time
 * that moves with the minutes see `useNow`.
 */
function useToday(): Timestamp {
  return useSyncExternalStore(subscribe, getToday);
}

export default useToday;
